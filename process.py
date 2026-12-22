from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).parent
RAW_DIR = ROOT / "data" / "raw"
OUTPUT_DIR = ROOT / "data" / "processed"
OUTPUT_FILE = OUTPUT_DIR / "features.csv"

ACCEL = ["accel_x", "accel_y", "accel_z"]
GYRO = ["gyro_x", "gyro_y", "gyro_z"]

OLD_FORMAT = {
    "Time (s)": "time",
    "Acceleration x (m/s^2)": "accel_x",
    "Acceleration y (m/s^2)": "accel_y",
    "Acceleration z (m/s^2)": "accel_z",
    "Absolute acceleration (m/s^2)": "absolute_accel",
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
    "knock": "Knocking",
}


def identify_label(filename):
    tokens = Path(filename).stem.lower().split("_")

    for token in tokens:
        if token in LABELS:
            return LABELS[token]

    return "Unknown"


def process_recording(file):
    df = pd.read_csv(file)
    df.columns = df.columns.str.strip()

    # Recognise the accelerometer-only format.
    df = df.rename(columns=OLD_FORMAT)

    required = ["time"] + ACCEL

    missing = set(required) - set(df.columns)
    if missing:
        raise ValueError(f"Missing columns: {sorted(missing)}")

    # Convert available sensor data to numeric values.
    available = ACCEL + [c for c in GYRO if c in df.columns]

    for col in available:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    original_count = len(df)
    df = df.dropna(subset=required)

    if df.empty:
        raise ValueError("No valid sensor readings.")

    features = {
        "Sample Count": len(df),
        "Dropped Rows": original_count - len(df),
    }

    # Acceleration magnitude.
    accel = df[ACCEL].to_numpy()
    accel_mag = np.linalg.norm(accel, axis=1)

    features.update({
        "Peak Accel": np.max(accel_mag),
        "Mean Accel": np.mean(accel_mag),
        "Std Accel": np.std(accel_mag),
        "RMS Accel": np.sqrt(np.mean(accel_mag ** 2)),
    })

    # Gyroscope features, only when available.
    if all(c in df.columns for c in GYRO):
        gyro = df[GYRO].dropna().to_numpy()

        if len(gyro):
            gyro_mag = np.linalg.norm(gyro, axis=1)

            features.update({
                "Peak Gyro": np.max(gyro_mag),
                "Mean Gyro": np.mean(gyro_mag),
                "Std Gyro": np.std(gyro_mag),
                "RMS Gyro": np.sqrt(np.mean(gyro_mag ** 2)),
                "Gyroscope Available": True,
            })
        else:
            features["Gyroscope Available"] = False
    else:
        features["Gyroscope Available"] = False

    # Per-axis statistics.
    for col in ACCEL + GYRO:
        if col in df.columns:
            values = df[col].dropna()

            if len(values):
                features[f"{col}_mean"] = values.mean()
                features[f"{col}_std"] = values.std()
                features[f"{col}_min"] = values.min()
                features[f"{col}_max"] = values.max()
            else:
                features[f"{col}_mean"] = np.nan
                features[f"{col}_std"] = np.nan
                features[f"{col}_min"] = np.nan
                features[f"{col}_max"] = np.nan
        else:
            for stat in ["mean", "std", "min", "max"]:
                features[f"{col}_{stat}"] = np.nan

    # Recording duration.
    timestamps = pd.to_numeric(df["time"], errors="coerce").dropna()

    features["Duration"] = (
        timestamps.max() - timestamps.min()
        if len(timestamps) >= 2 else np.nan
    )

    return features


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    results = []
    errors = []

    for participant in ["P1", "P2"]:
        folder = RAW_DIR / participant

        if not folder.exists():
            print(f"Participant folder missing: {participant}")
            continue

        files = sorted(folder.glob("*.csv"))

        print(f"\nProcessing {participant}: {len(files)} files")
        for file in files:
            try:
                features = process_recording(file)

                results.append({
                    "Batch": participant,
                    "Recording": file.name,
                    "Label": identify_label(file.name),
                    **features,
                })

                print(f"SUCCESS: {file.name}")

            except Exception as error:
                errors.append((participant, file.name, str(error)))
                print(f"FAILED: {file.name}: {error}")

    if not results:
        print("\nNo recordings processed successfully.")
        return

    output = pd.DataFrame(results)
    output = output.sort_values(
        ["Batch", "Recording"]
    )

    output.to_csv(OUTPUT_FILE, index=False)

    print("\n========== SENTRY REPORT ==========")
    print(f"Successful recordings: {len(results)}")
    print(f"Failed recordings: {len(errors)}")
    print(f"Output file: {OUTPUT_FILE}")

    print("\nParticipant breakdown:")
    print(output["Batch"].value_counts())

    print("\nEvent breakdown:")
    print(output["Label"].value_counts())

    if errors:
        print("\nErrors:")
        for participant, filename, error in errors:
            print(participant, filename, error)

    print("\nRaw recordings were not modified.")


if __name__ == "__main__":
    main()