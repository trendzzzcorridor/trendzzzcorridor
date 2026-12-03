import { requireCustomer } from './auth-gate.js';
import { getProducts, formatPrice, escapeHTML, productCard, setupImages, renderError, addToCart, getCartQuantity, showToast, categoryConfig, imageURL, variantFor, skuQuantity, availabilityFor, displayProducts, pricingFor } from './common.js';

import { PHOTO_CYCLE_MS, fadePhotoLayers } from './photo-transition.js';

// ==================== PRODUCT DETAILS SETUP START ====================
const detailContainer = document.querySelector('#product-detail');
const relatedContainer = document.querySelector('#related-products');
const sizeGuide = document.querySelector('#size-guide');
let currentProduct = null;

function availableQuantity(product) {
  const color=detailContainer.querySelector('input[name="color"]:checked')?.value;
  const size=detailContainer.querySelector('input[name="size"]:checked')?.value;
  const variant=variantFor(product,color);
  return variant&&size?Math.max(0,Math.min(99,skuQuantity(product,variant.id,size)-getCartQuantity(product.id,variant.id,size))):0;
}

function showUnavailable() {
  detailContainer.innerHTML = `<div class="pd-unavailable"><p class="pd-eyebrow">A LITTLE DETOUR</p><h1>Product not found.</h1><p>This piece may have moved, or the link may be incomplete. Discover something else in the collection.</p><a class="pd-primary" href="product.html">Explore the collection</a></div>`;
}

function priceMarkup(product,choice){
  const p=pricingFor(product,choice);
  if(!p)return '<span>Price unavailable</span>';
  return `<span>${formatPrice(p.price)}</span>${p.originalPrice?`<del>${formatPrice(p.originalPrice)}</del>`:''}${p.discountPercent>0?`<span class="pd-discount">${p.discountPercent}% OFF</span>`:''}`;
}
function renderProduct(product) {
  const category = categoryConfig[product.category];
  const subcategory = category?.subcategories.find(item => item.id === product.subcategory);
  const galleryForColor = color => {
    const variant = (product.colorVariants || []).find(item => item.name === color);
    const source = variant?.images?.length ? variant.images : variant?.image ? [variant.image] : [product.image, ...(product.images || [])];
    return [...new Set(source.map(imageURL).filter(Boolean))];
  };
  const requested=new URLSearchParams(location.search).get('colour');
  const firstColor=variantFor(product,requested)?.name||product.colors?.[0]||'';
  let images = galleryForColor(firstColor);
  let currentImageIndex = 0;
  let slideTimer = null;
  let photoRequest=0, detailFade=null;
  const cancelDetailFade=()=>{
    photoRequest++;
    if(detailFade){detailFade.animations.forEach(a=>a.cancel());detailFade.incoming.remove();detailFade=null;}
  };
  const stopSlideshow = () => { if (slideTimer !== null) { clearInterval(slideTimer); slideTimer = null; } };
  const startSlideshow = () => {
    stopSlideshow();
    if (images.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden) {
      slideTimer = setInterval(() => selectImage((currentImageIndex + 1) % images.length), PHOTO_CYCLE_MS);
    }
  };
  const selectImage = (index,{immediate=false}={}) => {
    if (!images.length) return;
    cancelDetailFade();
    const token=photoRequest;
    currentImageIndex = (index + images.length) % images.length;
    const mainImage = detailContainer.querySelector('#product-main-image');
    const path=images[currentImageIndex];
    const alt=`${product.name} — ${detailContainer.querySelector('input[name="color"]:checked')?.value || firstColor}, view ${currentImageIndex + 1}`;
    const applyImmediately=()=>{
      if(token!==photoRequest||!mainImage.isConnected)return;
      delete mainImage.dataset.fallback;
      mainImage.classList.remove('image-fallback');
      mainImage.src=path;mainImage.alt=alt;
      setupImages(detailContainer);
    };
    if(immediate||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches||typeof mainImage.animate!=='function'||mainImage.getAttribute('src')===path||!mainImage.complete||!mainImage.naturalWidth){
      applyImmediately();
    }else{
      // Decode before fading; invalidate outstanding requests on colour change.
      const incoming=new Image();incoming.alt=alt;incoming.width=1200;incoming.height=1600;incoming.decoding='async';
      const ready=async()=>{
        incoming.onload=null;incoming.onerror=null;
        try{if(incoming.decode)await incoming.decode();}catch{if(!incoming.naturalWidth){applyImmediately();return;}}
        if(token!==photoRequest||!mainImage.isConnected)return;
        if(document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches){applyImmediately();return;}
        incoming.className='pd-fade-incoming';incoming.setAttribute('aria-hidden','true');
        mainImage.parentElement.append(incoming);
        const animations=fadePhotoLayers(mainImage,incoming);
        detailFade={incoming,animations};
        Promise.all(animations.map(a=>a.finished)).then(()=>{
          if(token!==photoRequest||!mainImage.isConnected||detailFade?.incoming!==incoming)return;
          incoming.id='product-main-image';incoming.classList.remove('pd-fade-incoming');incoming.removeAttribute('aria-hidden');
          mainImage.replaceWith(incoming);
          detailFade=null;animations.forEach(a=>a.cancel());setupImages(detailContainer);
        }).catch(()=>{if(detailFade?.incoming===incoming)cancelDetailFade();});
      };
      incoming.onload=ready;incoming.onerror=()=>{incoming.onload=null;incoming.onerror=null;applyImmediately();};
      incoming.src=path;
    }
    detailContainer.querySelector('#image-counter').textContent = `${String(currentImageIndex + 1).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}`;
    detailContainer.querySelectorAll('[data-image-index]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.imageIndex) === currentImageIndex)));
  };
  const renderGallery = color => {
    images = galleryForColor(color);
    currentImageIndex = 0;
    const thumbs = detailContainer.querySelector('#pd-thumbnails');
    thumbs.innerHTML = images.map((image, index) => `<button type="button" class="pd-thumbnail" data-image-index="${index}" aria-label="View photograph ${index + 1}" aria-pressed="${index === 0}"><img src="${escapeHTML(image)}" alt="${escapeHTML(product.name)} — ${escapeHTML(color)}, view ${index + 1}" width="1200" height="1600" loading="lazy"></button>`).join('');
    thumbs.hidden = images.length <= 1;
    detailContainer.querySelectorAll('.pd-gallery-arrow').forEach(button => { button.hidden = images.length <= 1; });
    thumbs.querySelectorAll('[data-image-index]').forEach(button => button.addEventListener('click', () => { selectImage(Number(button.dataset.imageIndex)); startSlideshow(); }));
    // Switch colours immediately; never crossfade from another colour.
    selectImage(0,{immediate:true});
    startSlideshow();
  };
  document.title = `${product.name} — Trendzzz Corridor`;
  document.querySelector('meta[name="description"]').content = product.description || `Discover ${product.name} at Trendzzz Corridor.`;

  detailContainer.innerHTML = `
    <nav class="pd-breadcrumb" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><a href="${escapeHTML(category?.page || 'product.html')}">${escapeHTML(category?.label || 'Collection')}</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHTML(product.name)}</span></nav>
    <div class="pd-layout">
      <section class="pd-gallery" aria-label="Product photographs">
        <div class="pd-main-image"><img id="product-main-image" src="${escapeHTML(images[0] || '')}" alt="${escapeHTML(product.name)}" width="1200" height="1600" fetchpriority="high"><button type="button" class="pd-gallery-arrow pd-gallery-prev" aria-label="Previous photograph" ${images.length <= 1 ? "hidden" : ""}>‹</button><button type="button" class="pd-gallery-arrow pd-gallery-next" aria-label="Next photograph" ${images.length <= 1 ? "hidden" : ""}>›</button><span class="pd-image-counter" id="image-counter">01 / ${String(Math.max(1, images.length)).padStart(2, '0')}</span></div>
        <div id="pd-thumbnails" class="pd-thumbnails" aria-label="Choose a product photograph" ${images.length <= 1 ? "hidden" : ""}></div>
      </section>
      <section class="pd-info" aria-labelledby="product-name">
        <p class="pd-eyebrow">${escapeHTML(category?.label || product.category)} / ${escapeHTML(subcategory?.label || product.subcategory)}</p>
        <h1 id="product-name">${escapeHTML(product.name)}</h1>
        <div class="pd-price-row" aria-live="polite">${priceMarkup(product,firstColor)}</div>
        <p class="pd-tax-note">Sample catalogue price · INR</p>
        <p class="pd-short-description">${escapeHTML(product.description)}</p>
        <p class="pd-stock ${product.stock ? '' : 'is-out'}">${product.availability === 'COMING_SOON' ? 'Coming soon' : product.availability === 'UNAVAILABLE' ? 'Availability temporarily unavailable' : product.availability === 'SOLD_OUT' ? 'Sold out' : product.stock ? `In stock · ${product.stock} available across all options` : 'Currently out of stock'}</p>
        <form id="purchase-form">
          <div class="pd-size-heading"><span>SELECT SIZE</span><button type="button" id="open-size-guide" class="pd-text-button">Size guide</button></div>
          <fieldset class="pd-option-group"><legend class="sr-only">Choose a size</legend><div class="pd-option-list">${product.sizes.map(size => `<label class="pd-option"><input type="radio" name="size" value="${escapeHTML(size)}" required><span>${escapeHTML(size)}<small class="pd-size-stock"></small></span></label>`).join('')}</div></fieldset>
          ${product.colors?.length ? `<fieldset class="pd-option-group"><legend>COLOUR</legend><div class="pd-option-list">${product.colors.map((color, index) => `<label class="pd-option pd-color-option"><input type="radio" name="color" value="${escapeHTML(color)}" ${color === firstColor ? 'checked' : ''}><span>${escapeHTML(color)}</span></label>`).join('')}</div></fieldset>` : ''}
          <div class="pd-purchase-row"><div class="pd-quantity"><button type="button" id="quantity-decrease" aria-label="Decrease quantity">−</button><label class="sr-only" for="quantity">Quantity</label><input id="quantity" name="quantity" type="number" min="1" max="${Math.max(1, availableQuantity(product))}" value="1" step="1" inputmode="numeric" required><button type="button" id="quantity-increase" aria-label="Increase quantity">+</button></div><button type="submit" class="pd-primary" id="add-to-cart" name="action" value="add">Add to bag </button></div>
          <button type="submit" class="pd-secondary" id="buy-now" name="action" value="buy">Buy now</button>
          <p id="purchase-feedback" class="pd-feedback" role="status"></p>
        </form>
        <p class="pd-purchase-note">Buy now takes you to a checkout preview. This sample store does not accept payments or place real orders.</p>
        <div class="pd-information">
          <details open><summary>The details</summary><p>${escapeHTML(product.description)}</p><p>Fit: ${escapeHTML(subcategory?.label || product.subcategory)}. ${product.material ? `Fabric: ${escapeHTML(product.material)}.` : 'Fabric composition: add your final product information in products.json.'}</p></details>
          <details><summary>Care & composition</summary><p>${escapeHTML(product.care || 'Add the manufacturer’s final care instructions in products.json before selling this product.')}</p></details>
          <details><summary>Delivery & returns</summary><p>This is a sample storefront. Shipping charges, delivery estimates and return terms will appear here once the brand’s final policies are available.</p></details>
        </div>
      </section>
    </div>`;

  setupImages(detailContainer);
  detailContainer.querySelector('.pd-gallery-prev').addEventListener('click', () => { selectImage(currentImageIndex - 1); startSlideshow(); });
  detailContainer.querySelector('.pd-gallery-next').addEventListener('click', () => { selectImage(currentImageIndex + 1); startSlideshow(); });
  detailContainer.querySelectorAll('input[name="color"]').forEach(input => input.addEventListener('change', () => { if(input.checked){renderGallery(input.value);const url=new URL(location.href);url.searchParams.set('colour',variantFor(product,input.value).id);history.replaceState(null,'',url);detailContainer.querySelector('#quantity').value='1';refreshPurchaseLimits();} }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) {stopSlideshow();selectImage(currentImageIndex,{immediate:true});} else if (detailContainer.querySelector('#product-main-image')) startSlideshow(); });
  window.addEventListener('pagehide',()=>{stopSlideshow();cancelDetailFade();});
  window.addEventListener('pageshow',()=>{if(detailContainer.querySelector('#product-main-image')){selectImage(currentImageIndex,{immediate:true});startSlideshow();}});
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>{selectImage(currentImageIndex,{immediate:true});startSlideshow();});
  renderGallery(firstColor);
  bindPurchaseForm(product);
}
// ==================== PRODUCT DETAILS SETUP END ====================

// ==================== PURCHASE INTERACTIONS START ====================
function refreshPurchaseLimits() {
  if (!currentProduct) return;
  const quantityInput = detailContainer.querySelector('#quantity');
  if (!quantityInput) return;
  const color=detailContainer.querySelector('input[name="color"]:checked')?.value;
  const variant=variantFor(currentProduct,color);
  detailContainer.querySelector('.pd-price-row').innerHTML=priceMarkup(currentProduct,color);
  detailContainer.querySelectorAll('input[name="size"]').forEach(input=>{
    const state=availabilityFor(currentProduct,color,input.value);
    const count=skuQuantity(currentProduct,color,input.value);
    input.disabled=state!=='AVAILABLE';
    if(input.disabled)input.checked=false;
    const label=input.closest('label');
    label.classList.toggle('pd-size-unavailable',input.disabled);
    label.querySelector('.pd-size-stock').textContent=state==='AVAILABLE'?count+' left':state==='NOT_OFFERED'?'N/A':state==='COMING_SOON'?'Coming soon':state==='UNAVAILABLE'?'Check later':'Sold out';
  });
  const size=detailContainer.querySelector('input[name="size"]:checked')?.value;
  const available = availableQuantity(currentProduct);
  const stockLine=detailContainer.querySelector('.pd-stock');
  const count=size?skuQuantity(currentProduct,color,size):variant?.stock||0;
  stockLine.textContent=variant?.availability==='UNAVAILABLE'?'Availability temporarily unavailable':variant?.availability==='COMING_SOON'?'Coming soon':variant?.availability==='SOLD_OUT'?'Selected colour sold out':size?count+' pieces available — '+color+' / '+size:count+' pieces available in '+(color||'this colour')+' · select a size';
  stockLine.classList.toggle('is-out',count===0);
  const quantity = Math.max(1, Math.min(available || 1, Math.floor(Number(quantityInput.value) || 1)));
  quantityInput.max = String(Math.max(1, available));
  quantityInput.value = String(quantity);
  quantityInput.disabled = available === 0;
  detailContainer.querySelector('#quantity-decrease').disabled = available === 0 || quantity <= 1;
  detailContainer.querySelector('#quantity-increase').disabled = available === 0 || quantity >= available;
  detailContainer.querySelector('#add-to-cart').disabled = available === 0;
  detailContainer.querySelector('#buy-now').disabled = available === 0;
  const feedback = detailContainer.querySelector('#purchase-feedback');
  if (available === 0) {
    feedback.textContent = variant?.availability==='UNAVAILABLE'?'Availability cannot be verified right now. Refresh and try again.':variant?.availability==='COMING_SOON'?'Coming soon — purchasing is not available yet.':variant?.availability==='SOLD_OUT'?'This colour is sold out. Choose another colour.':!size?'Choose an available size.':'All available pieces for this colour and size are already in your bag.';
    feedback.dataset.stockMessage = 'true';
  } else if (feedback.dataset.stockMessage) {
    feedback.textContent = '';
    delete feedback.dataset.stockMessage;
  }
}

function bindPurchaseForm(product) {
  const form = detailContainer.querySelector('#purchase-form');
  const quantityInput = form.querySelector('#quantity');
  const feedback = form.querySelector('#purchase-feedback');
  form.querySelector('#quantity-decrease').addEventListener('click', () => {
    quantityInput.value = String(Number(quantityInput.value) - 1);
    refreshPurchaseLimits();
  });
  form.querySelector('#quantity-increase').addEventListener('click', () => {
    quantityInput.value = String(Number(quantityInput.value) + 1);
    refreshPurchaseLimits();
  });
  quantityInput.addEventListener('change', refreshPurchaseLimits);
  form.querySelectorAll('input[name="size"]').forEach(input=>input.addEventListener('change',()=>{quantityInput.value='1';refreshPurchaseLimits();}));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (!await requireCustomer()) return;
    const values = new FormData(form);
    const quantity = Number(values.get('quantity'));
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > availableQuantity(currentProduct)) {
      feedback.textContent = 'Choose a valid quantity within the available stock.';
      refreshPurchaseLimits();
      return;
    }
    try {
      const latest=(await getProducts({refresh:true})).find(p=>p.id===product.id);
      const selected=variantFor(product,String(values.get('color')||''));
      const latestVariant=variantFor(latest,selected?.id);
      if(!latest||!latestVariant||latestVariant.name!==selected.name)throw Error('The collection has changed. Refresh before adding this item.');
      const previousPricing=pricingFor(currentProduct,selected.id);
      const nextPricing=pricingFor(latest,latestVariant.id);
      currentProduct=latest;
      if(!nextPricing||previousPricing?.price!==nextPricing.price||previousPricing?.originalPrice!==nextPricing.originalPrice||previousPricing?.discountPercent!==nextPricing.discountPercent){
        refreshPurchaseLimits();
        feedback.textContent='The price has changed. Review the updated price and select Add to bag again.';
        return;
      }
      const saved=addToCart(latest,String(values.get('size')||''),latestVariant.id,quantity);
      if (!saved) {
        refreshPurchaseLimits();
        delete feedback.dataset.stockMessage;
        feedback.textContent = 'Added for this page only. Enable browser storage to keep your bag when you leave this page or continue to checkout.';
        return;
      }
      delete feedback.dataset.stockMessage;
      feedback.textContent = `${quantity} ${quantity === 1 ? 'piece' : 'pieces'} added to your bag.`;
      showToast('Added to your bag');
      refreshPurchaseLimits();
      if (event.submitter?.value === 'buy') window.location.href = 'cart.html?checkout=1';
    } catch (error) {
      refreshPurchaseLimits();
      feedback.textContent = error.message || 'Your bag could not be updated. Please try again.';
    }
  });
  form.querySelector('#open-size-guide').addEventListener('click', () => sizeGuide.showModal());
  refreshPurchaseLimits();
}

sizeGuide.querySelectorAll('[data-close-size]').forEach(button => button.addEventListener('click', () => sizeGuide.close()));
sizeGuide.addEventListener('click', event => {
  if (event.target !== sizeGuide) return;
  const bounds = sizeGuide.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) sizeGuide.close();
});
window.addEventListener('cart-updated', refreshPurchaseLimits);
window.addEventListener('storage', refreshPurchaseLimits);
// ==================== PURCHASE INTERACTIONS END ====================

// ==================== PRODUCT LOADING START ====================
async function initializeProduct() {
  try {
    const productId = new URLSearchParams(window.location.search).get('id');
    const products = await getProducts();
    currentProduct = products.find(product => product.id === productId);
    if (!currentProduct) {
      showUnavailable();
      return;
    }
    renderProduct(currentProduct);
    const related = displayProducts(products.filter(product => product.id !== currentProduct.id && product.category === currentProduct.category),'GROUPED_PRODUCTS')
      .sort((first, second) => Number(second.subcategory === currentProduct.subcategory) - Number(first.subcategory === currentProduct.subcategory))
      .slice(0, 4);
    if (related.length) {
      relatedContainer.hidden = false;
      relatedContainer.innerHTML = `<div class="pd-section-heading"><h2 id="related-heading">A little more your style.</h2><a href="${escapeHTML(categoryConfig[currentProduct.category]?.page || 'product.html')}">Explore all</a></div><div class="pd-related-grid">${related.map(product => productCard(product)).join('')}</div>`;
      setupImages(relatedContainer);
    }
  } catch (error) {
    renderError(detailContainer, 'We could not load this product. Please try again, and make sure the site is running through its local development server.');
  }
}

initializeProduct();
// ==================== PRODUCT LOADING END ====================

