// ======================================
// WHAT'SNOW - SELLER STUDIO DASHBOARD
// ======================================

const sellerToken = getToken();
const sellerCurrentUser = getCurrentUser() || {};

if (!sellerToken || sellerCurrentUser.role !== "seller") {
    window.location.href = "/login.html";
}

const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${sellerToken}`,
};

let sellerProductsCache = [];
let sellerAuctionsCache = [];
let sellerOrdersCache = [];

// ======================================
// INITIALIZATION
// ======================================

document.addEventListener("DOMContentLoaded", initializeDashboard);

async function initializeDashboard() {
    try {
        const response = await fetch(`${API_URL}/auth/me`, {
            headers: authHeaders,
        });

        if (!response.ok) {
            throw new Error("Session expired. Please log in again.");
        }

        const data = await response.json();
        const user = data.user || data;

        document.getElementById("sellerName").textContent = user.name || "Seller";
        document.getElementById("sellerEmail").textContent = user.email || "";

        await loadProducts();
        await loadAuctions();
        await loadSellerStreams();
        await loadSellerOrders();
    } catch (error) {
        showToast(error.message, "error");
        logout();
    }
}

function closeSellerModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.style.display = "none";
}

// ======================================
// LOAD & MANAGE PRODUCTS
// ======================================

async function loadProducts() {
    try {
        const response = await fetch(`${API_URL}/seller/products`, {
            headers: authHeaders,
        });
        if (!response.ok) throw new Error("Unable to load products");

        const data = await response.json();
        const products = Array.isArray(data) ? data : data.products || [];
        sellerProductsCache = products;

        const container = document.getElementById("sellerProductList");
        container.innerHTML = "";

        if (products.length === 0) {
            container.innerHTML = "<p class='muted-text'>No products added yet.</p>";
        }

        products.forEach((product) => {
            container.innerHTML += `
                <div class="product-card">
                    <div class="product-image">
                        ${renderVisualHTML(product.image || "📦", product.name)}
                    </div>
                    <h3>${escapeHTML(product.name)}</h3>
                    <p>${formatINR(product.price)}</p>
                    <p class="muted-text">Stock: ${product.stock}</p>
                    <div class="seller-card-actions">
                        <button type="button" onclick="openEditProductModal(${product.id})">Edit</button>
                        <button type="button" class="danger-btn" onclick="deleteProduct(${product.id})">Delete</button>
                    </div>
                </div>
            `;
        });

        document.getElementById("totalProducts").textContent = products.length;
        populateProductDropdowns(products);
    } catch (error) {
        console.error(error);
    }
}

function populateProductDropdowns(products) {
    const auctionDropdown = document.getElementById("auctionProduct");
    const streamDropdown = document.getElementById("streamFeaturedProduct");

    if (auctionDropdown) {
        auctionDropdown.innerHTML = '<option value="">Select a product</option>';
        products.forEach((product) => {
            if (Number(product.stock) > 0) {
                auctionDropdown.innerHTML += `
                    <option value="${product.id}">
                        ${escapeHTML(product.name)} (Stock: ${product.stock})
                    </option>
                `;
            }
        });
    }

    if (streamDropdown) {
        streamDropdown.innerHTML = '<option value="">Featured Product (Optional)</option>';
        products.forEach((product) => {
            streamDropdown.innerHTML += `
                <option value="${product.id}">
                    ${escapeHTML(product.name)} — ${formatINR(product.price)}
                </option>
            `;
        });
    }
}

const productForm = document.getElementById("productForm");
if (productForm) {
    productForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const product = {
            name: document.getElementById("productName").value,
            description: document.getElementById("productDescription").value,
            price: parseFloat(document.getElementById("productPrice").value),
            stock: parseInt(document.getElementById("productStock").value, 10),
            category: document.getElementById("productCategory").value,
            image: document.getElementById("productImage").value || "📦",
        };

        try {
            const response = await fetch(`${API_URL}/seller/products`, {
                method: "POST",
                headers: authHeaders,
                body: JSON.stringify(product),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || "Unable to add product");

            showToast("Product added successfully!", "success");
            productForm.reset();
            await loadProducts();
        } catch (error) {
            showToast(error.message, "error");
        }
    });
}

function openEditProductModal(productId) {
    const product = sellerProductsCache.find((p) => Number(p.id) === Number(productId));
    if (!product) return;

    document.getElementById("editProdId").value = product.id;
    document.getElementById("editProdName").value = product.name;
    document.getElementById("editProdPrice").value = product.price;
    document.getElementById("editProdStock").value = product.stock;
    document.getElementById("editProdCategory").value = product.category;
    document.getElementById("editProdImage").value = product.image || "";
    document.getElementById("editProdDescription").value = product.description || "";
    document.getElementById("editProductModal").style.display = "flex";
}

const editProductForm = document.getElementById("editProductForm");
if (editProductForm) {
    editProductForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const productId = document.getElementById("editProdId").value;
        const payload = {
            name: document.getElementById("editProdName").value,
            price: parseFloat(document.getElementById("editProdPrice").value),
            stock: parseInt(document.getElementById("editProdStock").value, 10),
            category: document.getElementById("editProdCategory").value,
            image: document.getElementById("editProdImage").value || "📦",
            description: document.getElementById("editProdDescription").value,
        };

        try {
            const res = await fetch(`${API_URL}/seller/products/${productId}`, {
                method: "PUT",
                headers: authHeaders,
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Unable to update product");
            closeSellerModal("editProductModal");
            showToast("Product updated!", "success");
            await loadProducts();
        } catch (error) {
            showToast(error.message, "error");
        }
    });
}

async function deleteProduct(productId) {
    if (!confirm("Are you sure you want to delete this product?")) return;

    try {
        const response = await fetch(`${API_URL}/seller/products/${productId}`, {
            method: "DELETE",
            headers: authHeaders,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to delete product");

        showToast("Product deleted.", "info");
        await loadProducts();
    } catch (error) {
        showToast(error.message, "error");
    }
}

// ======================================
// LIVE STREAMING & STUDIO
// ======================================

const streamForm = document.getElementById("streamForm");
if (streamForm) {
    streamForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const msg = document.getElementById("streamMessage");
        const prodVal = document.getElementById("streamFeaturedProduct").value;
        const aucVal = document.getElementById("streamLinkedAuction").value;
        const goLive = document.getElementById("streamGoLiveNow").checked;

        const payload = {
            title: document.getElementById("streamTitle").value.trim(),
            description: document.getElementById("streamDescription").value.trim(),
            category: document.getElementById("streamCategory").value,
            thumbnail: document.getElementById("streamThumbnail").value.trim() || "🎥",
            featured_product_id: prodVal ? Number(prodVal) : null,
            auction_id: aucVal ? Number(aucVal) : null,
            stream_mode: document.getElementById("streamMode").value,
            go_live_now: goLive,
        };

        try {
            const response = await fetch(`${API_URL}/streams`, {
                method: "POST",
                headers: authHeaders,
                body: JSON.stringify(payload),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || "Unable to create live stream");

            showToast("Live show created!", "success");
            streamForm.reset();
            document.getElementById("streamThumbnail").value = "🎥";

            if (goLive && data.stream && data.stream.id) {
                window.location.href = `/live.html?id=${data.stream.id}`;
                return;
            }
            await loadSellerStreams();
        } catch (error) {
            if (msg) msg.textContent = error.message;
            showToast(error.message, "error");
        }
    });
}

async function loadSellerStreams() {
    const container = document.getElementById("sellerStreamList");
    if (!container) return;

    try {
        const response = await fetch(`${API_URL}/streams/my-streams`, {
            headers: authHeaders,
        });
        if (!response.ok) throw new Error("Unable to load streams");

        const data = await response.json();
        const streams = data.streams || [];
        document.getElementById("totalStreams").textContent = streams.length;

        if (streams.length === 0) {
            container.innerHTML = "<p class='muted-text'>No live shows created yet.</p>";
            return;
        }

        container.innerHTML = streams.map((stream) => `
            <div class="product-card">
                <div class="product-image">
                    ${renderVisualHTML(stream.thumbnail || "🎥", stream.title)}
                </div>
                <span class="auction-status ${stream.status === "Live" ? "active" : stream.status === "Ended" ? "ended" : "scheduled"}">
                    ${stream.status === "Live" ? "🔴 LIVE" : escapeHTML(stream.status)}
                </span>
                <h3>${escapeHTML(stream.title)}</h3>
                <p class="muted-text">👁️ ${Number(stream.active_viewers || 0)} watching • Peak: ${Number(stream.peak_viewers || 0)}</p>
                ${stream.featured_product ? `<p class="muted-text">Featured: ${escapeHTML(stream.featured_product.name)}</p>` : ""}
                <div class="seller-card-actions">
                    <button type="button" onclick="window.location.href='/live.html?id=${stream.id}'">
                        🎬 Open Studio
                    </button>
                    ${
                        stream.status !== "Live"
                            ? `<button type="button" onclick="toggleStreamStatus(${stream.id}, 'start')">Go Live</button>`
                            : `<button type="button" class="danger-btn" onclick="toggleStreamStatus(${stream.id}, 'end')">End</button>`
                    }
                </div>
            </div>
        `).join("");
    } catch (error) {
        container.innerHTML = `<p class="muted-text">${escapeHTML(error.message)}</p>`;
    }
}

async function toggleStreamStatus(streamId, action) {
    try {
        const res = await fetch(`${API_URL}/streams/${streamId}/${action}`, {
            method: "POST",
            headers: authHeaders,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Action failed");
        showToast(data.message, "success");
        await loadSellerStreams();
    } catch (error) {
        showToast(error.message, "error");
    }
}

// ======================================
// ORDERS & SHIPPING MANAGEMENT
// ======================================

async function loadSellerOrders() {
    const container = document.getElementById("sellerOrderList");
    if (!container) return;

    try {
        const response = await fetch(`${API_URL}/seller/orders`, {
            headers: authHeaders,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load seller orders");

        sellerOrdersCache = data.orders || [];
        document.getElementById("totalSellerOrders").textContent = sellerOrdersCache.length;

        if (sellerOrdersCache.length === 0) {
            container.innerHTML = "<p class='muted-text'>No customer orders for your products yet.</p>";
            return;
        }

        container.innerHTML = sellerOrdersCache.map((order) => {
            const itemsSummary = (order.items || [])
                .map((i) => `${escapeHTML(i.name)} × ${i.quantity}`)
                .join(", ");

            return `
                <div class="seller-order-row">
                    <div class="seller-order-info">
                        <div class="seller-order-top">
                            <strong>Order #${order.id}</strong>
                            <span class="order-status">${escapeHTML(order.status)}</span>
                        </div>
                        <p class="muted-text">Buyer: ${escapeHTML(order.customer_name || "")} (${escapeHTML(order.phone || "")})</p>
                        <p class="muted-text">Address: ${escapeHTML(order.address || "")}, ${escapeHTML(order.city || "")} - ${escapeHTML(order.pincode || "")}</p>
                        <p>Items: ${itemsSummary} • Total: <strong>${formatINR(order.total_amount)}</strong></p>
                        ${order.tracking_number ? `<p class="muted-text">🚚 ${escapeHTML(order.carrier || "Courier")} • Tracking: <strong>${escapeHTML(order.tracking_number)}</strong></p>` : ""}
                    </div>
                    <button type="button" onclick="openShippingModal(${order.id})">
                        🚚 Update Shipping
                    </button>
                </div>
            `;
        }).join("");
    } catch (error) {
        container.innerHTML = `<p class="muted-text">${escapeHTML(error.message)}</p>`;
    }
}

function openShippingModal(orderId) {
    const order = sellerOrdersCache.find((o) => Number(o.id) === Number(orderId));
    if (!order) return;

    document.getElementById("shipOrderId").value = order.id;
    document.getElementById("shipOrderSubtitle").textContent =
        `Order #${order.id} for ${order.customer_name} (${order.city})`;
    document.getElementById("shipStatus").value = order.status || "Pending";
    document.getElementById("shipCarrier").value = order.carrier || "";
    document.getElementById("shipTracking").value = order.tracking_number || "";
    document.getElementById("shipEstimated").value = "";
    document.getElementById("shipLocation").value = order.city || "";
    document.getElementById("shipNote").value = "";

    document.getElementById("shippingModal").style.display = "flex";
}

const shippingForm = document.getElementById("shippingForm");
if (shippingForm) {
    shippingForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const orderId = document.getElementById("shipOrderId").value;

        const payload = {
            status: document.getElementById("shipStatus").value,
            carrier: document.getElementById("shipCarrier").value.trim() || null,
            tracking_number: document.getElementById("shipTracking").value.trim() || null,
            estimated_delivery: document.getElementById("shipEstimated").value || null,
            location: document.getElementById("shipLocation").value.trim(),
            note: document.getElementById("shipNote").value.trim(),
        };

        try {
            const res = await fetch(`${API_URL}/seller/orders/${orderId}/shipping`, {
                method: "PUT",
                headers: authHeaders,
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Unable to update shipping");

            closeSellerModal("shippingModal");
            showToast(`Order #${orderId} updated to ${payload.status}!`, "success");
            await loadSellerOrders();
        } catch (error) {
            showToast(error.message, "error");
        }
    });
}

// ======================================
// AUCTIONS MANAGEMENT
// ======================================

const auctionForm = document.getElementById("auctionForm");
if (auctionForm) {
    auctionForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const productId = document.getElementById("auctionProduct").value;
        const startingPrice = parseFloat(document.getElementById("auctionStartingPrice").value);
        const startTime = document.getElementById("auctionStartTime").value;
        const endTime = document.getElementById("auctionEndTime").value;
        const message = document.getElementById("auctionMessage");

        if (!productId || !startTime || !endTime) {
            message.textContent = "Please fill in all auction details.";
            return;
        }
        if (new Date(endTime) <= new Date(startTime)) {
            message.textContent = "Auction end time must be after start time.";
            return;
        }
        if (new Date(endTime) <= new Date()) {
            message.textContent = "Auction end time must be in the future.";
            return;
        }

        const auction = {
            product_id: parseInt(productId, 10),
            starting_price: startingPrice,
            starts_at: startTime,
            ends_at: endTime,
        };

        try {
            const response = await fetch(`${API_URL}/auctions`, {
                method: "POST",
                headers: authHeaders,
                body: JSON.stringify(auction),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || "Unable to create auction");

            message.textContent = "Auction created successfully!";
            showToast("Auction created!", "success");
            auctionForm.reset();
            await loadAuctions();
        } catch (error) {
            message.textContent = error.message;
        }
    });
}

async function loadAuctions() {
    try {
        const response = await fetch(`${API_URL}/auctions/my-auctions`, {
            headers: authHeaders,
        });
        if (!response.ok) throw new Error("Unable to load auctions");

        const data = await response.json();
        const auctions = Array.isArray(data) ? data : data.auctions || [];
        sellerAuctionsCache = auctions;

        const container = document.getElementById("sellerAuctionList");
        const streamAuctionSelect = document.getElementById("streamLinkedAuction");

        if (streamAuctionSelect) {
            streamAuctionSelect.innerHTML = '<option value="">Link Live Auction (Optional)</option>';
            auctions
                .filter((a) => a.status !== "Ended")
                .forEach((a) => {
                    streamAuctionSelect.innerHTML += `
                        <option value="${a.id}">#${a.id} ${escapeHTML(a.product_name)} (${formatINR(a.current_bid)})</option>
                    `;
                });
        }

        if (!container) return;
        container.innerHTML = "";

        if (auctions.length === 0) {
            container.innerHTML = "<p class='muted-text'>You haven't created any auctions yet.</p>";
        }

        auctions.forEach((auction) => {
            container.innerHTML += `
                <div class="product-card">
                    <span class="auction-status ${auction.status === "Active" ? "active" : auction.status === "Ended" ? "ended" : "scheduled"}">
                        ${escapeHTML(auction.status)}
                    </span>
                    <h3>${escapeHTML(auction.product_name || "Auction")}</h3>
                    <p class="muted-text">Starting: ${formatINR(auction.starting_price)}</p>
                    <p>Current Bid: <strong>${formatINR(auction.current_bid)}</strong> (${Number(auction.bid_count || 0)} bids)</p>
                    ${auction.winner_name ? `<p class="winner-tag">🏆 Winner: ${escapeHTML(auction.winner_name)}</p>` : ""}
                    <p class="muted-text">Ends: ${formatDateTime(auction.ends_at)}</p>
                    <div class="seller-card-actions">
                        <button type="button" onclick="viewAuctionBids(${auction.id})">View Bids</button>
                        ${
                            auction.status !== "Ended"
                                ? `<button type="button" class="danger-btn" onclick="endSellerAuction(${auction.id})">End Now</button>`
                                : ""
                        }
                    </div>
                </div>
            `;
        });

        const totalAuctions = document.getElementById("totalAuctions");
        if (totalAuctions) totalAuctions.textContent = auctions.length;
    } catch (error) {
        console.error(error);
    }
}

async function endSellerAuction(auctionId) {
    if (!confirm("End this auction now and award to the current highest bidder?")) return;
    try {
        const res = await fetch(`${API_URL}/auctions/${auctionId}/end`, {
            method: "POST",
            headers: authHeaders,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Unable to end auction");
        showToast("Auction ended!", "info");
        await loadAuctions();
    } catch (error) {
        showToast(error.message, "error");
    }
}

async function viewAuctionBids(auctionId) {
    try {
        const response = await fetch(`${API_URL}/auctions/${auctionId}/bids`, {
            headers: authHeaders,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load bids");

        const bids = Array.isArray(data) ? data : data.bids || [];
        const listEl = document.getElementById("sellerBidsList");
        if (bids.length === 0) {
            listEl.innerHTML = "<p class='muted-text'>No bids have been placed yet.</p>";
        } else {
            listEl.innerHTML = bids.map((bid) => `
                <div class="bid-history-row">
                    <span><strong>${escapeHTML(bid.bidder_name || "Buyer")}</strong></span>
                    <span style="color:#ff8cbd;font-weight:bold;">${formatINR(bid.amount)}</span>
                    <span class="muted-text">${formatDateTime(bid.created_at)}</span>
                </div>
            `).join("");
        }
        document.getElementById("sellerBidsModal").style.display = "flex";
    } catch (error) {
        showToast(error.message, "error");
    }
}

function logout() {
    logoutUser("/login.html");
}
