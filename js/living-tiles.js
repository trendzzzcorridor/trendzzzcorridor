// Isolated, read-only homepage experiment. No shared module is modified.
export const TRANSITIONS=['slide-left','fade','slide-top','cube','slide-right','flip','slide-bottom','zoom'];
export function galleryFor(product,sanitize){
  // Grouped cards are limited to the colour represented by their primary image.
  const variants=product.colorVariants||[];
  const variant=product.selectedVariantId?variants.find(v=>v.id===product.selectedVariantId):variants.find(v=>v.image===product.image);
  if(!variant)return [sanitize(product.image)].filter(Boolean);
  return [...new Set([product.image,variant.image,...(variant.images||[])].map(sanitize).filter(Boolean))];
}
export function chooseTiles(states,limit){
  return states.filter(s=>s.visible&&!s.busy&&!s.held&&!s.failedAll&&s.gallery.length>1)
    .sort((a,b)=>a.lastTurn-b.lastTurn||a.order-b.order).slice(0,limit);
}
export function chooseMobileFocus(states,height,x){
  const score=s=>Math.abs((s.rect.top+s.rect.height/2)-height*.53)+Math.abs((s.rect.left+s.rect.width/2)-x)*.28;
  return states.filter(s=>s.visible&&s.rect.bottom>height*.15&&s.rect.top<height*.85)
    .sort((a,b)=>score(a)-score(b)||a.order-b.order)[0]||null;
}
export function previewBounds(rect,width,height){
  const w=Math.max(0,Math.min(width*.4,560,(height-100)*.75,width-24));
  return {width:w,left:Math.min(Math.max(rect.left+rect.width/2-w/2,12),width-w-12),
    top:Math.min(Math.max(rect.top+rect.height/2-w*2/3,70),Math.max(70,height-w*4/3-16))};
}
export function transitionFrames(style){
  const neutral={transform:'translate3d(0,0,0)',opacity:1};
  const slide=(x,y)=>[[neutral,{transform:'translate3d('+(-x)+'%,'+(-y)+'%,0)',opacity:1}],[{transform:'translate3d('+x+'%,'+y+'%,0)',opacity:1},neutral]];
  switch(style){
    case 'slide-left':return slide(100,0);
    case 'slide-right':return slide(-100,0);
    case 'slide-top':return slide(0,-100);
    case 'slide-bottom':return slide(0,100);
    case 'cube':return [[neutral,{transform:'perspective(900px) translateX(-50%) rotateY(-90deg)',opacity:.55}],[{transform:'perspective(900px) translateX(50%) rotateY(90deg)',opacity:.55},neutral]];
    case 'flip':return [[neutral,{transform:'perspective(900px) rotateY(90deg)',opacity:0,offset:.5},{transform:'perspective(900px) rotateY(90deg)',opacity:0}],[{transform:'perspective(900px) rotateY(-90deg)',opacity:0},{transform:'perspective(900px) rotateY(-90deg)',opacity:0,offset:.5},neutral]];
    case 'zoom':return [[neutral,{transform:'scale(1.08)',opacity:0}],[{transform:'scale(.96)',opacity:0},neutral]];
    default:return [[{opacity:1},{opacity:0}],[{opacity:0},{opacity:1}]];
  }
}
export function createLivingTiles({sanitize,toggle}){
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const fine=window.matchMedia('(hover: hover) and (pointer: fine)');
  const states=new Map(),grids=new Map(),visible=new Set();
  let manualPause=false,turn=0,order=0,timer=0,hoverTimer=0,hovered=null,previewOwner=null,mobileFocus=null,focusFrame=0,scrollTimer=0,lastScrollY=window.scrollY,lastScrollAt=performance.now(),speed=0,touchX=window.innerWidth/2,touching=false;
  const supported='IntersectionObserver' in window&&typeof Element.prototype.animate==='function';
  const paused=()=>manualPause||motion.matches||document.hidden||document.body.classList.contains('scroll-locked');
  const face=img=>{const layer=document.createElement('div');layer.className='living-photo-face';layer.append(img);return layer};
  const preview=document.createElement('div');
  preview.className='living-hover-preview';preview.hidden=true;preview.setAttribute('aria-hidden','true');
  const previewImage=document.createElement('img');previewImage.alt='';previewImage.decoding='async';previewImage.width=1200;previewImage.height=1600;
  preview.append(previewImage);document.body.append(preview);
  const currentSrc=s=>s.front?.querySelector('img')?.currentSrc||s.front?.querySelector('img')?.src||'';
  const isHeld=s=>s===hovered||s===mobileFocus||s.card.contains(document.activeElement);
  function cancel(s){
    s.generation++;
    s.animations.forEach(a=>a.cancel());s.animations=[];
    if(s.incoming){s.incoming.remove();s.incoming=null;}
    s.busy=false;
  }
  function closePreview(){
    clearTimeout(hoverTimer);hoverTimer=0;
    previewOwner=null;preview.hidden=true;previewImage.removeAttribute('src');
  }
  function clearMobile(){
    if(mobileFocus){mobileFocus.card.classList.remove('living-mobile-focus','living-mobile-rest');mobileFocus=null;}
  }
  function clearFocus(){closePreview();hovered=null;clearMobile();}
  function refreshToggle(){
    if(!toggle)return;
    toggle.disabled=!supported||motion.matches;
    toggle.setAttribute('aria-pressed',String(manualPause||motion.matches||!supported));
    toggle.textContent=motion.matches?'Photo motion off (reduced motion)':!supported?'Photo motion unavailable':manualPause?'Resume photo motion':'Pause photo motion';
  }
  function syncPause(){
    refreshToggle();
    if(paused()||!supported){states.forEach(cancel);clearFocus();}
  }
  function showPreview(s){
    if(!fine.matches||paused()||hovered!==s||!s.visible||!s.card.isConnected)return;
    cancel(s);
    const img=s.front.querySelector('img');
    if(!img.complete||!img.naturalWidth||img.dataset.fallback)return;
    const b=previewBounds(s.frame.getBoundingClientRect(),window.innerWidth,window.innerHeight);
    if(b.width<100)return;
    preview.style.width=b.width+'px';preview.style.left=b.left+'px';preview.style.top=b.top+'px';
    previewImage.src=currentSrc(s);preview.hidden=false;previewOwner=s;
  }
  function onEnter(s,event){
    if(event.pointerType==='touch'||!fine.matches||paused())return;
    if(hovered!==s){closePreview();hovered=s;cancel(s);}
    hoverTimer=window.setTimeout(()=>showPreview(s),350);
  }
  function onLeave(s){
    if(hovered===s){hovered=null;closePreview();}
  }
  const observer=supported?new IntersectionObserver(entries=>{
    for(const e of entries){
      const s=states.get(e.target);if(!s)continue;
      s.visible=e.isIntersecting&&e.intersectionRatio>=.35;
      if(s.visible)visible.add(s);else{visible.delete(s);cancel(s);if(hovered===s){hovered=null;closePreview()}if(mobileFocus===s)clearMobile();}
    }
    queueMobile(false);
  },{threshold:[0,.35,.65,1]}):null;
  function dispose(s){
    cancel(s);observer?.unobserve(s.card);visible.delete(s);states.delete(s.card);
    if(hovered===s||previewOwner===s){hovered=null;closePreview();}
    if(mobileFocus===s)clearMobile();
    s.listeners.forEach(([type,fn])=>s.card.removeEventListener(type,fn));
  }
  function registerGrid(grid,products){
    (grids.get(grid)||[]).forEach(dispose);
    const list=[];
    [...grid.querySelectorAll('.product-card')].forEach((card,i)=>{
      const product=products[i],frame=card.querySelector('.product-card-image'),img=frame?.querySelector('img');
      if(!product||!frame||!img||!supported)return;
      const gallery=galleryFor(product,sanitize);
      const front=face(img);frame.prepend(front);frame.classList.add('living-photo-frame');
      const s={card,frame,front,gallery,index:Math.max(0,gallery.indexOf(product.image)),order:order++,lastTurn:-1,visible:false,busy:false,held:false,generation:0,animations:[],failed:new Set(),failedAll:false,incoming:null,listeners:[],transitionIndex:order%TRANSITIONS.length};
      const listen=(type,fn)=>{card.addEventListener(type,fn);s.listeners.push([type,fn])};
      listen('pointerenter',e=>onEnter(s,e));listen('pointerleave',()=>onLeave(s));
      listen('focusin',()=>cancel(s));
      states.set(card,s);list.push(s);observer.observe(card);
    });
    grids.set(grid,list);
  }
  async function loadPhoto(path,alt){
    const image=new Image();image.alt=alt;image.width=1200;image.height=1600;image.decoding='async';
    return new Promise((resolve,reject)=>{
      const timeout=window.setTimeout(()=>finish(false),8000);
      let done=false;
      function finish(ok){if(done)return;done=true;clearTimeout(timeout);image.onload=null;image.onerror=null;ok?resolve(image):reject(Error('Photo unavailable'));}
      image.onload=()=>{if(image.decode)image.decode().then(()=>finish(true),()=>finish(image.naturalWidth>0));else finish(true)};
      image.onerror=()=>finish(false);image.src=path;
    });
  }
  async function advance(s){
    const next=Array.from({length:s.gallery.length-1},(_,i)=>(s.index+i+1)%s.gallery.length).find(i=>!s.failed.has(s.gallery[i]));
    if(next===undefined){s.failedAll=true;return;}
    const token=++s.generation;
    s.busy=true;s.lastTurn=++turn;
    try{
      const image=await loadPhoto(s.gallery[next],s.front.querySelector('img').alt);
      if(token!==s.generation||paused()||!s.visible||isHeld(s)||!s.card.isConnected)return;
      const back=face(image);back.classList.add('living-incoming');s.incoming=back;s.frame.prepend(back);
      const style=TRANSITIONS[s.transitionIndex++%TRANSITIONS.length];
      const [outgoing,incoming]=transitionFrames(style);
      const opts={duration:style==='cube'||style==='flip'?620:520,easing:'cubic-bezier(.22,.65,.25,1)',fill:'both'};
      s.animations=[s.front.animate(outgoing,opts),back.animate(incoming,opts)];
      await Promise.all(s.animations.map(a=>a.finished));
      if(token!==s.generation||paused()||!s.visible||isHeld(s)||!s.card.isConnected)return;
      s.front.remove();s.front=back;s.incoming=null;s.index=next;
      back.classList.remove('living-incoming');s.animations.forEach(a=>a.cancel());s.animations=[];
    }catch(error){
      if(token===s.generation&&!s.incoming)s.failed.add(s.gallery[next]);
    }finally{if(token===s.generation){if(s.incoming){s.incoming.remove();s.incoming=null;}s.animations.forEach(a=>a.cancel());s.animations=[];s.busy=false;}}
  }
  function tick(){
    if(paused()||!supported)return;
    const max=fine.matches?2:1;
    const running=[...visible].filter(s=>s.busy).length;
    const options=[...visible];options.forEach(s=>s.held=isHeld(s));
    chooseTiles(options,Math.max(0,max-running)).forEach(advance);
  }
  function schedule(){
    clearInterval(timer);
    if(supported&&!paused())timer=window.setInterval(tick,2000);
  }
  function queueMobile(rest){
    if(focusFrame)cancelAnimationFrame(focusFrame);
    focusFrame=requestAnimationFrame(()=>{
      focusFrame=0;
      if(fine.matches||paused()||speed>1.1){clearMobile();return;}
      const candidates=[...visible].map(s=>({s,visible:s.visible,rect:s.card.getBoundingClientRect(),order:s.order}));
      const picked=chooseMobileFocus(candidates,window.innerHeight,touchX)?.s||null;
      if(mobileFocus!==picked){clearMobile();mobileFocus=picked;if(picked){cancel(picked);picked.card.classList.add('living-mobile-focus');const r=picked.card.getBoundingClientRect();picked.card.style.setProperty('--living-origin',r.left+r.width/2<window.innerWidth/2?'left center':'right center');}}
      if(picked)picked.card.classList.toggle('living-mobile-rest',rest&&!touching);
    });
  }
  function onScroll(){
    closePreview();hovered=null;
    const now=performance.now();speed=Math.abs(window.scrollY-lastScrollY)/Math.max(1,now-lastScrollAt);lastScrollAt=now;lastScrollY=window.scrollY;
    queueMobile(false);clearTimeout(scrollTimer);scrollTimer=window.setTimeout(()=>{speed=0;queueMobile(true)},190);
  }
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',()=>{clearFocus();touchX=window.innerWidth/2;queueMobile(false)},{passive:true});
  document.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch'){touching=true;touchX=event.clientX;queueMobile(false);}
    else if(!event.target.closest('.product-card'))clearFocus();
  },{passive:true});
  const endTouch=event=>{if(event.pointerType==='touch'){touching=false;clearTimeout(scrollTimer);scrollTimer=window.setTimeout(()=>{speed=0;queueMobile(true)},190);}};
  document.addEventListener('pointerup',endTouch,{passive:true});document.addEventListener('pointercancel',endTouch,{passive:true});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')clearFocus()});
  document.addEventListener('visibilitychange',()=>{syncPause();schedule()});
  window.addEventListener('blur',()=>{clearFocus();states.forEach(cancel)});
  window.addEventListener('pagehide',()=>{clearInterval(timer);states.forEach(cancel);clearFocus()});
  window.addEventListener('pageshow',()=>{syncPause();schedule();queueMobile(false)});
  motion.addEventListener?.('change',()=>{syncPause();schedule();queueMobile(false)});
  fine.addEventListener?.('change',()=>{clearFocus();queueMobile(false)});
  // Observe sidebar lock so no tile or preview competes with navigation.
  new MutationObserver(()=>{syncPause();schedule()}).observe(document.body,{attributes:true,attributeFilter:['class']});
  toggle?.addEventListener('click',()=>{manualPause=!manualPause;syncPause();schedule();if(!manualPause)queueMobile(false)});
  refreshToggle();schedule();
  return {registerGrid};
}
