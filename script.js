
const API_URL = "https://farmerwise-backend-3.onrender.com";

document.addEventListener("DOMContentLoaded", () => {
    const stateSelect = document.getElementById("state");
    const districtSelect = document.getElementById("district");
    const seasonSelect = document.getElementById("season");

    const weatherBtn = document.getElementById("weatherBtn");
    const weatherStatus = document.getElementById("weatherStatus");

    const cropForm = document.getElementById("cropForm");
    const resultSection = document.getElementById("resultSection");
    const resultContainer =
        document.getElementById("result") ||
        document.getElementById("results");

    const temperatureInput = document.getElementById("temperature");
    const humidityInput = document.getElementById("humidity");
    const rainfallInput = document.getElementById("rainfall");

    const soilSelect =
        document.getElementById("soil") ||
        document.getElementById("soil_type");

    let locations = {};
    let gpsCoordinates = null;

    // Check required HTML elements
    if (!stateSelect || !districtSelect || !seasonSelect) {
        console.error("Missing state, district, or season element in index.html.");
        return;
    }

    function setStatus(message) {
        if (weatherStatus) {
            weatherStatus.textContent = message;
        }
    }

    function setWeather(data) {
        if (temperatureInput) {
            temperatureInput.value = data.temperature ?? "";
        }

        if (humidityInput) {
            humidityInput.value = data.humidity ?? "";
        }

        if (rainfallInput) {
            rainfallInput.value = data.rainfall_forecast_mm ?? "";
        }

        setStatus(`Weather loaded using ${data.source || "weather service"}.`);
    }

    async function loadLocations() {
        stateSelect.innerHTML = '<option value="">Loading states...</option>';

        try {
            const response = await fetch(`${API_URL}/locations`);

            if (!response.ok) {
                throw new Error(`Server error: ${response.status}`);
            }

            const data = await response.json();

            if (!Array.isArray(data.states) || !data.districts) {
                throw new Error("Invalid location data received.");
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

            districtSelect.innerHTML =
                '<option value="">Choose District</option>';

            seasonSelect.innerHTML =
                '<option value="">Choose Season</option>';

            (data.seasons || []).forEach(season => {
                const option = document.createElement("option");
                option.value = season;
                option.textContent = season;
                seasonSelect.appendChild(option);
            });

            setStatus("States and districts loaded successfully.");

        } catch (error) {
            console.error("Location loading error:", error);

            stateSelect.innerHTML =
                '<option value="">Unable to load states</option>';

            setStatus("Unable to load locations. Please refresh and try again.");
        }
    }

    stateSelect.addEventListener("change", () => {
        const selectedState = stateSelect.value;

        districtSelect.innerHTML =
            '<option value="">Choose District</option>';

        const districtList = locations[selectedState] || [];

        districtList.forEach(district => {
            const option = document.createElement("option");
            option.value = district;
            option.textContent = district;
            districtSelect.appendChild(option);
        });

        setStatus("");
    });

    async function getDistrictWeather() {
        const state = stateSelect.value;
        const district = districtSelect.value;

        if (!state || !district) return;

        gpsCoordinates = null;
        setStatus("Retrieving district weather...");

        try {
            const params = new URLSearchParams({ state, district });

            const response = await fetch(
                `${API_URL}/weather?${params.toString()}`
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Weather unavailable.");
            }

            setWeather(data);

        } catch (error) {
            console.error(error);
            setStatus(error.message);
        }
    }

    districtSelect.addEventListener("change", getDistrictWeather);

    if (weatherBtn) {
        weatherBtn.addEventListener("click", () => {
            if (!navigator.geolocation) {
                setStatus("GPS is not supported by your browser.");
                return;
            }

            setStatus("Waiting for location permission...");

            navigator.geolocation.getCurrentPosition(
                async position => {
                    try {
                        const lat = position.coords.latitude;
                        const lon = position.coords.longitude;

                        const params = new URLSearchParams({
                            lat: lat,
                            lon: lon
                        });

                        setStatus("Getting GPS weather...");

                        const response = await fetch(
                            `${API_URL}/weather?${params.toString()}`
                        );

                        const data = await response.json();

                        if (!response.ok) {
                            throw new Error(
                                data.error || "GPS weather unavailable."
                            );
                        }

                        gpsCoordinates = {
                            latitude: lat,
                            longitude: lon
                        };

                        setWeather(data);

                    } catch (error) {
                        setStatus(error.message);
                    }
                },
                () => {
                    setStatus("Please allow location permission and try again.");
                },
                {
                    enableHighAccuracy: true,
                    timeout: 15000
                }
            );
        });
    }

    if (cropForm) {
        cropForm.addEventListener("submit", async event => {
            event.preventDefault();

            const payload = {
                state: stateSelect.value,
                district: districtSelect.value,
                soil_type: soilSelect ? soilSelect.value : "Unknown",
                season: seasonSelect.value
            };

            if (!payload.state || !payload.district || !payload.season) {
                alert("Please select state, district, and season.");
                return;
            }

            const button = cropForm.querySelector(".submit-btn");

            if (button) {
                button.disabled = true;
                button.textContent = "Finding crops...";
            }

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

                if (!resultContainer) {
                    throw new Error("Results container is missing in index.html.");
                }

                resultContainer.innerHTML = "";

                (data.recommendations || []).forEach((crop, index) => {
                    const card = document.createElement("div");
                    card.className = "crop-card";

                    const heading = document.createElement("h3");
                    heading.textContent = `${index + 1}. ${crop.crop}`;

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
                        "Historical data for this exact season was unavailable; district-wide historical values were used.";
                    resultContainer.appendChild(note);
                }

                if (resultSection) {
                    resultSection.hidden = false;
                    resultSection.scrollIntoView({ behavior: "smooth" });
                }

            } catch (error) {
                console.error(error);
                alert(error.message);

            } finally {
                if (button) {
                    button.disabled = false;
                    button.textContent = "🌾 Recommend Crops";
                }
            }
        });
    }

    loadLocations();
});
