// ======================================
// WHAT'SNOW - STOREFRONT JAVASCRIPT
// ======================================

let cachedProducts = [];

// ======================================
// LOAD LIVE STREAMS FROM FASTAPI
// ======================================

async function loadLiveStreams() {
    const liveGrid = document.getElementById("liveGrid");
    if (!liveGrid) return;

    liveGrid.innerHTML = "<p>Loading live shows...</p>";

    try {
        const response = await fetch(`${API_URL}/streams`);
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Unable to fetch live streams");
        }

        const streams = data.streams || [];
        if (streams.length === 0) {
            liveGrid.innerHTML = `
                <div class="auction-empty" style="grid-column: 1 / -1;">
                    <h3>No live shows running right now</h3>
                    <p>Sellers can start a live show anytime from the Seller Studio.</p>
                </div>
            `;
            return;
        }

        liveGrid.innerHTML = streams.map((stream) => {
            const isLive = stream.status === "Live";
            const badgeClass = isLive ? "live-label" : "live-label scheduled";
            const badgeText = isLive ? "🔴 LIVE NOW" : "🗓️ UPCOMING";
            const viewers = Number(stream.active_viewers || stream.viewer_count || 0);
            const featured = stream.featured_product;
            const auction = stream.auction;

            let metaLine = `${viewers} watching`;
            if (featured) {
                metaLine += ` • ${featured.name} (${formatINR(featured.price)})`;
            }
            if (auction && auction.status === "Active") {
                metaLine += ` • 🔨 Bid ${formatINR(auction.current_bid)}`;
            }

            return `
                <div class="live-card">
                    <div class="live-image">
                        ${renderVisualHTML(stream.thumbnail || (featured ? featured.image : "🎥"), stream.title)}
                    </div>
                    <span class="${badgeClass}">${badgeText}</span>
                    <h3>${escapeHTML(stream.title)}</h3>
                    <p class="live-seller-sub">Host: ${escapeHTML(stream.seller_name || "Seller")}</p>
                    <p>${escapeHTML(metaLine)}</p>
                    <button onclick="joinLive(${stream.id})">
                        ${isLive ? "Join Live Show →" : "Enter Room →"}
                    </button>
                </div>
            `;
        }).join("");
    } catch (error) {
        console.error("Live streams error:", error);
        liveGrid.innerHTML = "<p>Unable to load live shows right now.</p>";
    }
}

function joinLive(streamIdOrTitle) {
    if (typeof streamIdOrTitle === "number" || /^\d+$/.test(String(streamIdOrTitle))) {
        window.location.href = `/live.html?id=${streamIdOrTitle}`;
        return;
    }
    window.location.href = "/live.html";
}

// ======================================
// FETCH PRODUCTS FROM FASTAPI
// ======================================

async function loadProducts(category = "All", search = "") {
    const productGrid = document.getElementById("productGrid");
    if (!productGrid) return;

    productGrid.innerHTML = "<p>Loading products...</p>";

    try {
        const params = new URLSearchParams();
        if (category !== "All") {
            params.append("category", category);
        }
        if (search) {
            params.append("search", search);
        }

        const response = await fetch(`${API_URL}/products?${params.toString()}`);
        if (!response.ok) {
            throw new Error("Unable to fetch products");
        }

        const data = await response.json();
        const products = data.products || [];
        if (category === "All" && !search) {
            cachedProducts = products;
        }
        displayProducts(products);
    } catch (error) {
        console.error("Product API error:", error);
        productGrid.innerHTML =
            "<p>Unable to load products. Please check the backend server.</p>";
    }
}

function displayProducts(products) {
    const productGrid = document.getElementById("productGrid");
    if (!productGrid) return;

    productGrid.innerHTML = "";

    if (products.length === 0) {
        productGrid.innerHTML = "<p>No products found.</p>";
        return;
    }

    products.forEach((product) => {
        const card = document.createElement("div");
        card.className = "product-card";
        card.dataset.category = product.category;

        const image = document.createElement("div");
        image.className = "product-image";
        image.style.cursor = "pointer";
        image.innerHTML = renderVisualHTML(product.image || "🛍️", product.name);
        image.onclick = () => {
            window.location.href = `/product-details.html?id=${product.id}`;
        };

        const name = document.createElement("h3");
        name.style.cursor = "pointer";
        name.textContent = product.name;
        name.onclick = () => {
            window.location.href = `/product-details.html?id=${product.id}`;
        };

        const description = document.createElement("p");
        description.className = "product-desc-muted";
        description.textContent = product.description || "";

        const price = document.createElement("p");
        price.textContent = formatINR(product.price);

        const stock = document.createElement("p");
        stock.className = "product-stock-muted";
        stock.textContent = product.stock > 0 ? `In stock: ${product.stock}` : "Out of Stock";

        const button = document.createElement("button");
        button.textContent = product.stock > 0 ? "Add to Cart" : "Out of Stock";
        button.disabled = product.stock <= 0;
        button.onclick = () => addProductToCart(product);

        card.appendChild(image);
        card.appendChild(name);
        card.appendChild(description);
        card.appendChild(price);
        card.appendChild(stock);
        card.appendChild(button);

        productGrid.appendChild(card);
    });
}

// ======================================
// FEATURED VIDEO SHOP BUTTON
// ======================================

async function shopFeaturedVideoProduct(productName) {
    let list = cachedProducts;
    if (!list.length) {
        try {
            const res = await fetch(`${API_URL}/products?search=${encodeURIComponent(productName)}`);
            const data = await res.json();
            list = data.products || [];
        } catch {
            list = [];
        }
    }

    const match = list.find(
        (p) => p.name.toLowerCase() === productName.toLowerCase()
    ) || list.find(
        (p) => p.name.toLowerCase().includes(productName.toLowerCase())
    );

    if (match) {
        addProductToCart(match);
    } else {
        const searchInput = document.getElementById("searchInput");
        if (searchInput) {
            searchInput.value = productName;
            await searchProducts();
        }
    }
}

function addToCart(id, name, price, image, stock) {
    addProductToCart({ id, name, price, image, stock });
}

function showCart() {
    window.location.href = "/cart.html";
}

// ======================================
// SEARCH & CATEGORY FILTER
// ======================================

async function searchProducts() {
    const searchInput = document.getElementById("searchInput");
    if (!searchInput) return;

    const searchValue = searchInput.value.trim();
    await loadProducts("All", searchValue);

    document.querySelectorAll(".live-card, .video-card").forEach((card) => {
        const content = card.innerText.toLowerCase();
        card.style.display = content.includes(searchValue.toLowerCase()) ? "" : "none";
    });

    const productsSection = document.getElementById("products");
    if (productsSection) {
        productsSection.scrollIntoView({ behavior: "smooth" });
    }
}

async function filterCategory(category) {
    await loadProducts(category);

    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.value = "";

    document.querySelectorAll(".live-card, .video-card").forEach((card) => {
        card.style.display = "";
    });

    const productsSection = document.getElementById("products");
    if (productsSection) {
        productsSection.scrollIntoView({ behavior: "smooth" });
    }
}

// ======================================
// INITIALIZE APPLICATION
// ======================================

document.addEventListener("DOMContentLoaded", function () {
    loadLiveStreams();
    loadProducts();
});
