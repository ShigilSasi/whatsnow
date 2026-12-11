const API_URL = "/api";


// =================================
// USER REGISTRATION
// =================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const role = document.getElementById("role").value;

        const message = document.getElementById("message");

        try {
            const response = await fetch(`${API_URL}/auth/register`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name,
                    email,
                    password,
                    role
                })
            });

            const data = await response.json();

            if (response.ok) {
                message.style.color = "green";
                message.textContent = "Registration successful! Redirecting...";

                setTimeout(() => {
                    window.location.href = "/login.html";
                }, 1500);

            } else {
                message.style.color = "red";
                message.textContent = data.detail || "Registration failed.";
            }

        } catch (error) {
            message.style.color = "red";
            message.textContent = "Unable to connect to server.";
            console.error(error);
        }
    });
}


// =================================
// USER LOGIN
// =================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        const message = document.getElementById("message");

        try {
            const response = await fetch(`${API_URL}/auth/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    email,
                    password
                })
            });

            const data = await response.json();

            if (response.ok) {

                // Save token using both keys for compatibility
                localStorage.setItem("token", data.access_token);
                localStorage.setItem("accessToken", data.access_token);

                // Save user information
                localStorage.setItem(
                    "currentUser",
                    JSON.stringify(data.user)
                );

                message.style.color = "green";
                message.textContent = "Login successful! Redirecting...";

                if (data.user.role === "buyer") {
                    setTimeout(() => {
                        window.location.href = "/";
                    }, 1000);

                } else if (data.user.role === "seller") {
                    setTimeout(() => {
                        window.location.href = "/seller-dashboard.html";
                    }, 1000);

                } else {
                    message.style.color = "red";
                    message.textContent = "Unknown user role.";
                }

            } else {
                message.style.color = "red";
                message.textContent = data.detail || "Login failed.";
            }

        } catch (error) {
            message.style.color = "red";
            message.textContent = "Unable to connect to server.";
            console.error(error);
        }
    });
}
