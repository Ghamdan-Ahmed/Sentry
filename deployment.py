from flask import Flask, jsonify, request, send_from_directory

import server

app = Flask(__name__, static_folder=None)

app.config["MAX_CONTENT_LENGTH"] = 1_500_000


@app.get("/")
def home():
    return send_from_directory(server.WEB, "index.html")


@app.get("/api/status")
def status():
    return jsonify({
        "ready": True,
        "models": 2,
        "features": int(server.primary.n_features_in_),
        "samples": server.metadata["training_samples"],
        "directionVerified": server.direction_verified,
        "message": "Primary and experimental models connected"
    })


@app.get("/api/evaluation")
def evaluation():
    return jsonify(server.evaluation)


@app.post("/api/predict")
def predict():
    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid request."}), 400

    try:
        result = server.predict(payload.get("samples"))
        return jsonify(result)

    except (ValueError, TypeError, KeyError) as error:
        return jsonify({"error": str(error)}), 400

    except Exception:
        app.logger.exception("Prediction failed")
        return jsonify({"error": "Prediction failed."}), 500


@app.get("/<path:filename>")
def assets(filename):
    return send_from_directory(server.WEB, filename)
