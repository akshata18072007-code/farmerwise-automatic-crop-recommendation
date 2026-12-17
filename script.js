
// =====================================
// FARMERWISE - JAVASCRIPT
// =====================================

// Later, replace this with your deployed Flask backend URL.
const API_URL = "YOUR_RENDER_BACKEND_URL";

// District list (initial selection options)
const districts = {
    "Karnataka": [
        "Bengaluru Urban", "Mysuru", "Mandya", "Hassan",
        "Belagavi", "Dharwad", "Shivamogga", "Tumakuru",
        "Udupi", "Dakshina Kannada", "Ballari", "Vijayapura"
    ],
    "Maharashtra": [
        "Pune", "Mumbai", "Nagpur", "Nashik",
        "Kolhapur", "Solapur", "Aurangabad", "Amravati"
    ],
    "Tamil Nadu": [
        "Chennai", "Coimbatore", "Madurai", "Salem",
        "Thanjavur", "Tiruchirappalli"
    ],
    "Andhra Pradesh": [
        "Guntur", "Krishna", "Kurnool", "Nellore",
        "Prakasam", "Anantapur"
    ],
    "Telangana": [
        "Hyderabad", "Warangal", "Karimnagar",
        "Nalgonda", "Khammam", "Nizamabad"
    ],
    "Kerala": [
        "Thiruvananthapuram", "Kochi", "Kozhikode",
        "Thrissur", "Palakkad", "Kannur"
    ],
    "Gujarat": [
        "Ahmedabad", "Surat", "Rajkot", "Vadodara",
        "Bhavnagar", "Junagadh"
    ],
    "Rajasthan": [
        "Jaipur", "Jodhpur", "Udaipur", "Kota",
        "Bikaner", "Ajmer"
    ],
    "Punjab": [
        "Amritsar", "Ludhiana", "Patiala", "Bathinda",
        "Jalandhar", "Moga"
    ],
    "Haryana": [
        "Gurugram", "Hisar", "Karnal", "Rohtak",
        "Panipat", "Ambala"
    ],
    "Uttar Pradesh": [
        "Lucknow", "Kanpur", "Agra", "Varanasi",
        "Prayagraj", "Meerut"
    ],
    "Madhya Pradesh": [
        "Bhopal", "Indore", "Jabalpur", "Gwalior",
        "Ujjain", "Sagar"
    ],
    "West Bengal": [
        "Kolkata", "Howrah", "Bardhaman", "Nadia",
        "Murshidabad", "Darjeeling"
    ],
    "Bihar": [
        "Patna", "Gaya", "Muzaffarpur", "Bhagalpur",
        "Darbhanga", "Purnia"
    ],
    "Odisha": [
        "Bhubaneswar", "Cuttack", "Puri", "Ganjam",
        "Sambalpur", "Balasore"
    ],
    "Assam": [
        "Guwahati", "Dibrugarh", "Jorhat", "Silchar",
        "Nagaon", "Tinsukia"
    ]
};

// =====================================
// 1. STATE AND DISTRICT SELECTION
// =====================================

const stateSelect = document.getElementById("state");
const districtSelect = document.getElementById("district");

stateSelect.addEventListener("change", function () {

    const selectedState = this.value;

    districtSelect.innerHTML =
        '<option value="">Choose District</option>';

    if (districts[selectedState]) {

        districts[selectedState].forEach(function (district) {

            const option = document.createElement("option");

            option.value = district;
            option.textContent = district;

            districtSelect.appendChild(option);

        });

    }

});

// =====================================
// 2. GPS WEATHER INFORMATION
// =====================================

let farmCoordinates = null;
let weatherData = null;

const weatherBtn = document.getElementById("weatherBtn");
const weatherStatus = document.getElementById("weatherStatus");

weatherBtn.addEventListener("click", function () {

    if (!navigator.geolocation) {
        weatherStatus.textContent =
            "GPS is not supported by this browser.";
        return;
    }

    weatherStatus.textContent =
        "Getting your location...";

    navigator.geolocation.getCurrentPosition(

        async function (position) {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            farmCoordinates = {
                latitude,
                longitude
            };

            try {

                weatherStatus.textContent =
                    "Retrieving weather information...";

                const url =
                    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m&daily=precipitation_sum&forecast_days=1&timezone=auto`;

                const response = await fetch(url);

                if (!response.ok) {
                    throw new Error("Weather service unavailable.");
                }

                const data = await response.json();

                const temperature =
                    data.current.temperature_2m;

                const humidity =
                    data.current.relative_humidity_2m;

                const rainfall =
                    data.daily.precipitation_sum[0];

                weatherData = {
                    temperature,
                    humidity,
                    rainfall
                };

                document.getElementById("temperature").value =
                    temperature;

                document.getElementById("humidity").value =
                    humidity;

                document.getElementById("rainfall").value =
                    rainfall;

                weatherStatus.textContent =
                    "Weather information retrieved successfully!";

            } catch (error) {

                weatherStatus.textContent =
                    "Unable to retrieve weather. Please try again.";

                console.error(error);

            }

        },

        function (error) {

            weatherStatus.textContent =
                "Location permission denied or unavailable.";

        }

    );

});

// =====================================
// 3. CROP RECOMMENDATION
// =====================================

const cropForm = document.getElementById("cropForm");
const resultSection = document.getElementById("resultSection");
const resultContainer = document.getElementById("result");
const recommendButton =
    cropForm.querySelector(".submit-btn");

cropForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const state = stateSelect.value;
    const district = districtSelect.value;
    const soil = document.getElementById("soil").value;
    const season = document.getElementById("season").value;

    if (!state || !district || !soil || !season) {
        alert("Please fill in all farm details.");
        return;
    }

    if (API_URL === "YOUR_RENDER_BACKEND_URL") {

        alert(
            "Your website is ready! First deploy the Flask backend, " +
            "then add its URL in script.js."
        );

        return;
    }

    recommendButton.disabled = true;
    recommendButton.textContent = "Finding suitable crops...";

    resultSection.hidden = true;

    try {

        const response = await fetch(`${API_URL}/predict`, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                state: state,
                district: district,
                soil_type: soil,
                season: season,

                latitude: farmCoordinates?.latitude ?? null,
                longitude: farmCoordinates?.longitude ?? null,

                temperature: weatherData?.temperature ?? null,
                humidity: weatherData?.humidity ?? null,
                rainfall: weatherData?.rainfall ?? null

            })

        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Prediction failed.");
        }

        displayResults(data);

    } catch (error) {

        alert("Unable to get crop recommendations: " + error.message);

        console.error(error);

    } finally {

        recommendButton.disabled = false;
        recommendButton.textContent = "🌾 Recommend Crops";

    }

});

// =====================================
// 4. DISPLAY RECOMMENDATIONS
// =====================================

function displayResults(data) {

    resultContainer.innerHTML = "";

    const crops = data.recommendations || [];

    if (crops.length === 0) {

        resultContainer.textContent =
            "No crop recommendations were returned.";

        resultSection.hidden = false;

        return;
    }

    crops.forEach(function (crop, index) {

        const name = typeof crop === "string"
            ? crop
            : crop.crop;

        const score = typeof crop === "string"
            ? null
            : crop.probability;

        const card = document.createElement("div");

        card.className = "crop-card";

        const heading = document.createElement("h3");
        heading.textContent = `${index + 1}. ${name}`;

        card.appendChild(heading);

        if (score !== null && score !== undefined) {

            const description = document.createElement("p");

            description.textContent =
                `Model score: ${Number(score).toFixed(1)}%`;

            card.appendChild(description);

        }

        resultContainer.appendChild(card);

    });

    resultSection.hidden = false;

    resultSection.scrollIntoView({
        behavior: "smooth"
    });

}
