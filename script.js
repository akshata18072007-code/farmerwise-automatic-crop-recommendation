const API_URL = "YOUR_BACKEND_URL";

async function getFarmWeather() {
    if (!navigator.geolocation) {
        alert("GPS is not supported.");
        return;
    }

    navigator.geolocation.getCurrentPosition(async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        try {
            const response = await fetch(
                `${API_URL}/weather?lat=${lat}&lon=${lon}`
            );

            if (!response.ok) throw new Error("Weather unavailable");

            const weather = await response.json();

            document.getElementById("temperature").value =
                weather.temperature;

            document.getElementById("humidity").value =
                weather.humidity;

            document.getElementById("rainfall").value =
                weather.rainfall;

            alert("Weather data fetched successfully!");

        } catch (error) {
            alert("Unable to fetch weather data. Try again.");
        }
    }, () => {
        alert("Please allow location access.");
    });
}

