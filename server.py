from pathlib import Path
from functools import partial
from http.server import (
    SimpleHTTPRequestHandler,
    ThreadingHTTPServer
)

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
RESULTS = ROOT / "results"

ACCEL = ["accel_x", "accel_y", "accel_z"]
GYRO = ["gyro_x", "gyro_y", "gyro_z"]

COLUMNS = ["time"] + ACCEL + GYRO


def read_json(path):
    return json.loads(
        path.read_text(encoding="utf-8-sig")
    )


primary = joblib.load(
    MODELS / "sentry_final.joblib"
)

experimental = joblib.load(
    MODELS / "segmented_model.joblib"
)

calibration = read_json(
    WEB / "calibration.json"
)

evaluation = read_json(
    RESULTS / "model_comparison.json"
)

metadata = read_json(
    MODELS / "sentry_metadata.json"
)

gyro_sign = int(calibration["gyroSign"])
direction_verified = bool(calibration["directionVerified"])

normal_gyro = float(calibration["normalPeakGyro"])
slam_gyro = float(calibration["slamPeakGyro"])

impact_velocity = (
    normal_gyro + slam_gyro
) / 2


def prepare(samples):
    if not isinstance(samples, list):
        raise ValueError("Expected a list of sensor measurements.")

    if not 20 <= len(samples) <= 1500:
        raise ValueError("Invalid sample count.")

    frame = pd.DataFrame(samples)

    missing = set(COLUMNS) - set(frame.columns)

    if missing:
        raise ValueError(f"Missing sensor columns: {missing}")

    for column in COLUMNS:
        frame[column] = pd.to_numeric(
            frame[column],
            errors="coerce"
        )

    values = frame[COLUMNS].to_numpy(dtype=float)

    if not np.isfinite(values).all():
        raise ValueError("Invalid sensor values.")

    frame = frame.sort_values("time")
    frame = frame.drop_duplicates("time")
    frame = frame.reset_index(drop=True)

    if len(frame) < 20:
        raise ValueError("Insufficient measurements.")

    return frame


def classify(model, frame):
    features = process_recording(frame)

    columns = list(model.feature_names_in_)

    missing = set(columns) - set(features)

    if missing:
        raise ValueError(f"Missing extracted features: {missing}")

    X = pd.DataFrame([features])[columns]

    if not np.isfinite(
        X.to_numpy(dtype=float)
    ).all():
        raise ValueError("Invalid extracted features.")

    probabilities = model.predict_proba(X)[0]

    order = np.argsort(probabilities)[::-1]

    first = order[0]
    second = order[1]

    score = float(probabilities[first])

    margin = float(
        probabilities[first] - probabilities[second]
    )

    return {
        "prediction": str(model.classes_[first]),
        "confidence": score,
        "margin": margin,
        "uncertain": score < 0.50 or margin < 0.15,

        "probabilities": {
            str(name): float(probability)
            for name, probability in zip(
                model.classes_,
                probabilities
            )
        }
    }


def contact_evidence(frame, segment):
    if "contact" not in frame.columns:
        return None, None

    if not all(
        isinstance(value, (bool, np.bool_))
        for value in frame["contact"]
    ):
        return None, None

    first = bool(frame["contact"].iloc[0])
    last = bool(frame["contact"].iloc[-1])

    return first, last


def decision(name, source, reason):
    return {
        "decision": name,
        "source": source,
        "reason": reason
    }


def fuse(evidence, model, first_contact, last_contact):
    signed = evidence["signedRotation"]
    absolute = evidence["absoluteRotation"]

    consistency = evidence["consistency"]

    peak_accel = evidence["peakAccel"]
    peak_gyro = evidence["peakGyro"]

    direction = signed * gyro_sign

    stationary = (
        absolute < 2 and
        peak_accel < 0.20 and
        peak_gyro < 0.04
    )

    directional = (
        direction_verified and
        abs(signed) >= 12 and
        consistency >= 0.72
    )

    impact = (
        peak_gyro >= impact_velocity and
        peak_accel >= 1.5
    )

    if stationary:
        return decision(
            "Idle",
            "Stationary measurements",
            "Acceleration and rotation remain near the resting range."
        )

    if directional:
        opening = direction > 0

        movement = "Opening" if opening else "Closing"

        contact_matches = (
            last_contact is not None and
            last_contact == (not opening)
        )

        if impact:
            return decision(
                "Slamming",
                "Rotation and impact",
                (
                    f"Peak angular velocity reached "
                    f"{peak_gyro:.2f} rad/s with "
                    f"{peak_accel:.2f} m/s² peak acceleration."
                )
            )

        if contact_matches:
            return decision(
                movement,
                "Gyroscope and contact",
                (
                    f"{abs(signed):.1f}° of net rotation "
                    f"with {consistency:.1%} directional consistency."
                )
            )

        if last_contact is None:
            return decision(
                movement,
                "Directional gyroscope",
                (
                    f"Sustained rotation of {abs(signed):.1f}° "
                    "without magnetic contact data."
                )
            )

        return decision(
            "Partial movement",
            "Directional gyroscope",
            (
                "Directional rotation occurred without the "
                "expected final magnetic contact state."
            )
        )

    if not model["uncertain"]:
        return decision(
            model["prediction"],
            "Primary Random Forest",
            (
                f"The leading model score was "
                f"{model['confidence']:.1%}."
            )
        )

    if (
        first_contact is not None and
        last_contact is not None and
        first_contact != last_contact
    ):
        return decision(
            "Contact changed",
            "Magnetic contact",
            (
                "The door contact changed, but motion "
                "classification remains uncertain."
            )
        )

    return decision(
        "Uncertain",
        "Insufficient evidence",
        (
            "The measured motion does not support "
            "a sufficiently reliable classification."
        )
    )



def detect_brief_impact(frame, evidence):
    """
    Detect isolated acceleration impulses with little
    hinge rotation. Uses sensor readings only.
    """

    if len(frame) < 20:
        return False

    if evidence["absoluteRotation"] > 4.0:
        return False

    if evidence["peakAccel"] < 0.65:
        return False

    time = frame["time"].to_numpy(dtype=float)

    accel = np.linalg.norm(
        frame[ACCEL].to_numpy(dtype=float),
        axis=1
    )

    if np.any(np.diff(time) <= 0):
        return False

    threshold = max(
        0.36,
        float(accel.max()) * 0.09
    )

    hits = time[accel > threshold]

    if len(hits) == 0:
        return False

    # Wait until the vibration settles.
    if time[-1] - hits[-1] < 0.14:
        return False

    boundaries = np.where(
        np.diff(hits) > 0.09
    )[0] + 1

    groups = np.split(hits, boundaries)

    if len(groups) > 5:
        return False

    # Sustained vibration should remain available
    # to the shaking classifier.
    for group in groups:
        duration = group[-1] - group[0]

        if duration > 0.19:
            return False

    return True


def predict(samples):
    frame = prepare(samples)

    raw = frame[COLUMNS].copy()

    trimmed, method = segment_motion(raw)

    main_result = classify(primary, raw)

    experimental_result = classify(
        experimental,
        trimmed
    )

    evidence = physical_evidence(trimmed)

    first_contact, last_contact = contact_evidence(
        frame,
        trimmed
    )

    fusion = fuse(
        evidence,
        main_result,
        first_contact,
        last_contact
    )

    stable_contact = (
        first_contact is True and
        last_contact is True and
        frame["contact"].eq(True).all()
    )

    brief_impact = (
        stable_contact and
        detect_brief_impact(trimmed, evidence)
    )

    if brief_impact:
        fusion = decision(
            "Knocking",
            "Impact duration and gyroscope",
            "A brief impact settled quickly while "
            "the door remained closed."
        )

    extracted = process_recording(trimmed)

    output = {
        **main_result,

        "primary": main_result,
        "baseline": main_result,
        "experimental": experimental_result,

        "fusion": fusion,
        "evidence": evidence,

        "method": method,
        "samples": len(trimmed),
        "originalSamples": len(raw),

        "duration": evidence["duration"],

        "contact": {
            "initial": first_contact,
            "final": last_contact
        },

        "measurements": {
            "peakAccel": evidence["peakAccel"],
            "peakGyro": evidence["peakGyro"],
            "totalRotation": float(
                extracted["Total Rotation"]
            ),
            "gyroYMean": evidence["meanGyroY"]
        }
    }

    print()
    print("=" * 50)
    print("SENTRY INFERENCE")
    print("=" * 50)

    print(
        "Primary:",
        main_result["prediction"],
        f"{main_result['confidence']:.1%}"
    )

    print(
        "Experimental:",
        experimental_result["prediction"],
        f"{experimental_result['confidence']:.1%}"
    )

    print("Fusion:", fusion["decision"])
    print("Evidence:", fusion["source"])

    print(
        "Net rotation:",
        round(evidence["signedRotation"], 2)
    )

    print(
        "Direction consistency:",
        f"{evidence['consistency']:.1%}"
    )

    print(
        "Peak acceleration:",
        round(evidence["peakAccel"], 3)
    )

    print(
        "Peak rotation:",
        round(evidence["peakGyro"], 3)
    )

    return output


class Handler(SimpleHTTPRequestHandler):

    def send_json(self, payload, status=200):
        content = json.dumps(
            payload,
            allow_nan=False
        ).encode("utf-8")

        self.send_response(status)
        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8"
        )

        self.send_header(
            "Content-Length",
            str(len(content))
        )

        self.send_header(
            "Cache-Control",
            "no-store"
        )

        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.path == "/api/status":
            self.send_json({
                "ready": True,
                "models": 2,
                "features": int(primary.n_features_in_),
                "samples": metadata["training_samples"],
                "directionVerified": direction_verified,
                "message": (
                    "Primary and experimental models connected"
                )
            })

            return

        if self.path == "/api/evaluation":
            self.send_json(evaluation)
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

            body = self.rfile.read(length)
            payload = json.loads(body)

            if not isinstance(payload, dict):
                raise ValueError("Invalid request.")

            self.send_json(
                predict(payload.get("samples"))
            )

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


def main():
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
    print("=" * 50)

    print("Primary Random Forest loaded")
    print("Experimental Random Forest loaded")
    print("Sensor fusion enabled")

    print(
        "Training samples:",
        metadata["training_samples"]
    )

    print("Features:", primary.n_features_in_)

    print(
        "Physical baseline CV:",
        f"{evaluation['baseline']['accuracy']:.2%}"
    )

    print()
    print("http://localhost:8000")
    print("Ctrl+C to stop")
    print()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()