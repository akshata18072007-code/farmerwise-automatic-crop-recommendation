
from flask import Flask, request, jsonify
from flask_cors import CORS
import pickle
import numpy as np
import requests

app = Flask(__name__)
CORS(app)

# Load existing ML model
with open("farmerwise_new_model.pkl", "rb") as f:
    model = pickle.load(f)

@app.route("/")
def home():
    return "FarmerWise Automatic API is running!"

@app.route("/weather", methods=["GET"])
def weather():
    lat = request.args.get("lat")
    lon = request.args.get("lon")

    if not lat or not lon:
        return jsonify({"error": "Location required"}), 400

    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&current=temperature_2m,relative_humidity_2m"
        "&daily=precipitation_sum"
        "&forecast_days=1"
        "&timezone=auto"
    )

    response = requests.get(url, timeout=15)
    response.raise_for_status()
    data = response.json()

    return jsonify({
        "temperature": data["current"]["temperature_2m"],
        "humidity": data["current"]["relative_humidity_2m"],
        "rainfall": data["daily"]["precipitation_sum"][0]
    })

@app.route("/predict", methods=["POST"])
def predict():
    data = request.json

    features = np.array([[
        data[key] for key in model.feature_names_in_
    ]])

    prediction = model.predict(features)[0]

    return jsonify({"recommended_crop": str(prediction)})

if __name__ == "__main__":
    app.run(debug=True)
