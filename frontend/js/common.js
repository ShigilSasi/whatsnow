// ======================================
// WHAT'SNOW - SHARED FRONTEND HELPERS
// ======================================

var API_URL = window.API_URL || "/api";
window.API_URL = API_URL;

function getToken() {
    return localStorage.getItem("token") || localStorage.getItem("accessToken") || "";
}

function getCurrentUser() {
    try {
        return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
        return null;
    }
}

function getCurrentCartKey() {
    const user = getCurrentUser();
    if (user && user.role === "buyer" && user.id != null) {
        return `whatsnow_cart_user_${user.id}`;
    }
    return "whatsnow_cart_guest";
}

function getCart() {
    try {
        return JSON.parse(localStorage.getItem(getCurrentCartKey()) || "[]");
    } catch {
        return [];
    }
}

function saveCart(cart) {
    localStorage.setItem(getCurrentCartKey(), JSON.stringify(cart));
    updateCartCount();
    window.dispatchEvent(new Event("cartUpdated"));
}

function updateCartCount() {
    const cart = getCart();
    const total = cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
    const el = document.getElementById("cartCount");
    if (el) {
        el.textContent = total;
    }
}

function addProductToCart(product) {
    if (!product || !product.id) {
        showToast("This product is unavailable.", "error");
        return false;
    }
    const stock = Number(product.stock ?? 0);
    if (stock <= 0) {
        showToast("This product is out of stock.", "error");
        return false;
    }

    const cart = getCart();
    const existing = cart.find((item) => Number(item.id) === Number(product.id));
    if (existing) {
        if (Number(existing.quantity) >= stock) {
            showToast("Maximum available stock reached.", "warning");
            return false;
        }
        existing.quantity = Number(existing.quantity || 1) + 1;
        existing.stock = stock;
    } else {
        cart.push({
            id: Number(product.id),
            name: product.name,
            price: Number(product.price),
            quantity: 1,
            image: product.image || "📦",
            stock: stock,
        });
    }

    saveCart(cart);
    showToast(`${product.name} added to cart!`, "success");
    return true;
}

function logoutUser(redirectTo = "/") {
    localStorage.removeItem("token");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("currentUser");
    window.location.href = redirectTo;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[ch]));
}

function formatINR(amount) {
    return "₹" + Number(amount || 0).toLocaleString("en-IN", {
        maximumFractionDigits: 2,
    });
}

function formatDateTime(value) {
    if (!value) return "—";
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return "—";
    return dt.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function renderVisualHTML(image, alt = "Product", className = "") {
    const val = String(image || "📦").trim();
    if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("/")) {
        return `<img src="${escapeHTML(val)}" alt="${escapeHTML(alt)}" class="${escapeHTML(className)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`;
    }
    return `<span>${escapeHTML(val)}</span>`;
}

function getWebSocketURL(path) {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}${path}`;
}

function showToast(message, type = "info") {
    let container = document.getElementById("toastContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        container.className = "toast-container";
        document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("show"));
    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 300);
    }, 3400);
}

function initSharedNavbar() {
    updateCartCount();
    const nav = document.querySelector(".navbar nav");
    if (!nav) return;

    const user = getCurrentUser();
    const loginBtn = nav.querySelector(".login-btn");

    // Remove previously injected dynamic links to stay idempotent
    nav.querySelectorAll(".dynamic-nav-item").forEach((el) => el.remove());

    if (user && user.name) {
        if (user.role === "buyer" && !nav.querySelector('a[href="/my-orders.html"]')) {
            const ordersLink = document.createElement("a");
            ordersLink.href = "/my-orders.html";
            ordersLink.textContent = "📦 My Orders";
            ordersLink.className = "dynamic-nav-item";
            if (loginBtn) {
                nav.insertBefore(ordersLink, loginBtn);
            } else {
                nav.appendChild(ordersLink);
            }
        }

        if (user.role === "seller" && !nav.querySelector('a[href="/seller-dashboard.html"]')) {
            const sellerLink = document.createElement("a");
            sellerLink.href = "/seller-dashboard.html";
            sellerLink.textContent = "📊 Studio";
            sellerLink.className = "dynamic-nav-item";
            if (loginBtn) {
                nav.insertBefore(sellerLink, loginBtn);
            } else {
                nav.appendChild(sellerLink);
            }
        }

        if (loginBtn) {
            loginBtn.textContent = `${user.name}`;
            loginBtn.href = user.role === "seller" ? "/seller-dashboard.html" : "/my-orders.html";
            loginBtn.title = `Signed in as ${user.name} (${user.role})`;

            const logoutLink = document.createElement("a");
            logoutLink.href = "#";
            logoutLink.id = "logoutBtn";
            logoutLink.className = "dynamic-nav-item nav-logout";
            logoutLink.textContent = "Logout";
            logoutLink.onclick = (e) => {
                e.preventDefault();
                logoutUser("/");
            };
            loginBtn.insertAdjacentElement("afterend", logoutLink);
        }
    } else if (loginBtn) {
        loginBtn.textContent = "Login";
        loginBtn.href = "/login.html";
    }
}

document.addEventListener("DOMContentLoaded", initSharedNavbar);
window.addEventListener("cartUpdated", updateCartCount);
window.addEventListener("storage", () => {
    updateCartCount();
    initSharedNavbar();
});
