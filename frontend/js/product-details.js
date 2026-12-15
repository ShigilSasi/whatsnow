const productDetails = document.getElementById("productDetails");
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
                    ${renderVisualHTML(product.image || "📦", product.name)}
                </div>

                <div class="product-detail-info">
                    <h1>${escapeHTML(product.name)}</h1>

                    <p class="product-detail-category">
                        ${escapeHTML(product.category)}
                    </p>

                    <h2>${formatINR(product.price)}</h2>

                    <p class="product-description">
                        ${escapeHTML(product.description || "No description available.")}
                    </p>

                    <p>Available Stock: ${product.stock}</p>

                    <button id="addToCartBtn" ${product.stock <= 0 ? "disabled" : ""}>
                        ${product.stock > 0 ? "Add to Cart" : "Out of Stock"}
                    </button>

                    <p id="cartMessage"></p>
                </div>
            </div>
        `;

        document.getElementById("addToCartBtn").addEventListener("click", function () {
            if (addProductToCart(product)) {
                document.getElementById("cartMessage").textContent =
                    "Product added to cart successfully!";
            }
        });
    } catch (error) {
        productDetails.innerHTML = `<h2>${escapeHTML(error.message)}</h2>`;
        console.error(error);
    }
}

document.addEventListener("DOMContentLoaded", loadProductDetails);
