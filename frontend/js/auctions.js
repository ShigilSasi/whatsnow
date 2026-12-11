const API_URL = "/api";

let selectedAuctionId = null;
let selectedAuction = null;


// =================================
// LOAD AUCTIONS
// =================================

async function loadAuctions() {

    const grid = document.getElementById("auctionGrid");

    grid.innerHTML = "<p>Loading auctions...</p>";

    try {

        const response = await fetch(`${API_URL}/auctions`);

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to load auctions");
        }

        if (!data.auctions || data.auctions.length === 0) {

            grid.innerHTML = `
                <div class="auction-empty">
                    <h3>No auctions available</h3>
                    <p>Check again later for upcoming auctions.</p>
                </div>
            `;

            return;
        }

        grid.innerHTML = data.auctions.map(auction => {

            const statusClass =
                auction.status === "Scheduled" ? "scheduled" : "";

            const image = auction.product_image || "📦";

            const imageHTML =
                image.startsWith("http") || image.startsWith("/")
                    ? `<img src="${escapeHTML(image)}" alt="Product">`
                    : escapeHTML(image);

            return `

                <div class="auction-card">

                    <div class="auction-image">
                        ${imageHTML}
                    </div>

                    <span class="auction-status ${statusClass}">
                        ${escapeHTML(auction.status)}
                    </span>

                    <h3>${escapeHTML(auction.product_name)}</h3>

                    <p>${escapeHTML(auction.category || "")}</p>

                    <p>Seller: ${escapeHTML(auction.seller_name)}</p>

                    <div class="auction-price">

                        <p>
                            Starting Price:
                            <strong>₹${Number(auction.starting_price).toLocaleString("en-IN")}</strong>
                        </p>

                        <p>
                            Current Bid:
                            <strong>₹${Number(auction.current_bid).toLocaleString("en-IN")}</strong>
                        </p>

                    </div>

                    <button onclick="openAuction(${auction.id})">
                        View Auction
                    </button>

                </div>

            `;

        }).join("");

    } catch (error) {

        grid.innerHTML = `
            <div class="auction-empty">
                <h3>Unable to load auctions</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;

    }

}


// =================================
// OPEN AUCTION DETAILS
// =================================

async function openAuction(auctionId) {

    selectedAuctionId = auctionId;

    document.getElementById("auctionModal").style.display = "flex";

    document.getElementById("auctionDetails").innerHTML =
        "Loading auction details...";

    document.getElementById("bidSection").style.display = "none";

    document.getElementById("bidMessage").innerText = "";

    try {

        const response = await fetch(
            `${API_URL}/auctions/${auctionId}`
        );

        const auction = await response.json();

        if (!response.ok) {
            throw new Error(auction.detail || "Unable to load auction");
        }

        selectedAuction = auction;

        const token = localStorage.getItem("token");

        const user = JSON.parse(
            localStorage.getItem("currentUser") || "null"
        );

        const isBuyer = user && user.role === "buyer" && token;

        const isOwnAuction =
            user && Number(user.id) === Number(auction.seller_id);

        let resultHTML = "";

        if (auction.status === "Ended") {

            resultHTML = `
                <p><strong>Auction Ended</strong></p>
                <p>Winner: ${escapeHTML(auction.winner_name || "No winner")}</p>
            `;

        }

        document.getElementById("auctionDetails").innerHTML = `

            <h2>${escapeHTML(auction.product_name)}</h2>

            <p>${escapeHTML(auction.description || "")}</p>

            <p>Category: ${escapeHTML(auction.category || "")}</p>

            <p>Seller: ${escapeHTML(auction.seller_name)}</p>

            <hr>

            <p>
                Starting Price:
                <strong>₹${Number(auction.starting_price).toLocaleString("en-IN")}</strong>
            </p>

            <p>
                Current Highest Bid:
                <strong>₹${Number(auction.current_bid).toLocaleString("en-IN")}</strong>
            </p>

            <p>Status: ${escapeHTML(auction.status)}</p>

            <p>Bids: ${Number(auction.bid_count)}</p>

            <p>Starts: ${formatDate(auction.starts_at)}</p>

            <p>Ends: ${formatDate(auction.ends_at)}</p>

            ${resultHTML}

        `;

        const bidSection = document.getElementById("bidSection");

        if (
            isBuyer &&
            !isOwnAuction &&
            auction.status === "Active"
        ) {

            bidSection.style.display = "block";

            document.getElementById("bidAmount").min =
                Number(auction.current_bid) + 100;

            document.getElementById("bidAmount").placeholder =
                `Minimum bid ₹${Number(auction.current_bid) + 100}`;

        } else {

            bidSection.style.display = "none";

        }

        if (!token && auction.status === "Active") {

            document.getElementById("auctionDetails").innerHTML += `
                <p>
                    <a href="/login.html">Login</a>
                    as a buyer to place a bid.
                </p>
            `;

        }

    } catch (error) {

        document.getElementById("auctionDetails").innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;

    }

}


// =================================
// PLACE BID
// =================================

async function submitBid() {

    const token = localStorage.getItem("token");

    const amount = Number(
        document.getElementById("bidAmount").value
    );

    const message = document.getElementById("bidMessage");

    if (!token) {

        message.innerText = "Please login first.";

        return;
    }

    if (!amount || amount <= 0) {

        message.innerText = "Enter a valid bid amount.";

        return;
    }

    try {

        const response = await fetch(
            `${API_URL}/auctions/${selectedAuctionId}/bid`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },

                body: JSON.stringify({
                    amount: amount
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Bid failed");
        }

        message.style.color = "green";

        message.innerText =
            `✓ ${data.message} Current bid: ₹${data.current_bid}`;

        document.getElementById("bidAmount").value = "";

        await openAuction(selectedAuctionId);

        await loadAuctions();

        document.getElementById("bidMessage").style.color = "green";

        document.getElementById("bidMessage").innerText =
            `✓ Your bid of ₹${data.bid_amount} was successful!`;

    } catch (error) {

        message.style.color = "red";

        message.innerText = error.message;

    }

}


// =================================
// CLOSE MODAL
// =================================

function closeAuction() {

    document.getElementById("auctionModal").style.display = "none";

    selectedAuctionId = null;
    selectedAuction = null;

}


// =================================
// HELPER FUNCTIONS
// =================================

function formatDate(dateString) {

    return new Date(dateString).toLocaleString("en-IN");

}


function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];

    });

}


// =================================
// INITIALIZE
// =================================

document.addEventListener("DOMContentLoaded", loadAuctions);