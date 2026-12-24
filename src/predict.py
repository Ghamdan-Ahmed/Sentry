import sys
from pathlib import Path
import pandas as pd
import joblib

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))

from process import load_recording, process_recording

model = joblib.load(root / "models" / "full_sensor_model.joblib")


def predict(file):
    data, _ = load_recording(file)
    features = process_recording(data)

    if not features["Gyroscope Available"]:
        raise ValueError("This model requires gyroscope data")

    inputs = pd.DataFrame([features])
    inputs = inputs[model.feature_names_in_]

    if inputs.isna().any().any():
        raise ValueError("Missing sensor measurements")

    result = model.predict(inputs)[0]
    scores = model.predict_proba(inputs)[0]

    print(f"\nPrediction: {result}")
    print(f"Model confidence: {max(scores):.2%}\n")

    for event, score in zip(model.classes_, scores):
        print(f"{event}: {score:.2%}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python src/predict.py recording.csv")
    else:
        predict(Path(sys.argv[1]))