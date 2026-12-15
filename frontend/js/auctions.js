// ======================================
// WHAT'SNOW - REAL-TIME AUCTIONS
// ======================================

let selectedAuctionId = null;
let selectedAuction = null;
let currentFilter = "live_upcoming";
let loadedAuctions = [];
let lobbyWS = null;
let roomWS = null;
let countdownTicker = null;

// ======================================
// FILTER & LOAD AUCTIONS
// ======================================

function setAuctionFilter(filter, btnEl) {
    currentFilter = filter;
    document.querySelectorAll("#auctionTabs .tab-btn").forEach((btn) => {
        btn.classList.remove("active");
    });
    if (btnEl) btnEl.classList.add("active");
    loadAuctions();
}

async function loadAuctions() {
    const grid = document.getElementById("auctionGrid");
    grid.innerHTML = "<p>Loading auctions...</p>";

    try {
        let url = `${API_URL}/auctions?status=all`;
        let fetchOptions = {};

        if (currentFilter === "my_wins") {
            const token = getToken();
            if (!token) {
                grid.innerHTML = `
                    <div class="auction-empty">
                        <h3>Login to view your won auctions</h3>
                        <p><a href="/login.html" style="color:#ff3b8d;">Sign in</a> as a buyer to see your wins.</p>
                    </div>
                `;
                return;
            }
            url = `${API_URL}/auctions/my-wins`;
            fetchOptions = { headers: { Authorization: `Bearer ${token}` } };
        } else if (currentFilter === "live_upcoming") {
            url = `${API_URL}/auctions`;
        } else {
            url = `${API_URL}/auctions?status=${encodeURIComponent(currentFilter)}`;
        }

        const response = await fetch(url, fetchOptions);
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Unable to load auctions");
        }

        loadedAuctions = data.auctions || [];
        renderAuctionGrid();
    } catch (error) {
        grid.innerHTML = `
            <div class="auction-empty">
                <h3>Unable to load auctions</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;
    }
}

function renderAuctionGrid() {
    const grid = document.getElementById("auctionGrid");
    if (!grid) return;

    if (!loadedAuctions || loadedAuctions.length === 0) {
        const extraAction = currentFilter === "live_upcoming"
            ? `<button type="button" style="margin-top:14px;" onclick="setAuctionFilter('Ended', document.querySelector('#auctionTabs [data-filter=Ended]'))">View Ended Auctions</button>`
            : "";
        grid.innerHTML = `
            <div class="auction-empty" style="grid-column: 1 / -1;">
                <h3>No auctions found</h3>
                <p>Check another filter or come back soon for upcoming auctions.</p>
                ${extraAction}
            </div>
        `;
        return;
    }

    const user = getCurrentUser();

    grid.innerHTML = loadedAuctions.map((auction) => {
        const statusLower = String(auction.status || "").toLowerCase();
        const statusClass =
            statusLower === "scheduled"
                ? "scheduled"
                : statusLower === "ended"
                ? "ended"
                : "active";

        const isMyWin =
            user &&
            auction.status === "Ended" &&
            Number(auction.winner_id) === Number(user.id);

        return `
            <div class="auction-card" id="auctionCard-${auction.id}">
                <div class="auction-image">
                    ${renderVisualHTML(auction.product_image || "📦", auction.product_name)}
                </div>

                <div class="auction-card-badges">
                    <span class="auction-status ${statusClass}">
                        ${statusLower === "active" ? "🔴 LIVE" : escapeHTML(auction.status)}
                    </span>
                    ${
                        auction.status === "Ended"
                            ? ""
                            : `<span class="countdown-badge" data-auction-timer="${auction.id}">${computeCountdownLabel(auction)}</span>`
                    }
                </div>

                <h3>${escapeHTML(auction.product_name)}</h3>
                <p class="muted-text">${escapeHTML(auction.category || "")} • Seller: ${escapeHTML(auction.seller_name || "")}</p>

                <div class="auction-price">
                    <p>Starting: <strong>${formatINR(auction.starting_price)}</strong></p>
                    <p>Current Bid: <strong id="cardBid-${auction.id}">${formatINR(auction.current_bid)}</strong></p>
                    <p class="muted-text" id="cardBidCount-${auction.id}">
                        ${Number(auction.bid_count || 0)} bid${Number(auction.bid_count || 0) === 1 ? "" : "s"}
                    </p>
                </div>

                ${
                    isMyWin
                        ? `<p class="winner-tag">${
                              auction.claimed_order_id
                                  ? `✓ Order #${auction.claimed_order_id} Placed`
                                  : "🏆 You Won — Claim Now!"
                          }</p>`
                        : ""
                }

                <button onclick="openAuction(${auction.id})">
                    ${auction.status === "Active" ? "Bid Live →" : isMyWin && !auction.claimed_order_id ? "Claim Prize →" : "View Auction"}
                </button>
            </div>
        `;
    }).join("");

    startCardCountdowns();
}

function computeCountdownLabel(auction) {
    if (!auction) return "—";
    if (auction.status === "Ended") return "Ended";

    const targetTime = new Date(
        auction.status === "Scheduled" ? auction.starts_at : auction.ends_at
    ).getTime();
    const diff = targetTime - Date.now();
    if (Number.isNaN(diff)) return "—";
    if (diff <= 0) {
        return auction.status === "Scheduled" ? "Starting..." : "Ending...";
    }

    const days = Math.floor(diff / 86400000);
    const hrs = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    const prefix = auction.status === "Scheduled" ? "Starts " : "Ends ";

    if (days > 0) return `${prefix}${days}d ${hrs}h`;
    if (hrs > 0) return `${prefix}${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
    return `${prefix}${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function startCardCountdowns() {
    if (countdownTicker) clearInterval(countdownTicker);
    countdownTicker = setInterval(() => {
        loadedAuctions.forEach((auction) => {
            const el = document.querySelector(`[data-auction-timer="${auction.id}"]`);
            if (el) {
                el.textContent = computeCountdownLabel(auction);
            }
        });
        if (selectedAuction) {
            const modalTimer = document.getElementById("modalCountdown");
            if (modalTimer) {
                modalTimer.textContent = computeCountdownLabel(selectedAuction);
            }
        }
    }, 1000);
}

// ======================================
// LOBBY WEBSOCKET (REAL-TIME CARD UPDATES)
// ======================================

function connectLobbyWebSocket() {
    const statusPill = document.getElementById("auctionWsStatus");
    if (statusPill) statusPill.textContent = "🟡 Connecting...";

    lobbyWS = new WebSocket(getWebSocketURL("/ws/auctions"));

    lobbyWS.onopen = () => {
        if (statusPill) statusPill.textContent = "🟢 Real-Time Live";
    };

    lobbyWS.onmessage = (event) => {
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch {
            return;
        }

        if (msg.type === "bid_placed") {
            const target = loadedAuctions.find((a) => Number(a.id) === Number(msg.auction_id));
            if (target) {
                target.current_bid = msg.current_bid;
                target.bid_count = msg.bid_count;
                target.status = "Active";

                const bidEl = document.getElementById(`cardBid-${target.id}`);
                const countEl = document.getElementById(`cardBidCount-${target.id}`);
                if (bidEl) {
                    bidEl.textContent = formatINR(msg.current_bid);
                    bidEl.classList.remove("price-flash");
                    void bidEl.offsetWidth;
                    bidEl.classList.add("price-flash");
                }
                if (countEl) {
                    countEl.textContent = `${Number(msg.bid_count || 0)} bid${Number(msg.bid_count || 0) === 1 ? "" : "s"}`;
                }
            } else {
                loadAuctions();
            }
        } else if (msg.type === "auction_created" || msg.type === "auction_started" || msg.type === "auction_ended") {
            loadAuctions();
        }
    };

    lobbyWS.onclose = () => {
        if (statusPill) statusPill.textContent = "🟠 Reconnecting...";
        setTimeout(connectLobbyWebSocket, 3000);
    };
}

// ======================================
// OPEN AUCTION MODAL & ROOM WEBSOCKET
// ======================================

async function openAuction(auctionId) {
    selectedAuctionId = auctionId;
    document.getElementById("auctionModal").style.display = "flex";
    document.getElementById("auctionDetails").innerHTML = "Loading auction details...";
    document.getElementById("bidSection").style.display = "none";
    document.getElementById("winnerCheckoutSection").style.display = "none";
    document.getElementById("bidHistorySection").style.display = "none";
    document.getElementById("bidMessage").innerText = "";

    await refreshModalDetails(auctionId);
    connectAuctionRoomWebSocket(auctionId);
}

async function refreshModalDetails(auctionId) {
    try {
        const response = await fetch(`${API_URL}/auctions/${auctionId}`);
        const auction = await response.json();
        if (!response.ok) {
            throw new Error(auction.detail || "Unable to load auction");
        }

        selectedAuction = auction;
        renderModalAuctionContent(auction);
    } catch (error) {
        document.getElementById("auctionDetails").innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;
    }
}

function renderModalAuctionContent(auction) {
    const token = getToken();
    const user = getCurrentUser();
    const isBuyer = Boolean(user && user.role === "buyer" && token);
    const isOwnAuction = Boolean(user && Number(user.id) === Number(auction.seller_id));
    const isWinner = Boolean(
        isBuyer && auction.status === "Ended" && Number(auction.winner_id) === Number(user.id)
    );

    let resultHTML = "";
    if (auction.status === "Ended") {
        resultHTML = `
            <p><strong>Auction Ended</strong></p>
            <p>Winner: <strong>${escapeHTML(auction.winner_name || "No winner")}</strong></p>
        `;
        if (isWinner && auction.claimed_order_id) {
            resultHTML += `
                <p style="color:#4ade80;">
                    ✓ Order #${auction.claimed_order_id} placed!
                    <a href="/my-orders.html" style="color:#ff8cbd;">Track Delivery →</a>
                </p>
            `;
        }
    }

    document.getElementById("auctionDetails").innerHTML = `
        <div class="modal-product-header">
            <div class="modal-product-thumb">
                ${renderVisualHTML(auction.product_image || "📦", auction.product_name)}
            </div>
            <div>
                <h2>${escapeHTML(auction.product_name)}</h2>
                <p>${escapeHTML(auction.category || "")} • Seller: ${escapeHTML(auction.seller_name)}</p>
                <span class="countdown-pill" id="modalCountdown">${computeCountdownLabel(auction)}</span>
            </div>
        </div>

        <p>${escapeHTML(auction.description || "")}</p>
        <hr style="border-color:#333;margin:12px 0;">

        <p>Starting Price: <strong>${formatINR(auction.starting_price)}</strong></p>
        <p>
            Current Highest Bid:
            <strong id="modalCurrentBid" style="font-size:22px;">${formatINR(auction.current_bid)}</strong>
        </p>
        <p>Status: <strong>${escapeHTML(auction.status)}</strong> • Bids: <strong id="modalBidCount">${Number(auction.bid_count || 0)}</strong></p>
        <p>Starts: ${formatDateTime(auction.starts_at)} • Ends: ${formatDateTime(auction.ends_at)}</p>
        ${resultHTML}
    `;

    const bidSection = document.getElementById("bidSection");
    if (isBuyer && !isOwnAuction && auction.status === "Active") {
        bidSection.style.display = "block";
        const minBid = Number(auction.current_bid) + 100;
        document.getElementById("bidAmount").min = minBid;
        document.getElementById("bidAmount").placeholder = `Minimum bid ${formatINR(minBid)}`;
    } else {
        bidSection.style.display = "none";
    }

    if (!token && auction.status === "Active") {
        document.getElementById("auctionDetails").innerHTML += `
            <p><a href="/login.html" style="color:#ff8cbd;">Login</a> as a buyer to place live bids.</p>
        `;
    }

    const winnerSection = document.getElementById("winnerCheckoutSection");
    if (isWinner && !auction.claimed_order_id) {
        winnerSection.style.display = "block";
    } else {
        winnerSection.style.display = "none";
    }

    renderModalBidHistory(auction.recent_bids || []);
}

function renderModalBidHistory(bids) {
    const section = document.getElementById("bidHistorySection");
    const list = document.getElementById("modalBidHistory");
    if (!section || !list) return;

    section.style.display = "block";
    if (!bids.length) {
        list.innerHTML = `<p class="muted-text">No bids placed yet. Be the first!</p>`;
        return;
    }

    list.innerHTML = bids.map((b) => `
        <div class="bid-history-row">
            <span><strong>${escapeHTML(b.bidder_name || "Bidder")}</strong></span>
            <span style="color:#ff8cbd;font-weight:bold;">${formatINR(b.amount)}</span>
            <span class="muted-text">${formatDateTime(b.created_at)}</span>
        </div>
    `).join("");
}

function connectAuctionRoomWebSocket(auctionId) {
    if (roomWS) {
        roomWS.close();
        roomWS = null;
    }

    roomWS = new WebSocket(getWebSocketURL(`/ws/auctions/${auctionId}`));
    roomWS.onmessage = (event) => {
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch {
            return;
        }

        if (msg.type === "bid_placed" && Number(msg.auction_id) === Number(selectedAuctionId)) {
            if (selectedAuction) {
                selectedAuction.current_bid = msg.current_bid;
                selectedAuction.bid_count = msg.bid_count;
                selectedAuction.status = "Active";
                selectedAuction.recent_bids = [
                    {
                        id: msg.bid_id,
                        amount: msg.bid_amount,
                        bidder_name: msg.bidder_name,
                        created_at: msg.created_at,
                    },
                    ...(selectedAuction.recent_bids || []),
                ].slice(0, 20);
                renderModalAuctionContent(selectedAuction);
                const bidEl = document.getElementById("modalCurrentBid");
                if (bidEl) {
                    bidEl.classList.remove("price-flash");
                    void bidEl.offsetWidth;
                    bidEl.classList.add("price-flash");
                }
            }
        } else if (msg.type === "auction_ended" && Number(msg.auction_id) === Number(selectedAuctionId)) {
            refreshModalDetails(selectedAuctionId);
            loadAuctions();
        }
    };
}

// ======================================
// PLACE BID
// ======================================

async function submitQuickBid(increment) {
    if (!selectedAuction) return;
    const amount = Number(selectedAuction.current_bid) + increment;
    await postBid(amount);
}

async function submitBid() {
    const amount = Number(document.getElementById("bidAmount").value);
    await postBid(amount);
}

async function postBid(amount) {
    const token = getToken();
    const message = document.getElementById("bidMessage");

    if (!token) {
        message.style.color = "#ff6b8b";
        message.innerText = "Please login first.";
        return;
    }

    if (!amount || amount <= 0) {
        message.style.color = "#ff6b8b";
        message.innerText = "Enter a valid bid amount.";
        return;
    }

    try {
        const response = await fetch(`${API_URL}/auctions/${selectedAuctionId}/bid`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ amount }),
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Bid failed");
        }

        document.getElementById("bidAmount").value = "";
        message.style.color = "#4ade80";
        message.innerText = `✓ Bid placed! Current bid: ${formatINR(data.current_bid)}`;
        showToast(`Bid placed: ${formatINR(data.current_bid)}`, "success");
    } catch (error) {
        message.style.color = "#ff6b8b";
        message.innerText = error.message;
    }
}

// ======================================
// WINNER CHECKOUT
// ======================================

const winnerCheckoutForm = document.getElementById("winnerCheckoutForm");
if (winnerCheckoutForm) {
    winnerCheckoutForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const token = getToken();
        const msg = document.getElementById("winCheckoutMessage");

        const payload = {
            phone: document.getElementById("winPhone").value.trim(),
            address: document.getElementById("winAddress").value.trim(),
            city: document.getElementById("winCity").value.trim(),
            pincode: document.getElementById("winPincode").value.trim(),
        };

        try {
            const response = await fetch(`${API_URL}/auctions/${selectedAuctionId}/checkout`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(payload),
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.detail || "Checkout failed");
            }
            localStorage.setItem("lastOrder", JSON.stringify(data));
            showToast(`Order #${data.order_id} placed!`, "success");
            window.location.href = "/order-success.html";
        } catch (error) {
            msg.style.color = "#ff6b8b";
            msg.textContent = error.message;
        }
    });
}

// ======================================
// CLOSE MODAL
// ======================================

function closeAuction() {
    document.getElementById("auctionModal").style.display = "none";
    selectedAuctionId = null;
    selectedAuction = null;
    if (roomWS) {
        roomWS.close();
        roomWS = null;
    }
}

document.addEventListener("DOMContentLoaded", () => {
    loadAuctions();
    connectLobbyWebSocket();
});
