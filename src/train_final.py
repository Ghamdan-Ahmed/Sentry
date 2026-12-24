from pathlib import Path
from datetime import datetime, timezone

import hashlib
import json
import joblib
import numpy as np
import pandas as pd
import sklearn

from sklearn.ensemble import RandomForestClassifier


ROOT = Path(__file__).resolve().parent.parent

DATA = ROOT / "data" / "processed" / "features.csv"
MODELS = ROOT / "models"
RESULTS = ROOT / "results"

MODELS.mkdir(exist_ok=True)
RESULTS.mkdir(exist_ok=True)


def load_data():
    data = pd.read_csv(DATA)

    data = data[
        data["Gyroscope Available"] == True
    ].copy()

    data = data.reset_index(drop=True)

    original = joblib.load(
        MODELS / "full_sensor_model.joblib"
    )

    columns = list(original.feature_names_in_)

    missing = set(columns) - set(data.columns)

    if missing:
        raise ValueError(f"Missing features: {missing}")

    excluded = {
        "Batch",
        "Recording",
        "Window",
        "Label",
        "Sample Count",
        "Dropped Rows",
        "Gyroscope Available",
        "Duration"
    }

    if excluded.intersection(columns):
        raise ValueError("Metadata found in model features.")

    X = data[columns]
    y = data["Label"]

    if not np.isfinite(X.to_numpy(dtype=float)).all():
        raise ValueError("Invalid sensor measurements.")

    if len(columns) != 33:
        raise ValueError(
            f"Expected 33 features, received {len(columns)}."
        )

    expected = {
        "Opening",
        "Closing",
        "Slamming",
        "Shaking",
        "Knocking",
        "Idle"
    }

    if set(y.unique()) != expected:
        raise ValueError("Unexpected event labels.")

    return data, X, y


def main():
    data, X, y = load_data()

    print("\nSENTRY FINAL MODEL")
    print("=" * 48)

    print("Training samples:", len(data))
    print("Features:", X.shape[1])

    print("\nEvent distribution:")
    print(y.value_counts().to_string())

    model = RandomForestClassifier(
        n_estimators=200,
        random_state=42,
        class_weight="balanced",
        n_jobs=-1
    )

    model.fit(X, y)

    path = MODELS / "sentry_final.joblib"

    joblib.dump(model, path)

    restored = joblib.load(path)

    before = model.predict(X)
    after = restored.predict(X)

    if not np.array_equal(before, after):
        raise RuntimeError("Saved model verification failed.")

    metadata = {
        "model": "RandomForestClassifier",
        "created": datetime.now(timezone.utc).isoformat(),
        "training_samples": len(data),
        "features": list(X.columns),
        "feature_count": X.shape[1],
        "classes": list(model.classes_),
        "class_distribution": {
            str(label): int(count)
            for label, count in y.value_counts().items()
        },
        "trees": 200,
        "random_state": 42,
        "sklearn_version": sklearn.__version__,
        "dataset_sha256": hashlib.sha256(
            DATA.read_bytes()
        ).hexdigest(),
        "preprocessing": "Full recording feature extraction",
        "evaluation_reference": "results/model_comparison.json",
        "notes": (
            "Final estimator refitted on all eligible samples. "
            "Cross-validation evaluates the training approach. "
            "Idle and cross-device performance remain unverified."
        )
    }

    (MODELS / "sentry_metadata.json").write_text(
        json.dumps(metadata, indent=4),
        encoding="utf-8"
    )

    print("\nModel saved successfully.")
    print("Serialization verification passed.")
    print("Original models preserved.")
    print("Output:", path)


if __name__ == "__main__":
    main()