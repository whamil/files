let PRODUCTS = [];

let cart;
try {
  cart = JSON.parse(localStorage.getItem("campdalisan_cart")) || [];
  if (!Array.isArray(cart)) cart = [];
} catch {
  cart = [];
}

async function loadProductCatalog() {
  const response = await fetch('/api/products', { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('Unable to load products');
  const data = await response.json();
  PRODUCTS = (data.products || []).map(product => ({
    ...product,
    id: Number(product.id),
    price: Number(product.price),
    originalPrice: product.originalPrice == null ? null : Number(product.originalPrice),
    stock: Number(product.stock),
    active: Boolean(product.active),
    inStock: Boolean(product.inStock)
  }));

  // A signed-in user's server cart is authoritative. Guest carts remain local
  // and are merged into the account by the login endpoint.
  try {
    const cartResponse = await fetch('/api/user/cart', { headers: { Accept: 'application/json' } });
    if (cartResponse.ok) {
      const accountData = await cartResponse.json();
      if (Array.isArray(accountData.cart)) cart = accountData.cart;
    }
  } catch (_) {}

  const quantities = new Map();
  cart.forEach(item => {
    const id = Number(item.productId);
    quantities.set(id, (quantities.get(id) || 0) + (Number.parseInt(item.qty, 10) || 0));
  });
  cart = PRODUCTS.filter(product => quantities.has(product.id) && product.inStock)
    .map(product => ({
      productId: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      qty: Math.min(Math.max(1, quantities.get(product.id)), product.stock)
    }));
  localStorage.setItem('campdalisan_cart', JSON.stringify(cart));
  return PRODUCTS;
}

const catalogReady = loadProductCatalog();

let cartSyncTimer;
function syncCartToAccount() {
  clearTimeout(cartSyncTimer);
  cartSyncTimer = setTimeout(() => {
    fetch('/api/user/cart', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cart.map(item => ({ productId: item.productId, qty: item.qty })) })
    }).catch(() => {});
  }, 150);
}

function saveCart() {
  localStorage.setItem("campdalisan_cart", JSON.stringify(cart));
  syncCartToAccount();
  updateCartUI();
  if (document.getElementById('cartPageItems')) {
    renderCartPage();
  }
}

function addToCart(productId, qty = 1) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product || !product.inStock) return false;

  const existing = cart.find(item => item.productId === productId);
  if (existing) {
    existing.qty = Math.min(existing.qty + qty, product.stock);
  } else {
    cart.push({ 
      productId, 
      name: product.name,
      price: product.price,
      image: product.image,
      qty: Math.min(qty, product.stock) 
    });
  }
  saveCart();
  
  showToast(`Added "${product.name}" to your cart!`, 'added');
  return true;
}

function removeFromCart(productId) {
  cart = cart.filter(item => item.productId !== productId);
  saveCart();
  renderCartItems();
}

function updateQuantity(productId, qty) {
  const item = cart.find(i => i.productId === productId);
  const product = PRODUCTS.find(p => p.id === productId);
  if (item && product) {
    item.qty = Math.max(1, Math.min(qty, product.stock));
    saveCart();
  }
}

function getCartTotal() {
  return cart.reduce((total, item) => {
    const product = PRODUCTS.find(p => p.id === item.productId);
    return total + (product ? product.price * item.qty : 0);
  }, 0);
}

function getCartItemCount() {
  return cart.reduce((count, item) => count + item.qty, 0);
}

function updateCartUI() {
  const count = getCartItemCount();
  const headerBadge = document.getElementById("headerCartBadge");
  const fabBadge = document.getElementById("cartFabBadge");
  const cartCount = document.getElementById("cartCount");
  const fab = document.getElementById("cartFab");

  if (headerBadge) headerBadge.textContent = count;
  if (fabBadge) fabBadge.textContent = count;
  if (cartCount) cartCount.textContent = `(${count})`;
  if (fab) fab.classList.toggle("hidden", count === 0);
  if (fab) fab.setAttribute("aria-hidden", count === 0);
}

function renderProducts(products = PRODUCTS) {
  const grid = document.getElementById("productsGrid");
  if (!grid) return;

  grid.innerHTML = products.map(product => `
    <article class="product-card" role="listitem" data-product-id="${product.id}">
      <div class="product-card__image">
        <img src="${product.image}" alt="${product.name}" loading="lazy" onerror="this.src='/img/icons/campdalisanlogo.png'">
        ${product.badge ? `<span class="product-card__badge" style="background:${product.badgeColor}">${product.badge}</span>` : ""}
        ${!product.inStock ? `<span class="product-card__out-of-stock">Out of Stock</span>` : ""}
      </div>
      <div class="product-card__body">
        <div class="product-card__category">${product.category}</div>
        <h3 class="product-card__name">${product.name}</h3>
        <p class="product-card__desc">${product.description}</p>
        <div class="product-card__footer">
          <div class="product-card__price">
            ${product.originalPrice ? `<span class="product-card__price--original">₱${product.originalPrice}</span>` : ""}
            ₱${product.price.toLocaleString()}
          </div>
          <button class="product-card__add ${product.inStock ? "" : "disabled"}" 
            onclick="${product.inStock ? `addToCart(${product.id})` : ""}"
            ${!product.inStock ? "disabled" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Add
          </button>
        </div>
      </div>
    </article>
  `).join("");
}

function renderCartItems() {
  const container = document.getElementById("cartItems");
  const empty = document.getElementById("cartEmpty");
  const footer = document.getElementById("cartFooter");
  const subtotal = document.getElementById("cartSubtotal");
  const total = document.getElementById("cartTotal");

  if (!container) return;

  if (cart.length === 0) {
    container.innerHTML = "";
    if (empty) empty.style.display = "flex";
    if (footer) footer.style.display = "none";
    return;
  }

  if (empty) empty.style.display = "none";
  if (footer) footer.style.display = "block";

  container.innerHTML = cart.map(item => {
    const product = PRODUCTS.find(p => p.id === item.productId);
    if (!product) return "";
    return `
      <article class="cart-item" role="listitem">
        <img class="cart-item__img" src="${product.image}" alt="${product.name}" onerror="this.src='/img/icons/campdalisanlogo.png'">
        <div class="cart-item__details">
          <div class="cart-item__name">${product.name}</div>
          <div class="cart-item__price">₱${product.price.toLocaleString()}</div>
          <div class="cart-item__qty">
            <button class="cart-item__qty-btn" onclick="updateQuantity(${product.id}, ${item.qty - 1})" ${item.qty <= 1 ? "disabled" : ""}>−</button>
            <span>${item.qty}</span>
            <button class="cart-item__qty-btn" onclick="updateQuantity(${product.id}, ${item.qty + 1})" ${item.qty >= product.stock ? "disabled" : ""}>+</button>
          </div>
        </div>
        <div class="cart-item__actions">
          <div class="cart-item__subtotal">₱${(product.price * item.qty).toLocaleString()}</div>
          <button class="cart-item__remove" onclick="removeFromCart(${product.id})" aria-label="Remove ${product.name}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </article>
    `;
  }).join("");

  if (subtotal) subtotal.textContent = `₱${getCartTotal().toLocaleString()}`;
  if (total) total.textContent = `₱${getCartTotal().toLocaleString()}`;
}

function openCart() {
  const overlay = document.getElementById("cartOverlay");
  const sheet = document.getElementById("cartSheet");
  if (overlay && sheet) {
    overlay.style.display = "flex";
    sheet.classList.add("open");
    overlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    renderCartItems();
  }
}

function closeCart() {
  const overlay = document.getElementById("cartOverlay");
  const sheet = document.getElementById("cartSheet");
  if (overlay && sheet) {
    sheet.classList.remove("open");
    setTimeout(() => {
      overlay.style.display = "none";
      overlay.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
    }, 300);
  }
}

function showToast(message, type = 'success') {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast--${type}`;
  
  if (type === 'added') {
    toast.innerHTML = `
      <span>✓ ${message}</span>
    `;
  } else {
    toast.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
        <polyline points="22 4 12 14.01 9 11.01"/>
      </svg>
      <span>${message}</span>
    `;
  }
  
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("show");
  }, 10);

  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

function checkout() {
  if (cart.length === 0) {
    showToast("Your cart is empty!", "error");
    return;
  }
  window.location.href = '/checkout.html';
}

function loadAllProducts() {
  renderProducts(PRODUCTS);
  showToast("Showing all products");
}

function openProductModal(productId) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product) return;

  const content = document.getElementById("productModalContent");
  const overlay = document.getElementById("productOverlay");
  if (!content || !overlay) return;

  content.innerHTML = `
    <div class="product-modal__image">
      <img src="${product.image}" alt="${product.name}" onerror="this.src='/img/icons/campdalisanlogo.png'">
    </div>
    <div class="product-modal__info">
      <div class="product-modal__category">${product.category}</div>
      <h2 class="product-modal__name">${product.name}</h2>
      <div class="product-modal__price">
        ${product.originalPrice ? `<span class="product-modal__price--original">₱${product.originalPrice}</span>` : ""}
        ₱${product.price.toLocaleString()}
      </div>
      <p class="product-modal__desc">${product.description}</p>
      <div class="product-modal__stock">
        ${product.inStock ? `<span class="product-modal__stock--in">${product.stock} in stock</span>` : `<span class="product-modal__stock--out">Out of stock</span>`}
      </div>
      <div class="product-modal__qty">
        <button onclick="window.productModalQty = Math.max(1, window.productModalQty - 1)">−</button>
        <span id="productModalQtyDisplay">1</span>
        <button onclick="window.productModalQty = window.productModalQty + 1">+</button>
      </div>
      <button class="btn btn-primary btn-full ${product.inStock ? "" : "disabled"}" 
        onclick="${product.inStock ? `addToCart(${product.id}, document.getElementById('productModalQtyDisplay').textContent)` : ""}"
        ${!product.inStock ? "disabled" : ""}>
        ${product.inStock ? "Add to Cart" : "Out of Stock"}
      </button>
    </div>
  `;

  overlay.style.display = "flex";
  overlay.setAttribute("aria-hidden", "false");
  window.productModalQty = 1;
}

function closeProductModal() {
  const overlay = document.getElementById("productOverlay");
  if (overlay) {
    overlay.style.display = "none";
    overlay.setAttribute("aria-hidden", "true");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    await catalogReady;
  } catch (error) {
    const grid = document.getElementById('productsGrid');
    if (grid) grid.innerHTML = '<p class="checkout-empty">Products are temporarily unavailable.</p>';
    console.error(error);
  }
  renderProducts(PRODUCTS.slice(0, 6));
  updateCartUI();
  
  if (document.getElementById('cartPageItems')) {
    renderCartPage();
  }

  const cartOverlay = document.getElementById("cartOverlay");
  const cartClose = document.getElementById("cartClose");
  const productOverlay = document.getElementById("productOverlay");
  const productModalClose = document.getElementById("productModalClose");

  if (cartOverlay && cartClose) {
    cartClose.addEventListener("click", closeCart);
    cartOverlay.addEventListener("click", (e) => {
      if (e.target === cartOverlay) closeCart();
    });
  }

  if (productOverlay && productModalClose) {
    productModalClose.addEventListener("click", closeProductModal);
    productOverlay.addEventListener("click", (e) => {
      if (e.target === productOverlay) closeProductModal();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCart();
      closeProductModal();
    }
  });
});
