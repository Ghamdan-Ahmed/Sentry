from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
RAW_DIR = ROOT / "data" / "raw"
OUTPUT_FILE = ROOT / "data" / "processed" / "features.csv"

ACCEL = ["accel_x", "accel_y", "accel_z"]
GYRO = ["gyro_x", "gyro_y", "gyro_z"]

OLD_FORMAT = {
    "Time (s)": "time",
    "Acceleration x (m/s^2)": "accel_x",
    "Acceleration y (m/s^2)": "accel_y",
    "Acceleration z (m/s^2)": "accel_z",
    "Absolute acceleration (m/s^2)": "absolute_accel"
}

LABELS = {
    "idle": "Idle",
    "open": "Opening",
    "opening": "Opening",
    "close": "Closing",
    "closing": "Closing",
    "slam": "Slamming",
    "slamming": "Slamming",
    "shake": "Shaking",
    "shaking": "Shaking",
    "knock": "Knocking"
}


def identify_label(file):
    for token in file.stem.lower().split("_"):
        if token in LABELS:
            return LABELS[token]
    raise ValueError(f"Unknown label: {file.name}")


def load_recording(file):
    df = pd.read_csv(file)
    df.columns = df.columns.str.strip()
    df = df.rename(columns=OLD_FORMAT)

    required = ["time"] + ACCEL
    missing = set(required) - set(df.columns)

    if missing:
        raise ValueError(f"Missing columns: {sorted(missing)}")

    original_count = len(df)

    for col in required + GYRO:
        if col in df:
            df[col] = pd.to_numeric(df[col], errors="coerce")
        else:
            df[col] = np.nan

    df = df.replace([np.inf, -np.inf], np.nan)
    df = df.dropna(subset=required)
    df = df.sort_values("time").drop_duplicates("time")

    if len(df) < 2:
        raise ValueError("Insufficient sensor data")

    return df, original_count - len(df)


def split_idle(df, window=5):
    start = df["time"].min() + 2
    end = df["time"].max() - 2
    samples = []

    while start + window <= end:
        sample = df[(df["time"] >= start) & (df["time"] < start + window)]

        if len(sample) >= 2:
            duration = sample["time"].max() - sample["time"].min()
            if duration >= window * 0.95:
                samples.append(sample)

        start += window

    return samples


def magnitude_stats(values, name):
    mag = np.linalg.norm(values, axis=1)

    return {
        f"Peak {name}": np.max(mag),
        f"Mean {name}": np.mean(mag),
        f"Std {name}": np.std(mag),
        f"RMS {name}": np.sqrt(np.mean(mag ** 2))
    }


def process_recording(df):
    features = magnitude_stats(df[ACCEL].to_numpy(), "Accel")
    gyro = df[["time"] + GYRO].dropna()

    features["Sample Count"] = len(df)
    features["Duration"] = df["time"].max() - df["time"].min()
    features["Gyroscope Available"] = len(gyro) >= 2
    features["Total Rotation"] = np.nan

    if len(gyro) >= 2:
        values = gyro[GYRO].to_numpy()
        features.update(magnitude_stats(values, "Gyro"))

        speed = np.linalg.norm(values, axis=1)
        dt = np.diff(gyro["time"].to_numpy())
        rotation = np.sum((speed[:-1] + speed[1:]) * dt / 2)

        features["Total Rotation"] = np.degrees(rotation)
    else:
        for stat in ["Peak", "Mean", "Std", "RMS"]:
            features[f"{stat} Gyro"] = np.nan

    for col in ACCEL + GYRO:
        values = df[col].dropna()
        features[f"{col}_mean"] = values.mean()
        features[f"{col}_std"] = values.std()
        features[f"{col}_min"] = values.min()
        features[f"{col}_max"] = values.max()

    return features


def main():
    results = []
    errors = []
    recordings = 0

    for batch in ["P1", "P2"]:
        folder = RAW_DIR / batch
        files = sorted(folder.glob("*.csv"))

        if not files:
            errors.append(f"No recordings found in {batch}")
            continue

        for file in files:
            try:
                df, dropped = load_recording(file)
                label = identify_label(file)
                samples = split_idle(df) if label == "Idle" else [df]

                if not samples:
                    raise ValueError("No valid samples")

                for i, sample in enumerate(samples, start=1):
                    results.append({
                        "Batch": batch,
                        "Recording": file.name,
                        "Window": i,
                        "Label": label,
                        "Dropped Rows": dropped,
                        **process_recording(sample)
                    })

                recordings += 1

            except Exception as e:
                errors.append(f"{file.name}: {e}")

    if errors:
        for error in errors:
            print(error)
        return

    output = pd.DataFrame(results)
    output = output.sort_values(["Batch", "Recording", "Window"])

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    output.to_csv(OUTPUT_FILE, index=False)

    print(f"Recordings: {recordings}")
    print(f"Samples: {len(output)}")
    print(f"Columns: {len(output.columns)}")
    print(output["Label"].value_counts())
    print(output["Gyroscope Available"].value_counts())


if __name__ == "__main__":
    main()