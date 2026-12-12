// ======================================
// WHAT'SNOW - FRONTEND JAVASCRIPT
// ======================================

// Backend API URL
const API_URL = "/api";


// ======================================
// CART MANAGEMENT
// ======================================

function getCurrentCartKey() {
    const currentUser = JSON.parse(
        localStorage.getItem("currentUser") || "null"
    );

    if (
        currentUser &&
        currentUser.role === "buyer" &&
        currentUser.id != null
    ) {
        return `whatsnow_cart_user_${currentUser.id}`;
    }

    return "whatsnow_cart_guest";
}

function getCart() {

    return JSON.parse(
        localStorage.getItem(getCurrentCartKey()) || "[]"
    );

}


function updateCartCount() {

    const cart = getCart();

    const totalItems = cart.reduce((total, item) => {

        return total + Number(item.quantity || 1);

    }, 0);

    const cartCount = document.getElementById("cartCount");

    if (cartCount) {
        cartCount.innerText = totalItems;
    }

}


// ======================================
// ADD PRODUCT TO CART
// ======================================

function addToCart(id, name, price, image, stock) {

    if (!id) {

        alert("This product is not connected to the shop database yet.");

        return;

    }

    let cart = getCart();

    // Check whether product already exists using database ID
    const existingItem = cart.find(
        item => Number(item.id) === Number(id)
    );

    if (existingItem) {

        if (Number(existingItem.quantity) >= Number(stock)) {

            alert("Maximum available stock reached.");

            return;

        }

        existingItem.quantity =
            Number(existingItem.quantity || 1) + 1;

    } else {

        cart.push({

            id: Number(id),

            name: name,

            price: Number(price),

            quantity: 1,

            image: image || "📦",

            stock: Number(stock || 0)

        });

    }

    localStorage.setItem(
        getCurrentCartKey(),
        JSON.stringify(cart)
    );

    updateCartCount();

    window.dispatchEvent(new Event("cartUpdated"));

    alert(name + " added to your cart!");

}


function showCart() {

    window.location.href = "/cart.html";

}


// ======================================
// LOGOUT
// ======================================

function logout() {

    localStorage.removeItem("accessToken");

    localStorage.removeItem("currentUser");

    alert("You have logged out successfully!");

    window.location.href = "/";

}


// ======================================
// BUYER LOGIN / LOGOUT NAVBAR
// ======================================

function updateAuthUI() {

    const loginButton = document.querySelector(".login-btn");

    if (!loginButton) {
        return;
    }

    const currentUser = JSON.parse(
        localStorage.getItem("currentUser") || "null"
    );

    let logoutButton = document.getElementById("logoutBtn");

    if (currentUser && currentUser.name) {

        loginButton.innerText = currentUser.name;

        loginButton.href = "#";

        loginButton.title = "Logged in as " + currentUser.name;

        if (!logoutButton) {

            logoutButton = document.createElement("a");

            logoutButton.id = "logoutBtn";

            logoutButton.innerText = "Logout";

            logoutButton.href = "#";

            loginButton.insertAdjacentElement(
                "afterend",
                logoutButton
            );

        }

        logoutButton.onclick = function(event) {

            event.preventDefault();

            logout();

        };

    } else {

        loginButton.innerText = "Login";

        loginButton.href = "/login.html";

        loginButton.title = "Login to your account";

        if (logoutButton) {
            logoutButton.remove();
        }

    }

}


// ======================================
// FETCH PRODUCTS FROM FASTAPI
// ======================================

async function loadProducts(category = "All", search = "") {

    const productGrid = document.getElementById("productGrid");

    if (!productGrid) {
        return;
    }

    productGrid.innerHTML = "<p>Loading products...</p>";

    try {

        const params = new URLSearchParams();

        if (category !== "All") {
            params.append("category", category);
        }

        if (search) {
            params.append("search", search);
        }

        const response = await fetch(
            `${API_URL}/products?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Unable to fetch products");
        }

        const data = await response.json();

        displayProducts(data.products);

    }

    catch (error) {

        console.error("Product API error:", error);

        productGrid.innerHTML =
            "<p>Unable to load products. Please check the backend server.</p>";

    }

}


// ======================================
// DISPLAY PRODUCTS
// ======================================

function displayProducts(products) {

    const productGrid = document.getElementById("productGrid");

    if (!productGrid) {
        return;
    }

    productGrid.innerHTML = "";

    if (products.length === 0) {

        productGrid.innerHTML = "<p>No products found.</p>";

        return;

    }

    products.forEach(product => {

        const card = document.createElement("div");

        card.className = "product-card";

        card.dataset.category = product.category;

        // Product image
        const image = document.createElement("div");

        image.className = "product-image";

        image.innerText = product.image || "🛍️";

        // Product name
        const name = document.createElement("h3");

        name.innerText = product.name;

        // Description
        const description = document.createElement("p");

        description.innerText = product.description || "";

        // Price
        const price = document.createElement("p");

        price.innerText =
            "₹" + Number(product.price).toLocaleString("en-IN");

        // Stock
        const stock = document.createElement("p");

        stock.innerText = "Stock: " + product.stock;

        // Add to cart button
        const button = document.createElement("button");

        button.innerText = "Add to Cart";

        button.disabled = product.stock <= 0;

        if (product.stock <= 0) {

            button.innerText = "Out of Stock";

        }

        // IMPORTANT: Pass database product ID
        button.onclick = function() {

            addToCart(
                product.id,
                product.name,
                product.price,
                product.image,
                product.stock
            );

        };

        card.appendChild(image);

        card.appendChild(name);

        card.appendChild(description);

        card.appendChild(price);

        card.appendChild(stock);

        card.appendChild(button);

        productGrid.appendChild(card);

    });

}


// ======================================
// SEARCH
// ======================================

async function searchProducts() {

    const searchInput = document.getElementById("searchInput");

    if (!searchInput) {
        return;
    }

    const searchValue = searchInput.value.trim();

    await loadProducts("All", searchValue);

    const cards = document.querySelectorAll(
        ".live-card, .video-card"
    );

    cards.forEach(card => {

        const content = card.innerText.toLowerCase();

        card.style.display =
            content.includes(searchValue.toLowerCase()) ? "" : "none";

    });

    const productsSection = document.getElementById("products");

    if (productsSection) {

        productsSection.scrollIntoView({
            behavior: "smooth"
        });

    }

}


// ======================================
// CATEGORY FILTER
// ======================================

async function filterCategory(category) {

    await loadProducts(category);

    const searchInput = document.getElementById("searchInput");

    if (searchInput) {
        searchInput.value = "";
    }

    document.querySelectorAll(".live-card, .video-card").forEach(card => {

        card.style.display = "";

    });

    const productsSection = document.getElementById("products");

    if (productsSection) {

        productsSection.scrollIntoView({
            behavior: "smooth"
        });

    }

}


// ======================================
// LIVE SHOPPING ROOM
// ======================================

function joinLive(showName) {

    const modal = document.getElementById("liveModal");

    if (!modal) {
        return;
    }

    modal.style.display = "block";

    document.body.style.overflow = "hidden";

    document.getElementById("liveTitle").innerText = showName;

    document.getElementById("sellerName").innerText =
        showName + " Seller";

    const products = {

        "Sneaker Collection": {
            name: "Premium Sneakers",
            price: 2999,
            viewers: "2,400"
        },

        "Beauty Essentials": {
            name: "Beauty Care Kit",
            price: 1499,
            viewers: "1,800"
        },

        "Luxury Watches": {
            name: "Classic Luxury Watch",
            price: 5999,
            viewers: "950"
        }

    };

    const product = products[showName];

    if (product) {

        document.getElementById("liveProductName").innerText =
            product.name;

        document.getElementById("liveProductPrice").innerText =
            "₹" + product.price.toLocaleString("en-IN");

        document.getElementById("viewerCount").innerText =
            product.viewers;

        modal.dataset.productName = product.name;

        modal.dataset.productPrice = product.price;

    }

    document.getElementById("currentBid").innerText = "1500";

    document.getElementById("chatMessages").innerHTML = `
        <p><strong>Priya:</strong> Amazing collection!</p>
        <p><strong>Rahul:</strong> Is this available?</p>
        <p><strong>Seller:</strong> Yes, available!</p>
    `;

}


// ======================================
// CLOSE LIVE ROOM
// ======================================

function closeLive() {

    const modal = document.getElementById("liveModal");

    if (modal) {
        modal.style.display = "none";
    }

    document.body.style.overflow = "auto";

}


// ======================================
// LIVE PRODUCT
// ======================================

function addLiveProductToCart() {

    alert(
        "Live shopping products are demo products and are not yet connected to the shop database."
    );

}


// ======================================
// LIVE AUCTION
// ======================================

function placeBid() {

    const bidElement = document.getElementById("currentBid");

    if (!bidElement) {
        return;
    }

    let currentBid = Number(bidElement.innerText);

    currentBid += 100;

    bidElement.innerText = currentBid;

    alert("Your bid is now ₹" + currentBid);

}


// ======================================
// LIVE CHAT
// ======================================

function sendMessage() {

    const input = document.getElementById("chatInput");

    if (!input) {
        return;
    }

    const message = input.value.trim();

    if (message === "") {
        return;
    }

    const chat = document.getElementById("chatMessages");

    const newMessage = document.createElement("p");

    const username = document.createElement("strong");

    username.innerText = "You: ";

    newMessage.appendChild(username);

    newMessage.appendChild(document.createTextNode(message));

    chat.appendChild(newMessage);

    input.value = "";

    chat.scrollTop = chat.scrollHeight;

}


// ======================================
// VIDEO SHOPPING
// ======================================

function shopVideoProduct(productName) {

    const searchInput = document.getElementById("searchInput");

    if (searchInput) {

        searchInput.value = productName;

        searchProducts();

    }

}


// ======================================
// INITIALIZE APPLICATION
// ======================================

document.addEventListener("DOMContentLoaded", function () {

    updateCartCount();

    updateAuthUI();

    loadProducts();

    console.log("What'sNow loaded successfully!");

});


// ======================================
// LISTEN FOR CART CHANGES
// ======================================

window.addEventListener("cartUpdated", function () {

    updateCartCount();

});


// ======================================
// LISTEN FOR OTHER TAB CHANGES
// ======================================

window.addEventListener("storage", function () {

    updateCartCount();

    updateAuthUI();

});