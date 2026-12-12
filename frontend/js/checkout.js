const API_URL = "/api";

const checkoutForm = document.getElementById("checkoutForm");
const checkoutMessage = document.getElementById("checkoutMessage");


// =================================
// GET CART
// =================================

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

    return JSON.parse(localStorage.getItem(getCurrentCartKey())) || [];

}


// =================================
// DISPLAY ORDER SUMMARY
// =================================

function displayCheckoutSummary() {

    const cart = getCart();

    const itemsContainer = document.getElementById("checkoutItems");
    const subtotalElement = document.getElementById("checkoutSubtotal");
    const totalElement = document.getElementById("checkoutTotal");

    if (!itemsContainer || !subtotalElement || !totalElement) {
        return;
    }

    let subtotal = 0;

    itemsContainer.innerHTML = "";

    if (cart.length === 0) {

        itemsContainer.innerHTML = "<p>Your cart is empty.</p>";

        subtotalElement.textContent = "₹0.00";
        totalElement.textContent = "₹0.00";

        return;
    }

    cart.forEach(item => {

        const quantity = Number(item.quantity || 1);
        const price = Number(item.price || 0);

        const itemTotal = price * quantity;

        subtotal += itemTotal;

        const div = document.createElement("div");

        div.className = "checkout-item";

        const name = document.createElement("span");
        name.textContent = `${item.name} × ${quantity}`;

        const amount = document.createElement("span");
        amount.textContent = `₹${itemTotal.toFixed(2)}`;

        div.appendChild(name);
        div.appendChild(amount);

        itemsContainer.appendChild(div);

    });

    subtotalElement.textContent = `₹${subtotal.toFixed(2)}`;
    totalElement.textContent = `₹${subtotal.toFixed(2)}`;

}


// =================================
// PLACE ORDER
// =================================

if (checkoutForm) {

    checkoutForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const token = localStorage.getItem("accessToken");

        if (!token) {

            alert("Please login before placing your order.");

            window.location.href = "/login.html";

            return;
        }

        const cart = getCart();

        if (cart.length === 0) {

            checkoutMessage.textContent = "Your cart is empty.";

            return;
        }

        // Check whether every cart item has a database product ID.
        const invalidItem = cart.find(item => !item.id);

        if (invalidItem) {

            checkoutMessage.textContent =
                "A product is missing its ID. Please remove it from your cart and add it again from the shop.";

            return;
        }

        const orderData = {

            phone: document.getElementById("phone").value.trim(),

            address: document.getElementById("address").value.trim(),

            city: document.getElementById("city").value.trim(),

            pincode: document.getElementById("pincode").value.trim(),

            items: cart.map(item => ({

                product_id: Number(item.id),

                quantity: Number(item.quantity || 1)

            }))

        };

        const placeOrderBtn = document.getElementById("placeOrderBtn");

        placeOrderBtn.disabled = true;
        placeOrderBtn.textContent = "Placing Order...";

        checkoutMessage.textContent = "";

        try {

            const response = await fetch(`${API_URL}/orders`, {

                method: "POST",

                headers: {

                    "Content-Type": "application/json",

                    "Authorization": `Bearer ${token}`

                },

                body: JSON.stringify(orderData)

            });

            const result = await response.json();

            if (!response.ok) {

                throw new Error(result.detail || "Unable to place order.");

            }

            // Save order details for confirmation page.
            localStorage.setItem(
                "lastOrder",
                JSON.stringify(result)
            );

            // Clear shopping cart.
            localStorage.removeItem(getCurrentCartKey());

            // Update cart count.
            window.dispatchEvent(new Event("cartUpdated"));

            alert("Order placed successfully!");

            window.location.href = "/order-success.html";

        } catch (error) {

            checkoutMessage.textContent = error.message;

        } finally {

            placeOrderBtn.disabled = false;
            placeOrderBtn.textContent = "Place Order";

        }

    });

}


// =================================
// INITIALIZE CHECKOUT
// =================================

displayCheckoutSummary();