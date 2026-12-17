
import os
import requests
import joblib
import pandas as pd

from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# -----------------------------
# FILES AND DATA
# -----------------------------

MODEL_FILE = "farmerwise_expanded_model.joblib"

DATA_URL = (
    "https://raw.githubusercontent.com/"
    "priyanshupriyank04/india-district-crop-dataset/"
    "main/data/final/"
    "india_district_crop_dataset_1997_2015.csv"
)

NUMERIC_FEATURES = [
    "soil_ph_h2o_0_30cm",
    "soil_total_n_g_kg_0_30cm",
    "soil_soc_g_kg_0_30cm",
    "soil_clay_pct_0_30cm",
    "soil_sand_pct_0_30cm",
    "soil_silt_pct_0_30cm",
    "temp_mean_c",
    "temp_max_c",
    "temp_min_c",
    "humidity_pct",
    "rainfall_mm",
    "elevation_m",
    "annual_rainfall_mm",
    "annual_temp_mean_c",
    "annual_humidity_pct",
    "solar_mj_m2_day",
    "wind_m_s"
]

FEATURES = NUMERIC_FEATURES + ["state", "season"]

# Load your own trained model
model = joblib.load(MODEL_FILE)

# Load district agricultural dataset
df = pd.read_csv(DATA_URL)

required_columns = FEATURES + [
    "state", "district", "season",
    "centroid_lat", "centroid_lon"
]

missing = [c for c in required_columns if c not in df.columns]

if missing:
    raise ValueError(f"Dataset missing columns: {missing}")

# -----------------------------
# HELPER FUNCTIONS
# -----------------------------

def clean_text(value):
    return str(value).strip().casefold()


def get_district_rows(state, district):
    return df[
        (df["state"].apply(clean_text) == clean_text(state)) &
        (df["district"].apply(clean_text) == clean_text(district))
    ].copy()


def get_weather(latitude, longitude):
    url = "https://api.open-meteo.com/v1/forecast"

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": (
            "temperature_2m,"
            "relative_humidity_2m,"
            "precipitation"
        ),
        "daily": "precipitation_sum",
        "forecast_days": 1,
        "timezone": "auto"
    }

    response = requests.get(url, params=params, timeout=20)
    response.raise_for_status()

    data = response.json()
    current = data["current"]

    return {
        "temperature": current["temperature_2m"],
        "humidity": current["relative_humidity_2m"],
        "current_precipitation": current["precipitation"],
        "rainfall_forecast_mm": data["daily"]["precipitation_sum"][0],
        "latitude": latitude,
        "longitude": longitude
    }


# -----------------------------
# HOME / HEALTH CHECK
# -----------------------------

@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "FarmerWise API is running!",
        "crop_categories": len(model.named_steps["classifier"].classes_)
    })


# -----------------------------
# ALL AVAILABLE LOCATIONS
# -----------------------------

@app.route("/locations", methods=["GET"])
def locations():

    location_data = {}

    pairs = df[["state", "district"]].dropna().drop_duplicates()

    for _, row in pairs.iterrows():
        state = str(row["state"]).strip()
        district = str(row["district"]).strip()

        location_data.setdefault(state, []).append(district)

    for state in location_data:
        location_data[state] = sorted(
            set(location_data[state]),
            key=str.casefold
        )

    seasons = sorted(
        df["season"].dropna().astype(str).unique().tolist()
    )

    return jsonify({
        "states": sorted(location_data.keys(), key=str.casefold),
        "districts": location_data,
        "seasons": seasons
    })


# -----------------------------
# WEATHER: GPS OR DISTRICT
# -----------------------------

@app.route("/weather", methods=["GET"])
def weather():

    try:

        lat = request.args.get("lat")
        lon = request.args.get("lon")

        if lat is not None and lon is not None:

            latitude = float(lat)
            longitude = float(lon)

            if not (-90 <= latitude <= 90):
                return jsonify({"error": "Invalid latitude"}), 400

            if not (-180 <= longitude <= 180):
                return jsonify({"error": "Invalid longitude"}), 400

            source = "GPS"

        else:

            state = request.args.get("state", "")
            district = request.args.get("district", "")

            if not state or not district:
                return jsonify({
                    "error": "Provide GPS coordinates or state and district"
                }), 400

            rows = get_district_rows(state, district)

            if rows.empty:
                return jsonify({
                    "error": "District not found in agricultural dataset"
                }), 404

            latitude = rows["centroid_lat"].median()
            longitude = rows["centroid_lon"].median()

            if pd.isna(latitude) or pd.isna(longitude):
                return jsonify({
                    "error": "Coordinates unavailable for this district"
                }), 404

            source = "District coordinates"

        result = get_weather(latitude, longitude)
        result["source"] = source

        return jsonify(result)

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# -----------------------------
# CROP PREDICTION
# -----------------------------

@app.route("/predict", methods=["POST"])
def predict():

    try:

        data = request.get_json(silent=True) or {}

        state = data.get("state", "").strip()
        district = data.get("district", "").strip()
        season = data.get("season", "").strip()

        if not state or not district or not season:
            return jsonify({
                "error": "State, district and season are required"
            }), 400

        rows = get_district_rows(state, district)

        if rows.empty:
            return jsonify({
                "error": "No historical agricultural data for this district"
            }), 404

        # Prefer records from the selected season.
        season_rows = rows[
            rows["season"].apply(clean_text) == clean_text(season)
        ]

        # If that season is unavailable, use the district's
        # historical soil/climate median, but retain the
        # farmer's selected season as the model input.
        if season_rows.empty:
            feature_rows = rows
            season_fallback = True
        else:
            feature_rows = season_rows
            season_fallback = False

        # Historical median environmental values
        values = feature_rows[NUMERIC_FEATURES].median()

        if values.isna().any():
            return jsonify({
                "error": "Some required historical soil or climate data is missing"
            }), 422

        input_data = {
            feature: values[feature]
            for feature in NUMERIC_FEATURES
        }

        input_data["state"] = state
        input_data["season"] = season

        input_df = pd.DataFrame([input_data], columns=FEATURES)

        probabilities = model.predict_proba(input_df)[0]
        classes = model.named_steps["classifier"].classes_

        top_indices = probabilities.argsort()[-5:][::-1]

        recommendations = []

        for index in top_indices:
            recommendations.append({
                "crop": str(classes[index]),
                "probability": round(
                    float(probabilities[index]) * 100, 2
                )
            })

        return jsonify({
            "state": state,
            "district": district,
            "season": season,
            "recommendations": recommendations,
            "season_data_fallback": season_fallback,
            "soil_type_used_by_model": False,
            "message": (
                "Soil type is collected by the website but is not "
                "a feature in this trained model."
            )
        })

    except Exception as error:
        return jsonify({"error": str(error)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
