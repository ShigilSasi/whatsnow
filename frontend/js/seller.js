// ======================================
// WHAT'SNOW - SELLER DASHBOARD
// ======================================

const API_URL = "/api";

const token = localStorage.getItem("token");
const currentUser = JSON.parse(localStorage.getItem("currentUser") || "{}");


// ======================================
// AUTHENTICATION
// ======================================

if (!token || currentUser.role !== "seller") {
    window.location.href = "/login.html";
}

const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${token}`
};


// ======================================
// DASHBOARD INITIALIZATION
// ======================================

document.addEventListener("DOMContentLoaded", initializeDashboard);

async function initializeDashboard() {
    try {
        const response = await fetch(`${API_URL}/auth/me`, {
            headers
        });

        if (!response.ok) {
            throw new Error("Session expired. Please log in again.");
        }

        const user = await response.json();

        document.getElementById("sellerName").textContent = user.name;
        document.getElementById("sellerEmail").textContent = user.email;

        await loadProducts();
        await loadAuctions();

    } catch (error) {
        alert(error.message);
        logout();
    }
}


// ======================================
// LOAD SELLER PRODUCTS
// ======================================

async function loadProducts() {
    try {
        const response = await fetch(`${API_URL}/seller/products`, {
            headers
        });

        if (!response.ok) {
            throw new Error("Unable to load products");
        }

        const data = await response.json();
        const products = Array.isArray(data) ? data : data.products || [];

        const container = document.getElementById("sellerProductList");
        container.innerHTML = "";

        products.forEach(product => {
            container.innerHTML += `
                <div class="product-card">
                    <img src="${escapeHTML(product.image || "")}" alt="${escapeHTML(product.name)}">

                    <h3>${escapeHTML(product.name)}</h3>
                    <p>₹${Number(product.price).toLocaleString("en-IN")}</p>
                    <p>Stock: ${product.stock}</p>

                    <button onclick="editProduct(${product.id})">Edit</button>
                    <button onclick="deleteProduct(${product.id})">Delete</button>
                </div>
            `;
        });

        document.getElementById("totalProducts").textContent = products.length;

        // Populate auction product dropdown
        populateAuctionProducts(products);

    } catch (error) {
        console.error(error);
    }
}


// ======================================
// POPULATE AUCTION PRODUCT DROPDOWN
// ======================================

function populateAuctionProducts(products) {
    const dropdown = document.getElementById("auctionProduct");

    if (!dropdown) return;

    dropdown.innerHTML = '<option value="">Select a product</option>';

    products.forEach(product => {
        if (Number(product.stock) > 0) {
            dropdown.innerHTML += `
                <option value="${product.id}">
                    ${escapeHTML(product.name)} (Stock: ${product.stock})
                </option>
            `;
        }
    });
}


// ======================================
// ADD PRODUCT
// ======================================

const productForm = document.getElementById("productForm");

if (productForm) {
    productForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const product = {
            name: document.getElementById("productName").value,
            description: document.getElementById("productDescription").value,
            price: parseFloat(document.getElementById("productPrice").value),
            stock: parseInt(document.getElementById("productStock").value),
            category: document.getElementById("productCategory").value,
            image: document.getElementById("productImage").value
        };

        try {
            const response = await fetch(`${API_URL}/seller/products`, {
                method: "POST",
                headers,
                body: JSON.stringify(product)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "Unable to add product");
            }

            alert("Product added successfully!");
            productForm.reset();

            await loadProducts();

        } catch (error) {
            alert(error.message);
        }
    });
}


// ======================================
// EDIT PRODUCT
// ======================================

async function editProduct(productId) {
    try {
        const response = await fetch(`${API_URL}/products/${productId}`);

        if (!response.ok) {
            throw new Error("Product not found");
        }

        const product = await response.json();

        const name = prompt("Product name:", product.name);
        if (name === null) return;

        const price = prompt("Product price:", product.price);
        if (price === null) return;

        const stock = prompt("Product stock:", product.stock);
        if (stock === null) return;

        const updatedProduct = {
            name,
            description: product.description,
            price: parseFloat(price),
            stock: parseInt(stock),
            category: product.category,
            image: product.image
        };

        const updateResponse = await fetch(
            `${API_URL}/seller/products/${productId}`,
            {
                method: "PUT",
                headers,
                body: JSON.stringify(updatedProduct)
            }
        );

        const data = await updateResponse.json();

        if (!updateResponse.ok) {
            throw new Error(data.detail || "Unable to update product");
        }

        alert("Product updated successfully!");
        await loadProducts();

    } catch (error) {
        alert(error.message);
    }
}


// ======================================
// DELETE PRODUCT
// ======================================

async function deleteProduct(productId) {
    if (!confirm("Are you sure you want to delete this product?")) {
        return;
    }

    try {
        const response = await fetch(
            `${API_URL}/seller/products/${productId}`,
            {
                method: "DELETE",
                headers
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to delete product");
        }

        alert("Product deleted successfully!");
        await loadProducts();

    } catch (error) {
        alert(error.message);
    }
}


// ======================================
// CREATE AUCTION
// ======================================

const auctionForm = document.getElementById("auctionForm");

if (auctionForm) {
    auctionForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const productId = document.getElementById("auctionProduct").value;
        const startingPrice = parseFloat(
            document.getElementById("auctionStartingPrice").value
        );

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
            product_id: parseInt(productId),
            starting_price: startingPrice,
            starts_at: startTime,
            ends_at: endTime
        };

        try {
            const response = await fetch(`${API_URL}/auctions`, {
                method: "POST",
                headers,
                body: JSON.stringify(auction)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "Unable to create auction");
            }

            message.textContent = "Auction created successfully!";
            auctionForm.reset();

            await loadAuctions();

        } catch (error) {
            message.textContent = error.message;
        }
    });
}


// ======================================
// LOAD SELLER AUCTIONS
// ======================================

async function loadAuctions() {
    try {
        const response = await fetch(`${API_URL}/auctions/my-auctions`, {
            headers
        });

        if (!response.ok) {
            throw new Error("Unable to load auctions");
        }

        const data = await response.json();
        const auctions = Array.isArray(data) ? data : data.auctions || [];

        const container = document.getElementById("sellerAuctionList");

        if (!container) return;

        container.innerHTML = "";

        if (auctions.length === 0) {
            container.innerHTML = "<p>You haven't created any auctions yet.</p>";
        }

        auctions.forEach(auction => {
            const product = auction.product || {};

            container.innerHTML += `
                <div class="product-card">
                    <h3>${escapeHTML(product.name || auction.product_name || "Auction")}</h3>

                    <p>Starting price: ₹${Number(auction.starting_price).toLocaleString("en-IN")}</p>

                    <p>Current bid: ₹${Number(auction.current_bid).toLocaleString("en-IN")}</p>

                    <p>Status: ${escapeHTML(auction.status)}</p>

                    <p>Starts: ${formatDate(auction.starts_at)}</p>
                    <p>Ends: ${formatDate(auction.ends_at)}</p>

                    <button onclick="viewAuctionBids(${auction.id})">
                        View Bids
                    </button>
                </div>
            `;
        });

        const totalAuctions = document.getElementById("totalAuctions");

        if (totalAuctions) {
            totalAuctions.textContent = auctions.length;
        }

    } catch (error) {
        console.error(error);
    }
}


// ======================================
// VIEW AUCTION BID HISTORY
// ======================================

async function viewAuctionBids(auctionId) {
    try {
        const response = await fetch(
            `${API_URL}/auctions/${auctionId}/bids`,
            { headers }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to load bids");
        }

        const bids = Array.isArray(data) ? data : data.bids || [];

        if (bids.length === 0) {
            alert("No bids have been placed yet.");
            return;
        }

        const bidDetails = bids.map(bid =>
            `${bid.bidder_name || bid.bidder || "Buyer"} - ₹${Number(bid.amount).toLocaleString("en-IN")} - ${formatDate(bid.created_at)}`
        ).join("\n");

        alert("Auction Bid History\n\n" + bidDetails);

    } catch (error) {
        alert(error.message);
    }
}


// ======================================
// HELPER FUNCTIONS
// ======================================

function formatDate(value) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleString("en-IN");
}


function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// ======================================
// LOGOUT
// ======================================

function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("currentUser");
    window.location.href = "/login.html";
}
