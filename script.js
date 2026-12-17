
const API_URL = "https://farmerwise-backend-3.onrender.com";

document.addEventListener("DOMContentLoaded", () => {

    const stateSelect = document.getElementById("state");
    const districtSelect = document.getElementById("district");
    const seasonSelect = document.getElementById("season");

    const weatherBtn = document.getElementById("weatherBtn");
    const weatherStatus = document.getElementById("weatherStatus");

    const cropForm = document.getElementById("cropForm");
    const resultSection = document.getElementById("resultSection");
    const resultContainer = document.getElementById("result");

    const predictionStatus =
        document.getElementById("predictionStatus");

    const temperature = document.getElementById("temperature");
    const humidity = document.getElementById("humidity");
    const rainfall = document.getElementById("rainfall");

    let locations = {};

    function status(message) {
        weatherStatus.textContent = message;
    }

    async function loadLocations() {
        stateSelect.innerHTML =
            '<option value="">Loading states...</option>';

        districtSelect.disabled = true;

        try {
            const response = await fetch(`${API_URL}/locations`);

            if (!response.ok) {
                throw new Error("Unable to retrieve locations.");
            }

            const data = await response.json();

            if (!Array.isArray(data.states) || !data.districts) {
                throw new Error("Invalid location information.");
            }

            locations = data.districts;

            stateSelect.innerHTML =
                '<option value="">Choose State</option>';

            data.states.forEach(state => {
                const option = document.createElement("option");
                option.value = state;
                option.textContent = state;
                stateSelect.appendChild(option);
            });

            seasonSelect.innerHTML =
                '<option value="">Choose Season</option>';

            data.seasons.forEach(season => {
                const option = document.createElement("option");
                option.value = season;
                option.textContent = season;
                seasonSelect.appendChild(option);
            });

            status("States and seasons loaded successfully.");

        } catch (error) {
            console.error("Location error:", error);

            stateSelect.innerHTML =
                '<option value="">Unable to load states</option>';

            status("Could not load locations. Please refresh the page.");
        }
    }

    // Load districts whenever a state is selected
    stateSelect.addEventListener("change", () => {

        const selectedState = stateSelect.value;

        districtSelect.innerHTML =
            '<option value="">Choose District</option>';

        districtSelect.disabled = true;

        const districts = locations[selectedState] || [];

        if (districts.length === 0) {
            status("No districts found for this state.");
            return;
        }

        districts.forEach(district => {
            const option = document.createElement("option");
            option.value = district;
            option.textContent = district;
            districtSelect.appendChild(option);
        });

        districtSelect.disabled = false;

        status("Districts loaded. Please select your district.");
    });

    // Retrieve weather after district selection
    async function getWeather() {

        const state = stateSelect.value;
        const district = districtSelect.value;

        if (!state || !district) return;

        status("Loading weather...");

        try {
            const params = new URLSearchParams({
                state: state,
                district: district
            });

            const response = await fetch(
                `${API_URL}/weather?${params.toString()}`
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Weather unavailable.");
            }

            temperature.value = data.temperature ?? "";
            humidity.value = data.humidity ?? "";
            rainfall.value = data.rainfall_forecast_mm ?? "";

            status("Weather loaded using " + (data.source || "weather service") + ".");

        } catch (error) {
            console.error("Weather error:", error);
            status(error.message);
        }
    }

    districtSelect.addEventListener("change", getWeather);

    // GPS weather
    weatherBtn.addEventListener("click", () => {

        if (!navigator.geolocation) {
            status("GPS is not supported by your browser.");
            return;
        }

        status("Waiting for location permission...");

        navigator.geolocation.getCurrentPosition(
            async position => {

                try {
                    const params = new URLSearchParams({
                        lat: position.coords.latitude,
                        lon: position.coords.longitude
                    });

                    status("Getting your current weather...");

                    const response = await fetch(
                        `${API_URL}/weather?${params.toString()}`
                    );

                    const data = await response.json();

                    if (!response.ok) {
                        throw new Error(data.error || "GPS weather unavailable.");
                    }

                    temperature.value = data.temperature ?? "";
                    humidity.value = data.humidity ?? "";
                    rainfall.value = data.rainfall_forecast_mm ?? "";

                    status("Current location weather loaded.");

                } catch (error) {
                    status(error.message);
                }
            },

            () => {
                status("Please allow location permission and try again.");
            },

            {
                enableHighAccuracy: true,
                timeout: 15000
            }
        );
    });

    // Crop recommendation
    cropForm.addEventListener("submit", async event => {

        event.preventDefault();

        const payload = {
            state: stateSelect.value,
            district: districtSelect.value,
            season: seasonSelect.value,
            soil_type: document.getElementById("soil").value
        };

        if (!payload.state || !payload.district ||
            !payload.season || !payload.soil_type) {

            alert("Please complete all farm details.");
            return;
        }

        const button = cropForm.querySelector(".submit-btn");

        button.disabled = true;
        button.textContent = "Finding crops...";

        predictionStatus.textContent = "Analysing your farm details...";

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
                throw new Error(data.error || "Prediction failed.");
            }

            resultContainer.innerHTML = "";

            if (!Array.isArray(data.recommendations) ||
                data.recommendations.length === 0) {
                throw new Error("No crop recommendations received.");
            }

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
                    "Historical data for this exact season was unavailable. District-wide historical values were used.";

                resultContainer.appendChild(note);
            }

            resultSection.hidden = false;

            resultSection.scrollIntoView({
                behavior: "smooth"
            });

            predictionStatus.textContent =
                "Crop recommendations generated successfully!";

        } catch (error) {

            console.error("Prediction error:", error);
            predictionStatus.textContent = error.message;

        } finally {

            button.disabled = false;
            button.textContent = "🌱 Recommend Crops";
        }
    });

    loadLocations();
});
