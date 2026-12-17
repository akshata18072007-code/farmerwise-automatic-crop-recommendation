
import os
import zipfile
import joblib
import requests
import pandas as pd

from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# =====================================
# MODEL DOWNLOAD AND LOADING
# =====================================

MODEL_FILE = "farmerwise_50_tree_model.joblib"

MODEL_URL = (
    "https://github.com/akshata18072007-code/"
    "farmerwise-automatic-crop-recommendation/"
    "releases/download/v6.0/"
    "farmerwise_50_tree_model.joblib"
)


def download_model():
    if os.path.exists(MODEL_FILE) and os.path.getsize(MODEL_FILE) > 1_000_000:
        print("FarmerWise 50-tree model already exists.", flush=True)
        return

    print("Downloading FarmerWise v6.0 model...", flush=True)

    temp_file = MODEL_FILE + ".download"

    try:
        with requests.get(
            MODEL_URL,
            stream=True,
            timeout=(30, 600)
        ) as response:
            response.raise_for_status()

            with open(temp_file, "wb") as file:
                for chunk in response.iter_content(
                    chunk_size=1024 * 1024
                ):
                    if chunk:
                        file.write(chunk)

        if os.path.getsize(temp_file) < 1_000_000:
            raise RuntimeError("Downloaded model file is too small.")

        os.replace(temp_file, MODEL_FILE)

        print("Model download completed.", flush=True)

    except Exception:
        if os.path.exists(temp_file):
            os.remove(temp_file)
        raise


print("Starting FarmerWise backend...", flush=True)

download_model()

print("Loading trained model...", flush=True)

model = joblib.load(MODEL_FILE)

model.named_steps["classifier"].n_jobs = 1

print("AI model loaded successfully.", flush=True)
print(
    "Number of trees:",
    len(model.named_steps["classifier"].estimators_),
    flush=True
)


# =====================================
# AGRICULTURAL DATASET
# =====================================

DATA_ZIP_URL = (
    "https://github.com/priyanshupriyank04/"
    "india-district-crop-dataset/"
    "archive/refs/heads/main.zip"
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

DATASET_COLUMNS = FEATURES + [
    "district",
    "centroid lat",
    "centroid_lon"
]

print("Downloading agricultural dataset...", flush=True)

zip_file = "agricultural_dataset.zip"

try:
    with requests.get(
        DATA_ZIP_URL,
        stream=True,
        timeout=(30, 300)
    ) as response:

        response.raise_for_status()

        with open(zip_file, "wb") as file:
            for chunk in response.iter_content(
                chunk_size=1024 * 1024
            ):
                if chunk:
                    file.write(chunk)

    print("Dataset ZIP downloaded.", flush=True)

    with zipfile.ZipFile(zip_file) as archive:

        csv_name = next(
            name for name in archive.namelist()
            if name.endswith(
                "dataset_v2/india_district_crop_dataset_v2.csv"
            )
        )

        print("Reading required dataset columns...", flush=True)

        with archive.open(csv_name) as csv_file:
            df = pd.read_csv(
                csv_file,
                usecols=DATASET_COLUMNS,
                dtype={
                    "state": "category",
                    "district": "category",
                    "season": "category"
                },
                low_memory=False
            )

finally:
    if os.path.exists(zip_file):
        os.remove(zip_file)

df.rename(
    columns={"centroid lat": "centroid_lat"},
    inplace=True
)

required_columns = FEATURES + [
    "district",
    "centroid_lat",
    "centroid_lon"
]

missing = [
    column for column in required_columns
    if column not in df.columns
]

if missing:
    raise ValueError(f"Dataset missing columns: {missing}")

print("Preparing district lookup keys...", flush=True)

df["_state_key"] = (
    df["state"].astype("string").str.strip().str.casefold()
)

df["_district_key"] = (
    df["district"].astype("string").str.strip().str.casefold()
)

df["_season_key"] = (
    df["season"].astype("string").str.strip().str.casefold()
)

print("Agricultural dataset loaded successfully.", flush=True)
print("Dataset rows:", len(df), flush=True)
print(
    "Dataset memory:",
    round(df.memory_usage(deep=True).sum() / (1024 * 1024), 2),
    "MB",
    flush=True
)


# =====================================
# HELPER FUNCTIONS
# =====================================

def clean_text(value):
    return str(value).strip().casefold()


def get_district_rows(state, district):
    return df.loc[
        (df["_state_key"] == clean_text(state)) &
        (df["_district_key"] == clean_text(district))
    ]


# =====================================
# WEATHER FUNCTION
# =====================================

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

    response = requests.get(
        url,
        params=params,
        timeout=20
    )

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


# =====================================
# HOME / API HEALTH CHECK
# =====================================

@app.route("/", methods=["GET"])
def home():

    return jsonify({
        "message": "FarmerWise API is running!",
        "crop_categories": len(
            model.named_steps["classifier"].classes_
        ),
        "model": "50-tree Random Forest"
    })


# =====================================
# AVAILABLE STATES, DISTRICTS, SEASONS
# =====================================

@app.route("/locations", methods=["GET"])
def locations():

    pairs = (
        df[["state", "district"]]
        .dropna()
        .drop_duplicates()
    )

    location_data = {}

    for state, district in pairs.itertuples(index=False):

        state = str(state).strip()
        district = str(district).strip()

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
        "states": sorted(
            location_data.keys(),
            key=str.casefold
        ),
        "districts": location_data,
        "seasons": seasons
    })


# =====================================
# WEATHER: GPS OR DISTRICT
# =====================================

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

        app.logger.exception("Weather request failed")

        return jsonify({"error": str(error)}), 500


# =====================================
# CROP RECOMMENDATION
# =====================================

@app.route("/predict", methods=["POST"])
def predict():

    try:

        data = request.get_json(silent=True) or {}

        state = str(data.get("state", "")).strip()
        district = str(data.get("district", "")).strip()
        season = str(data.get("season", "")).strip()

        if not state or not district or not season:
            return jsonify({
                "error": "State, district and season are required"
            }), 400

        rows = get_district_rows(state, district)

        if rows.empty:
            return jsonify({
                "error": "No historical agricultural data for this district"
            }), 404

        season_rows = rows.loc[
            rows["_season_key"] == clean_text(season)
        ]

        if season_rows.empty:
            feature_rows = rows
            season_fallback = True
        else:
            feature_rows = season_rows
            season_fallback = False

        values = feature_rows[NUMERIC_FEATURES].median()

        if values.isna().any():
            return jsonify({
                "error": (
                    "Some required historical soil or climate "
                    "data is missing"
                )
            }), 422

        input_data = {
            feature: values[feature]
            for feature in NUMERIC_FEATURES
        }

        input_data["state"] = state
        input_data["season"] = season

        input_df = pd.DataFrame(
            [input_data],
            columns=FEATURES
        )

        probabilities = model.predict_proba(input_df)[0]

        classes = model.named_steps["classifier"].classes_

        top_indices = probabilities.argsort()[-5:][::-1]

        recommendations = []

        for index in top_indices:

            recommendations.append({
                "crop": str(classes[index]),
                "probability": round(
                    float(probabilities[index]) * 100,
                    2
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
                "Recommendations use historical district soil "
                "and climate data. Live weather is available "
                "through the weather endpoint."
            )
        })

    except Exception as error:

        app.logger.exception("Crop prediction failed")

        return jsonify({"error": str(error)}), 500


# =====================================
# START SERVER
# =====================================

if __name__ == "__main__":

    port = int(os.environ.get("PORT", 5000))

    app.run(
        host="0.0.0.0",
        port=port
    )







            
    










        

        


    

