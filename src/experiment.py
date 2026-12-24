from pathlib import Path
import sys
import json
import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score
)

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from process import (
    load_recording,
    identify_label,
    process_recording,
    split_idle
)

from motion import segment_motion

RAW = ROOT / "data" / "raw"
MODELS = ROOT / "models"
RESULTS = ROOT / "results"
PROCESSED = ROOT / "data" / "processed"

MODELS.mkdir(exist_ok=True)
RESULTS.mkdir(exist_ok=True)
PROCESSED.mkdir(parents=True, exist_ok=True)

original_model = joblib.load(
    MODELS / "full_sensor_model.joblib"
)

features = list(original_model.feature_names_in_)


def make_model():
    return RandomForestClassifier(
        n_estimators=200,
        random_state=42,
        class_weight="balanced",
        n_jobs=-1
    )


def extract(frame, batch, filename, label, window):
    values = process_recording(frame)

    return {
        "Batch": batch,
        "Recording": filename,
        "Window": window,
        "Label": label,
        **values
    }


def collect():
    regular = []
    segmented = []

    skipped = 0
    errors = []

    for batch in ["P1", "P2"]:
        folder = RAW / batch

        if not folder.exists():
            raise FileNotFoundError(folder)

        for file in sorted(folder.glob("*.csv")):
            try:
                frame, dropped = load_recording(file)
                label = identify_label(file)

                gyro = frame[
                    ["gyro_x", "gyro_y", "gyro_z"]
                ].dropna()

                if len(gyro) < 2:
                    skipped += 1
                    continue

                if label == "Idle":
                    windows = split_idle(frame)
                else:
                    windows = [frame]

                if not windows:
                    raise ValueError("No valid windows")

                for i, sample in enumerate(windows, 1):
                    baseline = extract(
                        sample,
                        batch,
                        file.name,
                        label,
                        i
                    )

                    trimmed, method = segment_motion(sample)

                    experiment = extract(
                        trimmed,
                        batch,
                        file.name,
                        label,
                        i
                    )

                    regular.append(baseline)
                    segmented.append(experiment)

            except Exception as error:
                errors.append(f"{file.name}: {error}")

    if errors:
        print("\nRecording errors:")

        for error in errors:
            print(error)

        raise RuntimeError(
            "Resolve recording errors before training."
        )

    baseline = pd.DataFrame(regular)
    experiment = pd.DataFrame(segmented)

    if baseline.empty:
        raise ValueError("No usable sensor recordings.")

    print("\nFull-sensor samples:", len(baseline))
    print("Accelerometer-only files skipped:", skipped)

    print("\nClass distribution:")
    print(baseline["Label"].value_counts())

    return baseline, experiment


def validate(data):
    missing = set(features) - set(data.columns)

    if missing:
        raise ValueError(f"Missing features: {missing}")

    if not np.isfinite(
        data[features].to_numpy(dtype=float)
    ).all():
        raise ValueError("Invalid feature measurements.")

    active = data[data["Label"] != "Idle"]

    if active["Label"].value_counts().min() < 5:
        raise ValueError(
            "Insufficient recordings for five-fold validation."
        )

    if active.duplicated(["Batch", "Recording"]).any():
        raise ValueError(
            "Multiple active windows found per recording. "
            "Grouped validation is required."
        )


def evaluate(data, folds, name):
    X = data[features]
    y = data["Label"]

    active = data.index[y != "Idle"].to_numpy()
    idle = data.index[y == "Idle"].to_numpy()

    scores = []
    actual = []
    predicted = []
    records = []

    print("\n" + "=" * 55)
    print(name)
    print("=" * 55)

    for number, (train, test) in enumerate(folds, 1):
        training = np.concatenate([
            active[train],
            idle
        ])

        testing = active[test]

        model = make_model()

        model.fit(
            X.iloc[training],
            y.iloc[training]
        )

        predictions = model.predict(X.iloc[testing])
        probabilities = model.predict_proba(X.iloc[testing])

        score = accuracy_score(
            y.iloc[testing],
            predictions
        )

        scores.append(score)

        actual.extend(y.iloc[testing].tolist())
        predicted.extend(predictions.tolist())

        for idx, prediction, probs in zip(
            testing, predictions, probabilities
        ):
            records.append({
                "Fold": number,
                "Batch": data.iloc[idx]["Batch"],
                "Recording": data.iloc[idx]["Recording"],
                "Actual": y.iloc[idx],
                "Predicted": prediction,
                "Score": float(max(probs))
            })

        print(f"Fold {number}: {score:.2%}")

    mean = float(np.mean(scores))
    deviation = float(np.std(scores))

    labels = sorted(set(actual) | set(predicted))

    macro = float(
        f1_score(
            actual,
            predicted,
            labels=sorted(set(actual)),
            average="macro",
            zero_division=0
        )
    )

    print(f"\nMean accuracy: {mean:.2%}")
    print(f"Standard deviation: {deviation:.2%}")
    print(f"Macro F1: {macro:.4f}")

    print("\nClassification report:")

    print(
        classification_report(
            actual,
            predicted,
            zero_division=0
        )
    )

    matrix = confusion_matrix(
        actual,
        predicted,
        labels=labels
    )

    matrix = pd.DataFrame(
        matrix,
        index=labels,
        columns=labels
    )

    print("Confusion matrix:")
    print(matrix.to_string())

    return {
        "accuracy": mean,
        "std": deviation,
        "macro_f1": macro,
        "folds": [float(value) for value in scores]
    }, pd.DataFrame(records)


def main():
    baseline, experiment = collect()

    validate(baseline)
    validate(experiment)

    identity = ["Batch", "Recording", "Window", "Label"]

    if not baseline[identity].equals(experiment[identity]):
        raise ValueError("Recording alignment error.")

    active = baseline[
        baseline["Label"] != "Idle"
    ]

    splitter = StratifiedKFold(
        n_splits=5,
        shuffle=True,
        random_state=42
    )

    folds = list(
        splitter.split(
            active[features],
            active["Label"]
        )
    )

    first, first_predictions = evaluate(
        baseline,
        folds,
        "BASELINE - ORIGINAL RECORDINGS"
    )

    second, second_predictions = evaluate(
        experiment,
        folds,
        "EXPERIMENT - SEGMENTED RECORDINGS"
    )

    print("\n" + "=" * 55)
    print("FINAL COMPARISON")
    print("=" * 55)

    print(f"Baseline:   {first['accuracy']:.2%}")
    print(f"Segmented:  {second['accuracy']:.2%}")

    difference = (
        second["accuracy"] - first["accuracy"]
    ) * 100

    print(f"Difference: {difference:+.2f} percentage points")

    experiment.to_csv(
        PROCESSED / "segmented_features.csv",
        index=False
    )

    first_predictions.to_csv(
        RESULTS / "baseline_predictions.csv",
        index=False
    )

    second_predictions.to_csv(
        RESULTS / "segmented_predictions.csv",
        index=False
    )

    summary = {
        "baseline": first,
        "segmented": second,
        "features": len(features),
        "samples": len(experiment),
        "active_samples": len(active),
        "idle_evaluated": False
    }

    (RESULTS / "model_comparison.json").write_text(
        json.dumps(summary, indent=4),
        encoding="utf-8"
    )

    final_model = make_model()

    final_model.fit(
        experiment[features],
        experiment["Label"]
    )

    joblib.dump(
        final_model,
        MODELS / "segmented_model.joblib"
    )

    print("\nSegmented feature dataset saved.")
    print("Experimental model saved.")
    print("Original model preserved.")
    print("Idle was included in training only.")


if __name__ == "__main__":
    main()