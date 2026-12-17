const API_URL = "https://farmerwise-backend-3.onrender.com";
const stateSelect = document.getElementById("state");
const districtSelect = document.getElementById("district");
const seasonSelect = document.getElementById("season");

const weatherBtn = document.getElementById("weatherBtn");
const weatherStatus = document.getElementById("weatherStatus");

const cropForm = document.getElementById("cropForm");
const resultSection = document.getElementById("resultSection");
const resultContainer = document.getElementById("result");

let locations = {};
let gpsCoordinates = null;

function setWeather(data) {
    document.getElementById("temperature").value =
        data.temperature ?? "";

    document.getElementById("humidity").value =
        data.humidity ?? "";

    document.getElementById("rainfall").value =
        data.rainfall_forecast_mm ?? "";

    weatherStatus.textContent =
        `Weather loaded using ${data.source}.`;
}

async function loadLocations() {
    try {
        const response = await fetch(`${API_URL}/locations`);

        if (!response.ok) {
            throw new Error("Could not load locations");
        }

        const data = await response.json();

        locations = data.districts;

        stateSelect.innerHTML =
            '<option value="">Choose State</option>';

        data.states.forEach(state => {
            const option = document.createElement("option");
            option.value = state;
            option.textContent = state;
            stateSelect.appendChild(option);
        });

        districtSelect.innerHTML =
            '<option value="">Choose District</option>';

        seasonSelect.innerHTML =
            '<option value="">Choose Season</option>';

        data.seasons.forEach(season => {
            const option = document.createElement("option");
            option.value = season;
            option.textContent = season;
            seasonSelect.appendChild(option);
        });

    } catch (error) {
        weatherStatus.textContent =
            "Unable to load locations. Check backend connection.";

        console.error(error);
    }
}

stateSelect.addEventListener("change", function () {
    districtSelect.innerHTML =
        '<option value="">Choose District</option>';

    const districtList = locations[this.value] || [];

    districtList.forEach(district => {
        const option = document.createElement("option");
        option.value = district;
        option.textContent = district;
        districtSelect.appendChild(option);
    });
});

async function getDistrictWeather() {
    const state = stateSelect.value;
    const district = districtSelect.value;

    if (!state || !district) return;

    gpsCoordinates = null;
    weatherStatus.textContent =
        "Retrieving district weather...";

    try {
        const params = new URLSearchParams({
            state: state,
            district: district
        });

        const response = await fetch(
            `${API_URL}/weather?${params}`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Weather unavailable");
        }

        setWeather(data);

    } catch (error) {
        weatherStatus.textContent = error.message;
    }
}

districtSelect.addEventListener(
    "change",
    getDistrictWeather
);

weatherBtn.addEventListener("click", function () {
    if (!navigator.geolocation) {
        weatherStatus.textContent =
            "GPS is not supported by your browser.";
        return;
    }

    weatherStatus.textContent =
        "Waiting for location permission...";

    navigator.geolocation.getCurrentPosition(
        async position => {
            try {
                const lat = position.coords.latitude;
                const lon = position.coords.longitude;

                const params = new URLSearchParams({
                    lat: lat,
                    lon: lon
                });

                weatherStatus.textContent =
                    "Getting GPS weather...";

                const response = await fetch(
                    `${API_URL}/weather?${params}`
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(
                        data.error || "GPS weather unavailable"
                    );
                }

                gpsCoordinates = { latitude: lat, longitude: lon };

                setWeather(data);

            } catch (error) {
                weatherStatus.textContent = error.message;
            }
        },
        error => {
            weatherStatus.textContent =
                "Please allow location permission and try again.";
        },
        {
            enableHighAccuracy: true,
            timeout: 15000
        }
    );
});

cropForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const payload = {
        state: stateSelect.value,
        district: districtSelect.value,
        soil_type: document.getElementById("soil").value,
        season: seasonSelect.value
    };

    if (!payload.state || !payload.district ||
        !payload.soil_type || !payload.season) {
        alert("Please complete all farm details.");
        return;
    }

    const button = cropForm.querySelector(".submit-btn");
    button.disabled = true;
    button.textContent = "Finding crops...";

    try {
        const response = await fetch(`${API_URL}/predict`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Prediction failed");
        }

        resultContainer.innerHTML = "";

        data.recommendations.forEach((crop, index) => {
            const card = document.createElement("div");
            card.className = "crop-card";

            const heading = document.createElement("h3");
            heading.textContent =
                `${index + 1}. ${crop.crop}`;

            const score = document.createElement("p");
            score.textContent =
                `Model score: ${crop.probability}%`;

            card.appendChild(heading);
            card.appendChild(score);

            resultContainer.appendChild(card);
        });

        if (data.season_data_fallback) {
            const note = document.createElement("p");
            note.textContent =
                "Note: Historical data for this exact season was unavailable; district-wide historical values were used.";
            resultContainer.appendChild(note);
        }

        resultSection.hidden = false;
        resultSection.scrollIntoView({ behavior: "smooth" });

    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
        button.textContent = "🌾 Recommend Crops";
    }
});

loadLocations();
