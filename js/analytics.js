/* Optional Google Analytics 4 — public storefront pages only. */
(function () {
  'use strict';
  const ID = 'G-5HQ9PDL828';
  const DEV = 'trendzzzcorridor-dev.trendzzzcorridor.workers.dev';
  const hosts = ['trendzzzcorridor.com', 'www.trendzzzcorridor.com'];
  const pages = new Set(['index','product','product-details','tshirt','shirts','winter-wear','bottom-wear','cart','about-us','privacy-policy']);
  const route = path => path.replace(/^\/|\/$/g, '').replace(/\.html$/i, '') || 'index';
  const page = route(location.pathname);
  const dev = location.hostname === DEV;
  const prod = hosts.includes(location.hostname);
  if ((!dev && !prod) || !pages.has(page) || window.__tzcAnalyticsInstalled) return;
  // Development tracking is explicitly enabled per tab; ordinary dev traffic is ignored.
  if (dev) {
    try {
      if (new URLSearchParams(location.search).get('analytics_test') === '1') sessionStorage.setItem('tzc.analytics.test', '1');
      if (new URLSearchParams(location.search).get('analytics_test') === '0') sessionStorage.removeItem('tzc.analytics.test');
      if (sessionStorage.getItem('tzc.analytics.test') !== '1') return;
    } catch { return; }
  }
  window.__tzcAnalyticsInstalled = true;
  const key = 'tzc.analytics.consent.v1';
  const readChoice = () => { try { return localStorage.getItem(key); } catch { return null; } };
  function storeChoice(value) { try { localStorage.setItem(key, value); } catch {} }
  function safeURL(raw, referrer = false) {
    if (!raw) return '';
    try {
      const u = new URL(raw);
      if (!['https:', 'http:'].includes(u.protocol)) return '';
      if (referrer && u.origin !== location.origin) return u.origin + '/';
      if (!pages.has(route(u.pathname))) return u.origin + '/';
      const clean = new URL(u.origin + u.pathname);
      if (route(u.pathname) === 'product-details') {
        const id = u.searchParams.get('id'), colour = u.searchParams.get('colour');
        if (id && /^(?:tshirt|shirt|hoodie|jacket|jogger|jeans|pant|bottomwear)[a-z0-9-]{0,40}$/i.test(id)) clean.searchParams.set('id', id);
        if (colour && /^colour-([1-9]|10)$/.test(colour)) clean.searchParams.set('colour', colour);
      }
      return clean.href;
    } catch { return ''; }
  }
  let loaded = false;
  function start() {
    if (loaded || window['ga-disable-' + ID]) return;
    if (document.querySelector('script[src*="googletagmanager.com/gtm.js"],script[src*="googletagmanager.com/gtag/js"]') || typeof window.gtag === 'function') return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(){ window.dataLayer.push(arguments); };
    const gtag = window.gtag;
    const denied = {analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
    gtag('consent','default',denied);
    gtag('consent','update',{...denied,analytics_storage:'granted'});
    gtag('set',{allow_google_signals:false,allow_ad_personalization_signals:false,page_location:safeURL(location.href),page_referrer:safeURL(document.referrer,true),page_title:document.title,...(dev?{debug_mode:true}:{})});
    gtag('js',new Date());
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtm.js?id=' + ID;
    script.referrerPolicy = 'origin';
    document.head.append(script);
  }
  function clearAnalyticsCookies() {
    for (const entry of document.cookie.split(';')) {
      const name = entry.split('=')[0].trim();
      if (!/^_ga(?:_|$)/.test(name)) continue;
      for (const domain of ['', location.hostname, ...(prod?['trendzzzcorridor.com']:[])]) {
        document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : '') + '; Secure; SameSite=Lax';
      }
    }
  }
  const style = document.createElement('link');
  style.rel = 'stylesheet'; style.href = 'css/analytics.css';
  document.head.append(style);
  let panel;
  function showPreferences() {
    if (panel?.isConnected) { panel.querySelector('button').focus(); return; }
    panel = document.createElement('section');
    panel.className = 'tzc-analytics-panel';
    panel.setAttribute('aria-label','Analytics preferences');
    panel.innerHTML = '<strong>Analytics preferences</strong><p>Optional analytics helps us understand how our website is used. You can accept or decline without affecting your shopping experience. <a href="privacy-policy.html#privacy-policy">Our Policy</a></p>' + (dev ? '<p>Development test mode: consented visits will be sent as debug events.</p>' : '') + '<div class="tzc-analytics-actions"><button type="button" data-choice="declined">Decline</button><button type="button" data-choice="accepted">Accept analytics</button></div>';
    panel.addEventListener('click', event => {
      const value = event.target.closest('button[data-choice]')?.dataset.choice;
      if (!value) return;
      storeChoice(value);
      panel.remove();
      if (value === 'accepted') { window['ga-disable-' + ID] = false; start(); }
      else {
        window['ga-disable-' + ID] = true;
        if (loaded) {
          window.gtag('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
          clearAnalyticsCookies();
          location.reload();
        }
      }
    });
    document.body.append(panel);
  }
  function addPreferences() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tzc-analytics-preferences';
    button.textContent = 'Analytics preferences';
    button.addEventListener('click',showPreferences);
    const footer = document.querySelector('#site-footer .footer-bottom') || document.querySelector('#site-footer') || document.body;
    footer.append(button);
    if (readChoice() === 'accepted') start();
    else if (readChoice() !== 'declined') showPreferences();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',addPreferences,{once:true});
  else if (document.readyState === 'interactive') document.addEventListener('DOMContentLoaded',addPreferences,{once:true});
  else addPreferences();
  window.addEventListener('storage',event=>{
    if(event.key===key&&event.newValue!=='accepted'&&loaded){
      window['ga-disable-'+ID]=true;
      window.gtag('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      clearAnalyticsCookies();location.reload();
    }
  });
})();
