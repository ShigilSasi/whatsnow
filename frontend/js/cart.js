// =================================
// CART MANAGEMENT
// =================================

// Use the same storage key throughout the application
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


function saveCart(cart) {

    localStorage.setItem(
        getCurrentCartKey(),
        JSON.stringify(cart)
    );

    // Notify other JavaScript files
    window.dispatchEvent(new Event("cartUpdated"));

    updateCartCount();

}


function formatPrice(price) {

    return "₹" + Number(price).toLocaleString("en-IN");

}


// =================================
// UPDATE NAVBAR CART COUNT
// =================================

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


// =================================
// DISPLAY CART
// =================================

function displayCart() {

    const cart = getCart();

    const cartItems = document.getElementById("cartItems");

    if (!cartItems) {
        return;
    }

    cartItems.innerHTML = "";

    updateCartCount();

    if (cart.length === 0) {

        cartItems.innerHTML = `
            <div class="empty-cart">
                <h2>Your cart is empty 🛒</h2>
                <p>Explore our store and add some products!</p>
            </div>
        `;

        updateSummary(0);

        return;
    }

    let subtotal = 0;

    cart.forEach((product, index) => {

        const price = Number(product.price);

        const quantity = Number(product.quantity || 1);

        const itemTotal = price * quantity;

        subtotal += itemTotal;

        cartItems.innerHTML += `
            <div class="cart-item">

                <div class="cart-item-image">
                    ${escapeHTML(product.image || "📦")}
                </div>

                <div class="cart-item-details">

                    <h3>${escapeHTML(product.name)}</h3>

                    <p>${formatPrice(price)}</p>

                    <div class="quantity-controls">

                        <button onclick="changeQuantity(${index}, -1)">
                            −
                        </button>

                        <span>${quantity}</span>

                        <button onclick="changeQuantity(${index}, 1)">
                            +
                        </button>

                    </div>

                    <button class="remove-cart-item"
                        onclick="removeItem(${index})">
                        Remove
                    </button>

                </div>

                <div class="cart-item-total">
                    ${formatPrice(itemTotal)}
                </div>

            </div>
        `;

    });

    updateSummary(subtotal);

}


// =================================
// UPDATE QUANTITY
// =================================

function changeQuantity(index, change) {

    const cart = getCart();

    if (!cart[index]) {
        return;
    }

    const currentQuantity = Number(cart[index].quantity || 1);

    const newQuantity = currentQuantity + change;

    if (newQuantity <= 0) {
        return;
    }

    const stock = Number(cart[index].stock || 100);

    if (newQuantity > stock) {

        alert("Maximum available stock reached.");

        return;

    }

    cart[index].quantity = newQuantity;

    saveCart(cart);

    displayCart();

}


// =================================
// REMOVE ITEM
// =================================

function removeItem(index) {

    const cart = getCart();

    if (index < 0 || index >= cart.length) {
        return;
    }

    cart.splice(index, 1);

    saveCart(cart);

    displayCart();

}


// =================================
// UPDATE ORDER SUMMARY
// =================================

function updateSummary(subtotal) {

    const cartSubtotal = document.getElementById("cartSubtotal");

    const cartTotal = document.getElementById("cartTotal");

    const checkoutBtn = document.getElementById("checkoutBtn");

    if (cartSubtotal) {

        cartSubtotal.textContent = formatPrice(subtotal);

    }

    if (cartTotal) {

        cartTotal.textContent = formatPrice(subtotal);

    }

    if (checkoutBtn) {

        checkoutBtn.disabled = subtotal <= 0;

        checkoutBtn.style.display = "block";

        checkoutBtn.style.width = "100%";

        checkoutBtn.style.padding = "14px";

        checkoutBtn.style.background = "#97144D";

        checkoutBtn.style.color = "white";

        checkoutBtn.style.border = "none";

        checkoutBtn.style.borderRadius = "8px";

        checkoutBtn.style.cursor = subtotal > 0
            ? "pointer"
            : "not-allowed";

    }

}


// =================================
// PROCEED TO CHECKOUT
// =================================

function proceedToCheckout() {

    const cart = getCart();

    if (cart.length === 0) {

        alert("Your cart is empty!");

        return;

    }

    window.location.href = "/checkout.html";

}


// =================================
// HTML ESCAPING
// =================================

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, function(character) {

        const entities = {

            "&": "&amp;",

            "<": "&lt;",

            ">": "&gt;",

            '"': "&quot;",

            "'": "&#039;"

        };

        return entities[character];

    });

}


// =================================
// INITIALIZE CART
// =================================

document.addEventListener("DOMContentLoaded", function() {

    displayCart();

});


// =================================
// LISTEN FOR CART CHANGES
// =================================

window.addEventListener("cartUpdated", function() {

    updateCartCount();

});