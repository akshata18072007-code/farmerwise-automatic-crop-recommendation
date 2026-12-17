
import os
import joblib
import requests
import pandas as pd

from flask import Flask, request, jsonify
from flask_cors import CORS

# ==========================================
# FLASK APPLICATION
# ==========================================

app = Flask(__name__)
CORS(app)

# ==========================================
# MODEL CONFIGURATION - GITHUB V7.0
# ==========================================

MODEL_FILE = "farmerwise_20_tree_model.joblib"

MODEL_URL = (
    "https://github.com/akshata18072007-code/"
    "farmerwise-automatic-crop-recommendation/"
    "releases/download/v7.0/"
    "farmerwise_20_tree_model.joblib"
)


def download_model():

    if (
        os.path.exists(MODEL_FILE)
        and os.path.getsize(MODEL_FILE) > 1_000_000
    ):
        print("Model file already exists.", flush=True)
        return

    print("Downloading FarmerWise v7.0 model...", flush=True)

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
            raise RuntimeError("Invalid or incomplete model download.")

        os.replace(temp_file, MODEL_FILE)

        print("Model downloaded successfully.", flush=True)

    except Exception:

        if os.path.exists(temp_file):
            os.remove(temp_file)

        raise


print("Starting FarmerWise backend...", flush=True)

download_model()

print("Loading 20-tree model...", flush=True)

model = joblib.load(MODEL_FILE)

model.named_steps["classifier"].n_jobs = 1

print("Model loaded successfully!", flush=True)

print(
    "Number of trees:",
    len(model.named_steps["classifier"].estimators_),
    flush=True
)

print(
    "Crop categories:",
    len(model.named_steps["classifier"].classes_),
    flush=True
)


# ==========================================
# DATASET CONFIGURATION
# ==========================================

DATA_URL = (
    "https://raw.githubusercontent.com/"
    "priyanshupriyank04/india-district-crop-dataset/"
    "main/dataset_v2/india_district_crop_dataset_v2.csv"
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

FEATURES = NUMERIC_FEATURES + [
    "state",
    "season"
]

USE_COLUMNS = FEATURES + [
    "district",
    "centroid lat",
    "centroid_lon"
]


# ==========================================
# LOAD ONLY REQUIRED DATA
# ==========================================

print("Downloading required agricultural CSV data...", flush=True)

try:

    df = pd.read_csv(
        DATA_URL,
        usecols=USE_COLUMNS,
        low_memory=False
    )

except Exception as error:

    raise RuntimeError(
        "Could not load agricultural dataset: " + str(error)
    )


print("Dataset downloaded.", flush=True)

df.rename(
    columns={
        "centroid lat": "centroid_lat"
    },
    inplace=True
)

# Convert numerical columns
for column in NUMERIC_FEATURES + [
    "centroid_lat",
    "centroid_lon"
]:
    df[column] = pd.to_numeric(
        df[column],
        errors="coerce"
    )

# Normalize location and season fields
for column in ["state", "district", "season"]:

    df[column] = (
        df[column]
        .astype("string")
        .str.strip()
    )

df.dropna(
    subset=["state", "district", "season"],
    inplace=True
)

df["_state_key"] = df["state"].str.casefold()
df["_district_key"] = df["district"].str.casefold()
df["_season_key"] = df["season"].str.casefold()

print("Preparing compact district summaries...", flush=True)

GROUP_COLUMNS = [
    "_state_key",
    "_district_key",
    "_season_key"
]

# Store only one median feature row per district and season.
season_stats = (
    df.groupby(
        GROUP_COLUMNS,
        observed=True
    )[NUMERIC_FEATURES]
    .median()
    .reset_index()
)

# Store district-level fallback values.
district_stats = (
    df.groupby(
        ["_state_key", "_district_key"],
        observed=True
    )[NUMERIC_FEATURES]
    .median()
    .reset_index()
)

# Keep district names and coordinates for location/weather.
locations_df = (
    df.groupby(
        ["_state_key", "_district_key"],
        observed=True
    )
    .agg(
        state=("state", "first"),
        district=("district", "first"),
        latitude=("centroid_lat", "median"),
        longitude=("centroid_lon", "median")
    )
    .reset_index()
)

# Keep available season names.
season_names = sorted(
    df["season"].dropna().unique().tolist(),
    key=str.casefold
)

# Release the large original dataset.
del df

print("Compact dataset prepared.", flush=True)

print(
    "District count:",
    len(locations_df),
    flush=True
)

print(
    "Season summary count:",
    len(season_stats),
    flush=True
)

print(
    "Summary memory:",
    round(
        (
            season_stats.memory_usage(deep=True).sum()
            + district_stats.memory_usage(deep=True).sum()
            + locations_df.memory_usage(deep=True).sum()
        ) / (1024 * 1024),
        2
    ),
    "MB",
    flush=True
)


# ==========================================
# HELPER FUNCTIONS
# ==========================================

def clean_text(value):

    return str(value).strip().casefold()


def get_location(state, district):

    state_key = clean_text(state)
    district_key = clean_text(district)

    result = locations_df.loc[
        (locations_df["_state_key"] == state_key)
        & (locations_df["_district_key"] == district_key)
    ]

    if result.empty:
        return None

    return result.iloc[0]


def get_feature_values(state, district, season):

    state_key = clean_text(state)
    district_key = clean_text(district)
    season_key = clean_text(season)

    result = season_stats.loc[
        (season_stats["_state_key"] == state_key)
        & (season_stats["_district_key"] == district_key)
        & (season_stats["_season_key"] == season_key)
    ]

    fallback = False

    if result.empty:

        result = district_stats.loc[
            (district_stats["_state_key"] == state_key)
            & (district_stats["_district_key"] == district_key)
        ]

        fallback = True

    if result.empty:
        return None, fallback

    return result.iloc[0][NUMERIC_FEATURES], fallback


# ==========================================
# HOME ROUTE
# ==========================================

@app.route("/", methods=["GET"])
def home():

    return jsonify({
        "message": "FarmerWise API is running!",
        "model": "20-tree Random Forest",
        "crop_categories": len(
            model.named_steps["classifier"].classes_
        )
    })


# ==========================================
# LOCATIONS ROUTE
# ==========================================

@app.route("/locations", methods=["GET"])
def locations():

    location_data = {}

    for row in locations_df.itertuples(index=False):

        state = str(row.state)
        district = str(row.district)

        location_data.setdefault(
            state,
            []
        ).append(district)

    for state in location_data:

        location_data[state] = sorted(
            set(location_data[state]),
            key=str.casefold
        )

    return jsonify({
        "states": sorted(
            location_data.keys(),
            key=str.casefold
        ),
        "districts": location_data,
        "seasons": season_names
    })


# ==========================================
# WEATHER FUNCTION
# ==========================================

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
        "rainfall_forecast_mm": (
            data["daily"]["precipitation_sum"][0]
        ),
        "latitude": latitude,
        "longitude": longitude
    }


# ==========================================
# WEATHER API ROUTE
# ==========================================

@app.route("/weather", methods=["GET"])
def weather():

    try:

        lat = request.args.get("lat")
        lon = request.args.get("lon")

        if lat is not None and lon is not None:

            latitude = float(lat)
            longitude = float(lon)

            if not (-90 <= latitude <= 90):
                return jsonify({
                    "error": "Invalid latitude"
                }), 400

            if not (-180 <= longitude <= 180):
                return jsonify({
                    "error": "Invalid longitude"
                }), 400

            source = "GPS"

        else:

            state = request.args.get("state", "")
            district = request.args.get("district", "")

            if not state or not district:

                return jsonify({
                    "error": (
                        "Provide GPS coordinates or "
                        "state and district"
                    )
                }), 400

            location = get_location(state, district)

            if location is None:

                return jsonify({
                    "error": "District not found"
                }), 404

            latitude = location["latitude"]
            longitude = location["longitude"]

            if pd.isna(latitude) or pd.isna(longitude):

                return jsonify({
                    "error": "District coordinates unavailable"
                }), 404

            source = "District coordinates"

        result = get_weather(
            latitude,
            longitude
        )

        result["source"] = source

        return jsonify(result)

    except Exception as error:

        app.logger.exception("Weather request failed")

        return jsonify({
            "error": str(error)
        }), 500


# ==========================================
# CROP PREDICTION API
# ==========================================

@app.route("/predict", methods=["POST"])
def predict():

    try:

        data = request.get_json(silent=True) or {}

        state = str(
            data.get("state", "")
        ).strip()

        district = str(
            data.get("district", "")
        ).strip()

        season = str(
            data.get("season", "")
        ).strip()

        if not state or not district or not season:

            return jsonify({
                "error": (
                    "State, district and season are required"
                )
            }), 400

        feature_values, fallback = get_feature_values(
            state,
            district,
            season
        )

        if feature_values is None:

            return jsonify({
                "error": (
                    "No historical agricultural data "
                    "for this district"
                )
            }), 404

        if feature_values.isna().any():

            return jsonify({
                "error": (
                    "Some required soil or climate "
                    "data is missing"
                )
            }), 422

        input_data = {
            feature: feature_values[feature]
            for feature in NUMERIC_FEATURES
        }

        input_data["state"] = state
        input_data["season"] = season

        input_df = pd.DataFrame(
            [input_data],
            columns=FEATURES
        )

        probabilities = model.predict_proba(input_df)[0]

        classes = (
            model.named_steps["classifier"].classes_
        )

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
            "season_data_fallback": fallback,
            "soil_type_used_by_model": False,
            "message": (
                "Recommendations use historical district "
                "soil and climate data."
            )
        })

    except Exception as error:

        app.logger.exception("Prediction failed")

        return jsonify({
            "error": str(error)
        }), 500


# ==========================================
# START APPLICATION
# ==========================================

if __name__ == "__main__":

    port = int(
        os.environ.get("PORT", 5000)
    )

    app.run(
        host="0.0.0.0",
        port=port
    )








            
    










        

        


    

