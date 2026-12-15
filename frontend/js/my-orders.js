// ======================================
// WHAT'SNOW - BUYER ORDERS & TRACKING
// ======================================

const ordersList = document.getElementById("ordersList");
const ordersMessage = document.getElementById("ordersMessage");
let ordersWS = null;
let cachedOrders = [];

const DELIVERY_STEPS = [
    "Pending",
    "Confirmed",
    "Packed",
    "Shipped",
    "Out for Delivery",
    "Delivered",
];

// ======================================
// LOAD BUYER ORDERS
// ======================================

async function loadMyOrders() {
    const token = getToken();
    const user = getCurrentUser();

    if (!token) {
        ordersMessage.textContent = "Please login to view your orders.";
        setTimeout(() => {
            window.location.href = "/login.html";
        }, 1200);
        return;
    }

    if (user && user.role === "seller") {
        ordersMessage.innerHTML =
            `You are logged in as a seller. <a href="/seller-dashboard.html" style="color:#ff3b8d;">Manage Orders in Seller Studio →</a>`;
        return;
    }

    try {
        const response = await fetch(`${API_URL}/orders/my-orders`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });

        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.detail || "Unable to load orders.");
        }

        cachedOrders = result.orders || [];
        displayOrders(cachedOrders);
    } catch (error) {
        ordersMessage.textContent = error.message;
    }
}

// ======================================
// WEBSOCKET REAL-TIME ORDER TRACKING
// ======================================

function connectOrdersWebSocket() {
    const token = getToken();
    const statusPill = document.getElementById("ordersWsStatus");
    if (!token) {
        if (statusPill) statusPill.textContent = "⚪ Offline";
        return;
    }

    if (statusPill) statusPill.textContent = "🟡 Connecting...";
    ordersWS = new WebSocket(getWebSocketURL(`/ws/orders?token=${encodeURIComponent(token)}`));

    ordersWS.onopen = () => {
        if (statusPill) statusPill.textContent = "🟢 Live Tracking Active";
    };

    ordersWS.onmessage = (event) => {
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch {
            return;
        }

        if (msg.type === "order_status_updated" && msg.order) {
            const idx = cachedOrders.findIndex((o) => Number(o.id) === Number(msg.order_id));
            if (idx >= 0) {
                cachedOrders[idx] = msg.order;
            } else {
                cachedOrders.unshift(msg.order);
            }
            displayOrders(cachedOrders);
            showToast(`Order #${msg.order_id} updated: ${msg.status}`, "success");
        }
    };

    ordersWS.onclose = () => {
        if (statusPill) statusPill.textContent = "🟠 Reconnecting...";
        setTimeout(connectOrdersWebSocket, 3500);
    };
}

// ======================================
// DISPLAY ORDERS & TRACKING STEPPER
// ======================================

function getStatusBadgeClass(status) {
    const s = String(status || "Pending").toLowerCase();
    if (s === "delivered") return "status-delivered";
    if (s === "cancelled") return "status-cancelled";
    if (s === "shipped" || s === "out for delivery") return "status-shipped";
    if (s === "confirmed" || s === "packed") return "status-packed";
    return "status-pending";
}

function renderStepperHTML(status) {
    if (status === "Cancelled") {
        return `<div class="cancelled-banner">❌ This order has been cancelled.</div>`;
    }

    const activeIdx = DELIVERY_STEPS.findIndex(
        (s) => s.toLowerCase() === String(status || "Pending").toLowerCase()
    );
    const currentStep = activeIdx >= 0 ? activeIdx : 0;

    return `
        <div class="tracking-stepper">
            ${DELIVERY_STEPS.map((step, idx) => {
                const stateClass =
                    idx < currentStep
                        ? "completed"
                        : idx === currentStep
                        ? "current"
                        : "";
                return `
                    <div class="step-item ${stateClass}">
                        <div class="step-dot">${idx <= currentStep ? "✓" : idx + 1}</div>
                        <span>${escapeHTML(step)}</span>
                    </div>
                `;
            }).join("")}
        </div>
    `;
}

function copyTrackingCode(code) {
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
        showToast(`Tracking number ${code} copied!`, "success");
    });
}

function displayOrders(orders) {
    ordersList.innerHTML = "";

    if (!orders || orders.length === 0) {
        ordersMessage.textContent = "You haven't placed any orders yet.";
        return;
    }

    ordersMessage.textContent = "";

    orders.forEach((order) => {
        const orderCard = document.createElement("div");
        orderCard.className = "order-card";
        orderCard.id = `orderCard-${order.id}`;

        const itemsHTML = (order.items || []).map((item) => `
            <div class="order-product">
                <span>
                    ${escapeHTML(item.name)}
                    ${order.auction_id ? `<span class="auction-win-tag">🔨 Auction Win</span>` : ""}
                </span>
                <span>${item.quantity} × ${formatINR(item.price)}</span>
            </div>
        `).join("");

        const events = order.tracking_events || [];
        const eventsHTML = events.length
            ? events.slice().reverse().map((ev) => `
                <div class="timeline-item">
                    <div class="timeline-dot"></div>
                    <div class="timeline-content">
                        <div class="timeline-top">
                            <strong>${escapeHTML(ev.status)}</strong>
                            <span class="muted-text">${formatDateTime(ev.created_at)}</span>
                        </div>
                        <p class="muted-text">
                            ${ev.location ? `📍 ${escapeHTML(ev.location)} — ` : ""}${escapeHTML(ev.note || "")}
                        </p>
                    </div>
                </div>
            `).join("")
            : `<p class="muted-text">Order placed on ${formatDateTime(order.created_at)}</p>`;

        const trackingMetaHTML = `
            <div class="shipping-meta-grid">
                <div>
                    <span class="muted-text">Carrier</span>
                    <strong>${escapeHTML(order.carrier || "Assigning soon")}</strong>
                </div>
                <div>
                    <span class="muted-text">Tracking ID</span>
                    <strong>
                        ${
                            order.tracking_number
                                ? `${escapeHTML(order.tracking_number)} <button type="button" class="copy-btn" onclick="copyTrackingCode('${escapeHTML(order.tracking_number).replace(/'/g, "\\'")}')">Copy</button>`
                                : "Pending dispatch"
                        }
                    </strong>
                </div>
                <div>
                    <span class="muted-text">Est. Delivery</span>
                    <strong>${order.estimated_delivery ? formatDateTime(order.estimated_delivery) : "To be updated"}</strong>
                </div>
                <div>
                    <span class="muted-text">Ship To</span>
                    <strong>${escapeHTML(order.city || "")}${order.pincode ? " - " + escapeHTML(order.pincode) : ""}</strong>
                </div>
            </div>
        `;

        orderCard.innerHTML = `
            <div class="order-header">
                <div>
                    <h3>Order #${order.id}</h3>
                    <p class="muted-text">Placed: ${formatDateTime(order.created_at)}</p>
                </div>
                <span class="order-status ${getStatusBadgeClass(order.status)}">
                    ${escapeHTML(order.status)}
                </span>
            </div>

            ${renderStepperHTML(order.status)}

            ${trackingMetaHTML}

            <div class="order-products">
                ${itemsHTML}
            </div>

            <div class="tracking-timeline-box">
                <h4>Delivery Updates</h4>
                ${eventsHTML}
            </div>

            <div class="order-footer">
                <strong>Total: ${formatINR(order.total_amount)}</strong>
            </div>
        `;

        ordersList.appendChild(orderCard);
    });
}

document.addEventListener("DOMContentLoaded", () => {
    loadMyOrders();
    connectOrdersWebSocket();
});
