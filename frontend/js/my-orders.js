const API_URL = "/api";

const ordersList = document.getElementById("ordersList");
const ordersMessage = document.getElementById("ordersMessage");


// =================================
// LOAD BUYER ORDERS
// =================================

async function loadMyOrders() {

    const token = localStorage.getItem("accessToken");

    if (!token) {

        ordersMessage.textContent = "Please login to view your orders.";

        setTimeout(() => {
            window.location.href = "/login.html";
        }, 1500);

        return;
    }

    try {

        const response = await fetch(`${API_URL}/orders/my-orders`, {

            method: "GET",

            headers: {
                "Authorization": `Bearer ${token}`
            }

        });

        const result = await response.json();

        if (!response.ok) {

            throw new Error(result.detail || "Unable to load orders.");

        }

        displayOrders(result.orders);

    } catch (error) {

        ordersMessage.textContent = error.message;

    }

}


// =================================
// DISPLAY ORDERS
// =================================

function displayOrders(orders) {

    ordersList.innerHTML = "";

    if (!orders || orders.length === 0) {

        ordersMessage.textContent = "You haven't placed any orders yet.";

        return;
    }

    ordersMessage.textContent = "";

    orders.forEach(order => {

        const orderCard = document.createElement("div");

        orderCard.className = "order-card";

        let itemsHTML = "";

        order.items.forEach(item => {

            itemsHTML += `
                <div class="order-product">

                    <span>${escapeHTML(item.name)}</span>

                    <span>
                        ${item.quantity} × ₹${Number(item.price).toFixed(2)}
                    </span>

                </div>
            `;

        });

        orderCard.innerHTML = `

            <div class="order-header">

                <h3>Order #${order.id}</h3>

                <span class="order-status">
                    ${escapeHTML(order.status)}
                </span>

            </div>

            <p>
                Date: ${new Date(order.created_at).toLocaleString()}
            </p>

            <div class="order-products">

                ${itemsHTML}

            </div>

            <div class="order-footer">

                <strong>Total: ₹${Number(order.total_amount).toFixed(2)}</strong>

            </div>

        `;

        ordersList.appendChild(orderCard);

    });

}


// =================================
// HTML ESCAPING
// =================================

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, function(character) {

        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[character];

    });

}


// =================================
// INITIALIZE
// =================================

loadMyOrders();