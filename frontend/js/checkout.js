const checkoutForm = document.getElementById("checkoutForm");
const checkoutMessage = document.getElementById("checkoutMessage");

function displayCheckoutSummary() {
    const cart = getCart();
    const itemsContainer = document.getElementById("checkoutItems");
    const subtotalElement = document.getElementById("checkoutSubtotal");
    const totalElement = document.getElementById("checkoutTotal");

    if (!itemsContainer || !subtotalElement || !totalElement) return;

    let subtotal = 0;
    itemsContainer.innerHTML = "";

    if (cart.length === 0) {
        itemsContainer.innerHTML = "<p>Your cart is empty.</p>";
        subtotalElement.textContent = "₹0.00";
        totalElement.textContent = "₹0.00";
        return;
    }

    cart.forEach((item) => {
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

if (checkoutForm) {
    checkoutForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const token = getToken();

        if (!token) {
            showToast("Please login before placing your order.", "warning");
            window.location.href = "/login.html";
            return;
        }

        const cart = getCart();
        if (cart.length === 0) {
            checkoutMessage.textContent = "Your cart is empty.";
            return;
        }

        const invalidItem = cart.find((item) => !item.id);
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
            items: cart.map((item) => ({
                product_id: Number(item.id),
                quantity: Number(item.quantity || 1),
            })),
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
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(orderData),
            });

            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.detail || "Unable to place order.");
            }

            localStorage.setItem("lastOrder", JSON.stringify(result));
            localStorage.removeItem(getCurrentCartKey());
            window.dispatchEvent(new Event("cartUpdated"));

            showToast("Order placed successfully!", "success");
            window.location.href = "/order-success.html";
        } catch (error) {
            checkoutMessage.textContent = error.message;
        } finally {
            placeOrderBtn.disabled = false;
            placeOrderBtn.textContent = "Place Order";
        }
    });
}

document.addEventListener("DOMContentLoaded", () => {
    const user = getCurrentUser();
    const fullNameEl = document.getElementById("fullName");
    if (user && user.name && fullNameEl && !fullNameEl.value) {
        fullNameEl.value = user.name;
    }
    displayCheckoutSummary();
});
