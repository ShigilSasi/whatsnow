const API_URL = "/api";

const productDetails = document.getElementById("productDetails");

// Get product ID from the URL
const params = new URLSearchParams(window.location.search);
const productId = params.get("id");

async function loadProductDetails() {

    if (!productId || !/^\d+$/.test(productId)) {
        productDetails.innerHTML = "<h2>Invalid product ID</h2>";
        return;
    }

    try {
        const response = await fetch(`${API_URL}/products/${productId}`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Product not found");
        }

        const product = data.product || data;

        productDetails.innerHTML = `
            <div class="product-detail-card">

                <div class="product-detail-image">
                    ${escapeHTML(product.image || "📦")}
                </div>

                <div class="product-detail-info">

                    <h1>${escapeHTML(product.name)}</h1>

                    <p class="product-detail-category">
                        ${escapeHTML(product.category)}
                    </p>

                    <h2>₹${Number(product.price).toLocaleString("en-IN")}</h2>

                    <p class="product-description">
                        ${escapeHTML(product.description || "No description available.")}
                    </p>

                    <p>Available Stock: ${product.stock}</p>

                    <button id="addToCartBtn">
                        Add to Cart
                    </button>

                    <p id="cartMessage"></p>

                </div>

            </div>
        `;

        document.getElementById("addToCartBtn").addEventListener("click", function() {
            addToCart(product);
        });

    } catch (error) {
        productDetails.innerHTML = `<h2>${escapeHTML(error.message)}</h2>`;
        console.error(error);
    }
}

function addToCart(product) {

    let cart = JSON.parse(localStorage.getItem("cart") || "[]");

    const existingProduct = cart.find(item => item.id === product.id);

    if (existingProduct) {

        if (existingProduct.quantity >= product.stock) {
            document.getElementById("cartMessage").textContent =
                "Maximum available stock reached.";
            return;
        }

        existingProduct.quantity++;

    } else {

        if (product.stock <= 0) {
            document.getElementById("cartMessage").textContent =
                "This product is out of stock.";
            return;
        }

        cart.push({
            id: product.id,
            name: product.name,
            price: product.price,
            image: product.image,
            quantity: 1,
            stock: product.stock
        });
    }

    localStorage.setItem("cart", JSON.stringify(cart));

    document.getElementById("cartMessage").textContent =
        "Product added to cart successfully!";
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, function(character) {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

loadProductDetails();