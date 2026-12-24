from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
import json
import traceback

import joblib
import pandas as pd
import numpy as np

from process import process_recording


ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"

MODEL_PATH = ROOT / "models" / "full_sensor_model.joblib"
CALIBRATION_PATH = WEB / "calibration.json"

ACCEL = ["accel_x", "accel_y", "accel_z"]
GYRO = ["gyro_x", "gyro_y", "gyro_z"]

COLUMNS = ["time"] + ACCEL + GYRO

model = None
load_error = None

calibration = {}

if CALIBRATION_PATH.exists():
    calibration = json.loads(
        CALIBRATION_PATH.read_text(encoding="utf-8")
    )

try:
    model = joblib.load(MODEL_PATH)

    print()
    print("Sentry model loaded")
    print("Features:", model.n_features_in_)
    print("Classes:", list(model.classes_))

except Exception as error:
    load_error = str(error)
    print("Model loading error:", error)


def prepare_data(samples):
    if not isinstance(samples, list):
        raise ValueError("Invalid sensor data.")

    if not 20 <= len(samples) <= 1000:
        raise ValueError("Expected 20 to 1000 samples.")

    frame = pd.DataFrame(samples)

    missing = set(COLUMNS) - set(frame.columns)

    if missing:
        raise ValueError(f"Missing sensor columns: {missing}")

    frame = frame[COLUMNS].copy()

    for column in COLUMNS:
        frame[column] = pd.to_numeric(
            frame[column],
            errors="coerce"
        )

    if not np.isfinite(frame.to_numpy()).all():
        raise ValueError("Non-finite sensor readings.")

    frame = frame.sort_values("time")
    frame = frame.drop_duplicates("time")
    frame = frame.reset_index(drop=True)

    if len(frame) < 20:
        raise ValueError("Insufficient unique timestamps.")

    return frame


def segment_motion(frame):
    accel = np.linalg.norm(
        frame[ACCEL].to_numpy(),
        axis=1
    )

    gyro = np.linalg.norm(
        frame[GYRO].to_numpy(),
        axis=1
    )

    idle_accel = calibration.get("idleAccel", 0.025)
    idle_gyro = calibration.get("idleGyro", 0.003)

    accel_threshold = max(0.18, idle_accel * 4)
    gyro_threshold = max(0.045, idle_gyro * 5)

    accel_smooth = (
        pd.Series(accel)
        .rolling(5, center=True, min_periods=1)
        .mean()
        .to_numpy()
    )

    gyro_smooth = (
        pd.Series(gyro)
        .rolling(5, center=True, min_periods=1)
        .mean()
        .to_numpy()
    )

    active = (
        (accel_smooth > accel_threshold) |
        (gyro_smooth > gyro_threshold)
    )

    indices = np.flatnonzero(active)

    if len(indices) < 4:
        return frame.copy(), "No sustained movement"

    timestamps = frame["time"].to_numpy()

    groups = []
    start = indices[0]
    previous = indices[0]

    for index in indices[1:]:
        gap = timestamps[index] - timestamps[previous]

        if gap > 0.45:
            groups.append((start, previous))
            start = index

        previous = index

    groups.append((start, previous))

    valid = [
        (start, end)
        for start, end in groups
        if end - start >= 3
    ]

    if not valid:
        return frame.copy(), "Full recording"

    start, end = valid[-1]

    before = timestamps[start] - 0.25
    after = timestamps[end] + 0.35

    segment = frame[
        (frame["time"] >= before) &
        (frame["time"] <= after)
    ].copy()

    if len(segment) < 20:
        return frame.copy(), "Full recording"

    segment["time"] -= segment["time"].iloc[0]

    return segment.reset_index(drop=True), "Motion segment"


def predict(samples):
    if model is None:
        raise ValueError("Model unavailable.")

    frame = prepare_data(samples)

    segment, method = segment_motion(frame)

    features = process_recording(segment)

    if not hasattr(model, "feature_names_in_"):
        raise ValueError("Model feature names unavailable.")

    expected = list(model.feature_names_in_)

    missing = set(expected) - set(features)

    if missing:
        raise ValueError(
            f"Missing extracted features: {sorted(missing)}"
        )

    X = pd.DataFrame([features])[expected]

    if not np.isfinite(X.to_numpy(dtype=float)).all():
        raise ValueError("Invalid extracted features.")

    probabilities = model.predict_proba(X)[0]

    ranking = np.argsort(probabilities)[::-1]

    best_index = ranking[0]
    second_index = ranking[1]

    prediction = str(model.classes_[best_index])

    confidence = float(probabilities[best_index])
    margin = float(
        probabilities[best_index] -
        probabilities[second_index]
    )

    uncertain = confidence < 0.50 or margin < 0.15

    duration = float(
        segment["time"].max() -
        segment["time"].min()
    )

    result = {
        "prediction": prediction,
        "confidence": confidence,
        "margin": margin,
        "uncertain": uncertain,
        "samples": len(segment),
        "originalSamples": len(frame),
        "duration": duration,
        "method": method,

        "probabilities": {
            str(name): float(value)
            for name, value in zip(
                model.classes_,
                probabilities
            )
        },

        "measurements": {
            "peakAccel": float(features["Peak Accel"]),
            "meanAccel": float(features["Mean Accel"]),
            "peakGyro": float(features["Peak Gyro"]),
            "totalRotation": float(features["Total Rotation"]),
            "gyroYMean": float(features["gyro_y_mean"])
        }
    }

    print()
    print("-" * 45)
    print("Prediction:", prediction)
    print(f"Model score: {confidence:.1%}")
    print(f"Margin: {margin:.1%}")
    print("Uncertain:", uncertain)
    print("Samples used:", len(segment))
    print(f"Duration: {duration:.2f} s")

    for key, value in result["measurements"].items():
        print(f"{key}: {value:.4f}")

    return result


class SentryHandler(SimpleHTTPRequestHandler):

    def send_json(self, payload, status=200):
        output = json.dumps(
            payload,
            allow_nan=False
        ).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(output)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(output)

    def do_GET(self):
        if self.path == "/api/status":
            self.send_json({
                "ready": model is not None,

                "calibrated": bool(calibration),

                "directionVerified": calibration.get(
                    "directionVerified",
                    False
                ),

                "message": (
                    f"Random Forest connected · "
                    f"{model.n_features_in_} features"
                    if model is not None
                    else load_error or "Model unavailable"
                )
            })

            return

        super().do_GET()

    def do_POST(self):
        if self.path != "/api/predict":
            self.send_json(
                {"error": "Unknown endpoint."},
                404
            )
            return

        try:
            length = int(
                self.headers.get("Content-Length", "0")
            )

            if not 0 < length <= 1_000_000:
                self.send_json(
                    {"error": "Invalid request size."},
                    413
                )
                return

            raw = self.rfile.read(length)
            payload = json.loads(raw)

            if not isinstance(payload, dict):
                raise ValueError("Invalid request body.")

            result = predict(payload.get("samples"))

            self.send_json(result)

        except (ValueError, TypeError, KeyError) as error:
            self.send_json(
                {"error": str(error)},
                400
            )

        except Exception:
            traceback.print_exc()

            self.send_json({
                "error": "Prediction failed. Check terminal."
            }, 500)


if __name__ == "__main__":
    handler = partial(
        SentryHandler,
        directory=str(WEB)
    )

    server = ThreadingHTTPServer(
        ("127.0.0.1", 8000),
        handler
    )

    print()
    print("SENTRY SIMULATION")
    print("Physical calibration:", bool(calibration))
    print("Automatic segmentation enabled")
    print("http://localhost:8000")
    print()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()