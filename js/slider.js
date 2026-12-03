import { escapeHTML, productURL, imageURL, setupImages, shuffle } from './common.js';

import { PHOTO_CYCLE_MS, PHOTO_FADE_MS } from './photo-transition.js';

// ==================== REUSABLE PRODUCT SLIDER START ====================
// The caller filters by tag/category BEFORE passing products into this slider.
export function createSlider(container, products, { home = false } = {}) {
  if (!products.length) {
    container.innerHTML = '<div class="slider-empty"><p class="eyebrow">The next edit is on its way</p><h2>Good things take shape.</h2><a class="text-link" href="product.html">Explore the collection </a></div>';
    return;
  }
  const slides = shuffle(products);
  container.style.setProperty('--tc-photo-fade-duration', PHOTO_FADE_MS+'ms');
  let index = 0;
  let timer;
  let manuallyPaused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hoverPaused = false;
  let touchPaused=false;
  let focusPaused = false;
  container.setAttribute('aria-roledescription', 'carousel');
  container.setAttribute('aria-label', home ? 'The everyday edit' : 'Featured collection');
  container.innerHTML = `<div class="slider-images">${slides.map((product, slideIndex) => `<a class="slider-image-link ${slideIndex === 0 ? 'active' : ''}" data-slide="${slideIndex}" href="${productURL(product)}" aria-label="Discover ${escapeHTML(product.name)}" tabindex="${slideIndex === 0 ? '0' : '-1'}" aria-hidden="${slideIndex !== 0}"><img src="${escapeHTML(imageURL(product.campaignImage || product.image))}" alt="${escapeHTML(product.name)}" ${slideIndex === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="1200" height="1600"></a>`).join('')}</div><div class="hero-edge-controls"><button type="button" class="hero-edge hero-edge-prev" data-previous aria-label="Previous slide" ${slides.length<2?'hidden':''}>‹</button><button type="button" class="hero-edge hero-edge-next" data-next aria-label="Next slide" ${slides.length<2?'hidden':''}>›</button><button type="button" class="hero-motion" data-pause aria-label="${manuallyPaused?'Play':'Pause'} slideshow" ${slides.length<2?'hidden':''}>${manuallyPaused?'▷':'Ⅱ'}</button></div><span class="sr-only slider-announcement" aria-live="polite"></span>`;
  const pauseButton = container.querySelector('[data-pause]');
  function showSlide(nextIndex, announce = false) {
    index = (nextIndex + slides.length) % slides.length;
    container.querySelectorAll('[data-slide]').forEach((slide, slideIndex) => {
      const active = slideIndex === index;
      slide.classList.toggle('active', active); slide.setAttribute('aria-hidden', String(!active)); slide.tabIndex = active ? 0 : -1;
      if (active) slide.querySelector('img').loading = 'eager';
    });
    const heroLink = document.querySelector('[data-hero-product-link]');
    if (home && heroLink) heroLink.href = productURL(slides[index]);
    if (announce) container.querySelector('.slider-announcement').textContent = `Slide ${index + 1} of ${slides.length}: ${slides[index].name}`;
  }
  function schedule() {
    clearInterval(timer);
    if (!manuallyPaused && !hoverPaused && !focusPaused && !touchPaused && !document.hidden && slides.length > 1) timer = setInterval(() => showSlide(index + 1), PHOTO_CYCLE_MS);
  }
  container.querySelector('[data-next]').addEventListener('click', () => { showSlide(index + 1, true); schedule(); });
  container.querySelector('[data-previous]').addEventListener('click', () => { showSlide(index - 1, true); schedule(); });
  pauseButton.addEventListener('click', () => { manuallyPaused = !manuallyPaused; pauseButton.textContent = manuallyPaused ? '▷' : 'Ⅱ'; pauseButton.setAttribute('aria-label', `${manuallyPaused ? 'Play' : 'Pause'} slideshow`); schedule(); });
  container.addEventListener('mouseenter', () => { if(window.matchMedia('(hover: hover) and (pointer: fine)').matches){hoverPaused = true; schedule();} });
  container.addEventListener('mouseleave', () => { hoverPaused = false; schedule(); });
  container.addEventListener('focusin', () => { focusPaused = true; schedule(); });
  container.addEventListener('focusout', event => { if (!container.contains(event.relatedTarget)) { focusPaused = false; schedule(); } });
  document.addEventListener('visibilitychange', schedule);
  const surface=container.querySelector('.slider-images');
  let touchStart=null,swipedAt=-Infinity;
  const endTouch=()=>{touchStart=null;touchPaused=false;schedule();};
  surface.addEventListener('touchstart',event=>{
    if(event.touches.length!==1){endTouch();return;}
    const t=event.touches[0];touchStart={x:t.clientX,y:t.clientY,id:t.identifier};touchPaused=true;clearInterval(timer);
  },{passive:true});
  surface.addEventListener('touchend',event=>{
    if(!touchStart)return;
    const t=[...event.changedTouches].find(t=>t.identifier===touchStart.id);if(!t)return;
    const dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;
    if(slides.length>1&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.25){
      swipedAt=performance.now();if(event.cancelable)event.preventDefault();showSlide(index+(dx<0?1:-1),true);
    }
    endTouch();
  },{passive:false});
  surface.addEventListener('touchcancel',endTouch,{passive:true});
  surface.addEventListener('click',event=>{if(performance.now()-swipedAt<600){event.preventDefault();event.stopImmediatePropagation();}},true);
  container.addEventListener('keydown',event=>{
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();showSlide(index+(event.key==='ArrowLeft'?-1:1),true);schedule();}
  });
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',event=>{
    if(event.matches){manuallyPaused=true;pauseButton.textContent='▷';pauseButton.setAttribute('aria-label','Play slideshow');}schedule();
  });
  setupImages(container); showSlide(0); schedule();
}
// ==================== REUSABLE PRODUCT SLIDER END ====================
