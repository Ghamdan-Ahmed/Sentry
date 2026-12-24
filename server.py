from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

import json
import traceback
import joblib
import pandas as pd
import numpy as np

from process import process_recording
from motion import segment_motion, physical_evidence


ROOT = Path(__file__).resolve().parent

WEB = ROOT / "web"
MODELS = ROOT / "models"

COLUMNS = [
    "time",
    "accel_x",
    "accel_y",
    "accel_z",
    "gyro_x",
    "gyro_y",
    "gyro_z"
]

baseline = joblib.load(
    MODELS / "full_sensor_model.joblib"
)

segmented = joblib.load(
    MODELS / "segmented_model.joblib"
)

config = json.loads(
    (WEB / "calibration.json").read_text(
        encoding="utf-8"
    )
)

gyro_sign = int(config["gyroSign"])

direction_verified = bool(
    config["directionVerified"]
)

normal_gyro = float(
    config["normalPeakGyro"]
)

slam_gyro = float(
    config["slamPeakGyro"]
)

impact_velocity = (
    normal_gyro + slam_gyro
) / 2


def prepare(samples):
    if not isinstance(samples, list):
        raise ValueError("Expected sensor samples.")

    if not 20 <= len(samples) <= 1200:
        raise ValueError("Invalid sample count.")

    frame = pd.DataFrame(samples)

    missing = set(COLUMNS) - set(frame.columns)

    if missing:
        raise ValueError(f"Missing columns: {missing}")

    for column in COLUMNS:
        frame[column] = pd.to_numeric(
            frame[column],
            errors="coerce"
        )

    if not np.isfinite(
        frame[COLUMNS].to_numpy(dtype=float)
    ).all():
        raise ValueError("Invalid sensor readings.")

    frame = frame.sort_values("time")
    frame = frame.drop_duplicates("time")
    frame = frame.reset_index(drop=True)

    if len(frame) < 20:
        raise ValueError("Insufficient unique measurements.")

    return frame


def classify(model, frame):
    features = process_recording(frame)

    expected = list(model.feature_names_in_)

    X = pd.DataFrame([features])[expected]

    if not np.isfinite(
        X.to_numpy(dtype=float)
    ).all():
        raise ValueError("Invalid extracted features.")

    probabilities = model.predict_proba(X)[0]

    order = np.argsort(probabilities)[::-1]

    best = order[0]
    second = order[1]

    confidence = float(probabilities[best])

    margin = float(
        probabilities[best] - probabilities[second]
    )

    return {
        "prediction": str(model.classes_[best]),
        "confidence": confidence,
        "margin": margin,
        "uncertain": confidence < 0.50 or margin < 0.15,

        "probabilities": {
            str(name): float(value)
            for name, value in zip(
                model.classes_,
                probabilities
            )
        }
    }


def fuse(evidence, result, contact):
    signed = evidence["signedRotation"]
    rotation = evidence["absoluteRotation"]
    consistency = evidence["consistency"]

    peak_gyro = evidence["peakGyro"]
    peak_accel = evidence["peakAccel"]

    prediction = result["prediction"]
    uncertain = result["uncertain"]

    direction = signed * gyro_sign

    directional = (
        direction_verified and
        abs(signed) >= 12 and
        consistency >= 0.72
    )

    impact = (
        peak_gyro >= impact_velocity and
        peak_accel >= 1.5
    )

    if directional:
        movement = (
            "Opening" if direction > 0 else "Closing"
        )

        expected_contact = movement == "Closing"

        if (
            contact is not None and
            contact != expected_contact
        ):
            return {
                "decision": "Movement detected",
                "source": "Conflicting sensor evidence",
                "reason": (
                    "Rotation direction and final magnetic "
                    "contact do not confirm a complete transition."
                )
            }

        if impact:
            return {
                "decision": "Slamming",
                "source": "Motion and impact thresholds",
                "reason": (
                    "High angular velocity and acceleration "
                    "occurred during sustained rotation."
                )
            }

        return {
            "decision": movement,
            "source": (
                "Gyroscope and magnetic contact"
                if contact is not None
                else "Directional gyroscope evidence"
            ),
            "reason": (
                f"{abs(signed):.1f} degrees of net rotation "
                f"with {consistency:.0%} directional consistency."
            )
        }

    if (
        rotation < 2 and
        peak_accel < 0.18 and
        peak_gyro < 0.04
    ):
        return {
            "decision": "Idle",
            "source": "Stationary sensor measurements",
            "reason": "No significant movement detected."
        }

    if not uncertain:
        return {
            "decision": prediction,
            "source": "Random Forest",
            "reason": (
                "The experimental model produced a sufficiently "
                "separated leading classification."
            )
        }

    return {
        "decision": "Uncertain",
        "source": "Insufficient evidence",
        "reason": (
            "Neither the motion evidence nor the model "
            "supports a reliable classification."
        )
    }


def predict(samples):
    frame = prepare(samples)

    contact = None

    if "contact" in frame.columns:
        value = frame["contact"].iloc[-1]

        if isinstance(value, (bool, np.bool_)):
            contact = bool(value)

    raw = frame[COLUMNS].copy()

    trimmed, method = segment_motion(raw)

    original = classify(baseline, raw)
    experimental = classify(segmented, trimmed)

    evidence = physical_evidence(trimmed)

    decision = fuse(
        evidence,
        experimental,
        contact
    )

    features = process_recording(trimmed)

    output = {
        **experimental,

        "baseline": original,
        "experimental": experimental,
        "fusion": decision,
        "evidence": evidence,

        "samples": len(trimmed),
        "originalSamples": len(raw),

        "duration": evidence["duration"],
        "method": method,

        "measurements": {
            "peakAccel": evidence["peakAccel"],
            "peakGyro": evidence["peakGyro"],
            "totalRotation": float(
                features["Total Rotation"]
            ),
            "gyroYMean": evidence["meanGyroY"]
        }
    }

    print()
    print("=" * 48)
    print("SENTRY INFERENCE")
    print("=" * 48)

    print(
        "Original:",
        original["prediction"],
        f"{original['confidence']:.1%}"
    )

    print(
        "Segmented:",
        experimental["prediction"],
        f"{experimental['confidence']:.1%}"
    )

    print("Fusion:", decision["decision"])
    print("Source:", decision["source"])

    print(
        "Signed rotation:",
        round(evidence["signedRotation"], 2)
    )

    print(
        "Directional consistency:",
        f"{evidence['consistency']:.1%}"
    )

    print("Samples:", len(trimmed))

    return output


class Handler(SimpleHTTPRequestHandler):

    def send_json(self, payload, status=200):
        content = json.dumps(
            payload,
            allow_nan=False
        ).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(content)

    def do_GET(self):
        if self.path == "/api/status":
            self.send_json({
                "ready": True,
                "models": 2,
                "features": int(segmented.n_features_in_),
                "directionVerified": direction_verified,
                "message": "Two Random Forest models connected"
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

            if not 0 < length <= 1_500_000:
                raise ValueError("Invalid request size.")

            payload = json.loads(
                self.rfile.read(length)
            )

            if not isinstance(payload, dict):
                raise ValueError("Invalid request.")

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
                "error": "Inference failed. Check terminal."
            }, 500)


if __name__ == "__main__":
    handler = partial(
        Handler,
        directory=str(WEB)
    )

    server = ThreadingHTTPServer(
        ("127.0.0.1", 8000),
        handler
    )

    print()
    print("SENTRY")
    print("Original model loaded")
    print("Segmented model loaded")
    print("Sensor fusion enabled")
    print("http://localhost:8000")
    print()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()