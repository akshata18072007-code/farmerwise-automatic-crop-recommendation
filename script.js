
const API_URL = "https://farmerwise-backend-3.onrender.com";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    const state = $("state");
    const district = $("district");
    const season = $("season");
    const soil = $("soil");
    const form = $("cropForm");

    const weatherBtn = $("weatherBtn");
    const weatherStatus = $("weatherStatus");

    let districtsByState = {};

    function setOptions(element, values, placeholder) {
        if (!element) return;
        element.innerHTML = "";
        element.add(new Option(placeholder, ""));
        values.forEach(value => element.add(new Option(value, value)));
    }

    async function loadLocations() {
        try {
            const response = await fetch(`${API_URL}/locations`);
            if (!response.ok) throw new Error("Could not load locations");

            const data = await response.json();
            districtsByState = data.districts || {};

            setOptions(state, data.states || [], "Select State");
            setOptions(season, data.seasons || [], "Select Season");

            setOptions(district, [], "Select District");
            district.disabled = true;

            if (weatherStatus) weatherStatus.textContent =
                "Select state and district to load weather.";
        } catch (error) {
            console.error(error);
            if (weatherStatus) weatherStatus.textContent =
                "Location loading failed. Please refresh.";
        }
    }

    if (state && district) {
        state.addEventListener("change", () => {
            const key = state.value.trim().toUpperCase();
            setOptions(district, districtsByState[key] || [], "Select District");
            district.disabled = !(districtsByState[key] || []).length;
            clearWeather();
        });
    }

    function clearWeather() {
        ["temperature", "humidity", "rainfall"].forEach(id => {
            if ($(id)) $(id).value = "";
        });
    }

    async function loadWeather() {
        if (!state?.value || !district?.value) {
            if (weatherStatus) weatherStatus.textContent =
                "Please select state and district first.";
            return;
        }

        if (weatherStatus) weatherStatus.textContent = "Loading weather...";

        try {
            const response = await fetch(`${API_URL}/weather`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    state: state.value,
                    district: district.value
                })
            });

            if (!response.ok) throw new Error("Weather request failed");

            const data = await response.json();

            const temperature = data.temperature ?? data.temp_mean_c;
            const humidity = data.humidity ?? data.humidity_pct;
            const rainfall = data.rainfall ?? data.rainfall_mm;

            if (temperature != null && $("temperature"))
                $("temperature").value = temperature;
            if (humidity != null && $("humidity"))
                $("humidity").value = humidity;
            if (rainfall != null && $("rainfall"))
                $("rainfall").value = rainfall;

            if (weatherStatus) weatherStatus.textContent =
                "Weather loaded successfully.";
        } catch (error) {
            console.error(error);
            if (weatherStatus) weatherStatus.textContent =
                "Could not load weather. Try again.";
        }
    }

    if (district) {
        district.addEventListener("change", () => {
            clearWeather();
            loadWeather();
        });
    }

    if (weatherBtn) {
        weatherBtn.addEventListener("click", event => {
            event.preventDefault();
            loadWeather();
        });
    }

    // NPK values must come from a real soil-data source.
    // Do not insert invented values.
    async function loadSoilValues() {
        ["nitrogen", "phosphorus", "potassium"].forEach(id => {
            if ($(id)) $(id).value = "";
        });

        if (weatherStatus && state?.value && district?.value) {
            weatherStatus.textContent =
                "Weather loaded. NPK requires soil data from the backend.";
        }
    }

    if (district) {
        district.addEventListener("change", loadSoilValues);
    }

    if (form) {
        form.addEventListener("submit", async event => {
            event.preventDefault();

            const result = $("result");
            const status = $("predictionStatus");

            if (!state?.value || !district?.value || !season?.value) {
                alert("Please select state, district and season.");
                return;
            }

            if (status) status.textContent = "Finding suitable crops...";
            if (result) result.textContent = "";

            try {
                const response = await fetch(`${API_URL}/predict`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        state: state.value,
                        district: district.value,
                        season: season.value
                    })
                });

                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.error || "Prediction failed");
                }

                if (result) {
                    result.textContent = JSON.stringify(data, null, 2);
                }
                if (status) status.textContent = "Recommendations ready!";
            } catch (error) {
                console.error(error);
                if (status) status.textContent = error.message;
            }
        });
    }

    loadLocations();
});
