// =================================
// SHOPPING CART
// =================================

function displayCart() {
    const cart = getCart();
    const cartItems = document.getElementById("cartItems");
    if (!cartItems) return;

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
                    ${renderVisualHTML(product.image || "📦", product.name)}
                </div>

                <div class="cart-item-details">
                    <h3>${escapeHTML(product.name)}</h3>
                    <p>${formatINR(price)}</p>

                    <div class="quantity-controls">
                        <button onclick="changeQuantity(${index}, -1)">−</button>
                        <span>${quantity}</span>
                        <button onclick="changeQuantity(${index}, 1)">+</button>
                    </div>

                    <button class="remove-cart-item" onclick="removeItem(${index})">
                        Remove
                    </button>
                </div>

                <div class="cart-item-total">
                    ${formatINR(itemTotal)}
                </div>
            </div>
        `;
    });

    updateSummary(subtotal);
}

function changeQuantity(index, change) {
    const cart = getCart();
    if (!cart[index]) return;

    const currentQuantity = Number(cart[index].quantity || 1);
    const newQuantity = currentQuantity + change;
    if (newQuantity <= 0) return;

    const stock = Number(cart[index].stock || 100);
    if (newQuantity > stock) {
        showToast("Maximum available stock reached.", "warning");
        return;
    }

    cart[index].quantity = newQuantity;
    saveCart(cart);
    displayCart();
}

function removeItem(index) {
    const cart = getCart();
    if (index < 0 || index >= cart.length) return;
    cart.splice(index, 1);
    saveCart(cart);
    displayCart();
}

function updateSummary(subtotal) {
    const cartSubtotal = document.getElementById("cartSubtotal");
    const cartTotal = document.getElementById("cartTotal");
    const checkoutBtn = document.getElementById("checkoutBtn");

    if (cartSubtotal) cartSubtotal.textContent = formatINR(subtotal);
    if (cartTotal) cartTotal.textContent = formatINR(subtotal);
    if (checkoutBtn) {
        checkoutBtn.disabled = subtotal <= 0;
    }
}

function proceedToCheckout() {
    const cart = getCart();
    if (cart.length === 0) {
        showToast("Your cart is empty!", "warning");
        return;
    }
    window.location.href = "/checkout.html";
}

document.addEventListener("DOMContentLoaded", displayCart);
