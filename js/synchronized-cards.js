// New synchronized listing gallery; independent of the earlier experiment.
export const PHOTO_DWELL_MS=7000;
export const PHOTO_SLIDE_MS=1500;
export function sequenceIndex(phase,length){return length>0?Math.min(Math.max(0,phase),length-1):0;}
export function nextPhase(phase,lengths){return (phase+1)%Math.max(1,...lengths);}
export function parseGallery(raw){
  try {
    const values=JSON.parse(raw);
    return Array.isArray(values)?[...new Set(values.filter(v=>typeof v==='string'&&/^images\/[a-z0-9/_-]+\.(jpeg|jpg|png|webp|svg)$/i.test(v)))]:[];
  }catch{return [];}
}
export function startSynchronizedCards(root,toolbarAnchor){
  if(!root||!('IntersectionObserver' in window)||typeof Element.prototype.animate!=='function')return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const states=new Map(),visible=new Set();
  let phase=0,timer=0,scanFrame=0,epoch=0,running=false,manualPause=false,suspended=false;
  const bar=document.createElement('div');bar.className='sync-motion-toolbar';
  const toggle=document.createElement('button');toggle.type='button';toggle.className='sync-motion-toggle';
  bar.append(toggle);(toolbarAnchor||root).before(bar);
  const blocked=()=>manualPause||motion.matches||document.hidden||suspended||document.body.classList.contains('scroll-locked')||document.body.classList.contains('is-page-leaving');
  const layer=img=>{const wrapper=document.createElement('div');wrapper.className='sync-photo-layer';wrapper.append(img);return wrapper;};
  function refreshButton(){
    bar.hidden=!states.size;toggle.disabled=motion.matches;
    toggle.textContent=motion.matches?'Photo rotation off (reduced motion)':manualPause?'Resume photo rotation':'Pause photo rotation';
    toggle.setAttribute('aria-pressed',String(manualPause||motion.matches));
  }
  function cancel(s){s.animations.forEach(a=>a.cancel());s.animations=[];s.incoming?.remove();s.incoming=null;}
  function stop(){clearTimeout(timer);timer=0;epoch++;running=false;states.forEach(cancel);}
  function schedule(){clearTimeout(timer);timer=0;if(!blocked()&&!running&&visible.size)timer=window.setTimeout(tick,PHOTO_DWELL_MS);}
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const s=states.get(entry.target);if(!s)continue;
      s.visible=entry.isIntersecting&&entry.intersectionRect.width>0&&entry.intersectionRect.height>0;
      if(s.visible)visible.add(s);else{visible.delete(s);cancel(s);}
    }
    if(!visible.size)stop();else if(!timer&&!running)schedule();
  },{threshold:0});
  function scan(){
    scanFrame=0;
    for(const [frame,s] of states)if(!frame.isConnected||!root.contains(frame)){cancel(s);observer.unobserve(frame);visible.delete(s);states.delete(frame);}
    root.querySelectorAll('.product-card-image[data-photo-gallery]').forEach(frame=>{
      if(states.has(frame))return;
      const gallery=parseGallery(frame.dataset.photoGallery),img=frame.querySelector('img');
      if(gallery.length<2||!img)return;
      const front=layer(img);frame.prepend(front);frame.classList.add('sync-photo-frame');
      const s={frame,front,gallery,index:0,visible:false,incoming:null,animations:[],failed:new Set()};
      states.set(frame,s);observer.observe(frame);
    });
    if(phase>=Math.max(1,...[...states.values()].map(s=>s.gallery.length)))phase=0;
    refreshButton();if(!visible.size)stop();else if(!timer&&!running)schedule();
  }
  const queueScan=()=>{if(!scanFrame)scanFrame=requestAnimationFrame(scan);};
  function loadPhoto(path,alt){
    return new Promise(resolve=>{
      const img=new Image();img.alt=alt;img.width=1200;img.height=1600;img.decoding='async';
      let done=false;const timeout=window.setTimeout(()=>finish(null),5000);
      function finish(value){if(done)return;done=true;clearTimeout(timeout);img.onload=null;img.onerror=null;resolve(value);}
      img.onload=()=>{if(img.decode)img.decode().then(()=>finish(img),()=>finish(img.naturalWidth?img:null));else finish(img);};
      img.onerror=()=>finish(null);img.src=path;
    });
  }
  async function tick(){
    timer=0;if(blocked()||running||!visible.size)return;
    running=true;const token=++epoch;
    // Global sequence uses the longest gallery on the rendered page. Shorter
    // galleries hold their last photo until the shared return to photo one.
    const next=nextPhase(phase,[...states.values()].map(s=>s.gallery.length));
    const batch=[...visible].filter(s=>s.visible&&s.frame.isConnected).map(s=>({s,index:sequenceIndex(next,s.gallery.length)})).filter(x=>x.index!==x.s.index&&!x.s.failed.has(x.s.gallery[x.index]));
    try{
      const loaded=await Promise.all(batch.map(async x=>({...x,img:await loadPhoto(x.s.gallery[x.index],x.s.front.querySelector('img').alt)})));
      if(token!==epoch||blocked())return;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(token!==epoch||blocked())return;
      phase=next;const transitions=[];
      for(const {s,index,img} of loaded){
        if(!img){s.failed.add(s.gallery[index]);continue;}
        if(!s.visible||!s.frame.isConnected||!states.has(s.frame))continue;
        const incoming=layer(img);incoming.classList.add('sync-photo-incoming');s.incoming=incoming;s.frame.prepend(incoming);
        const opts={duration:PHOTO_SLIDE_MS,easing:'ease-in-out',fill:'both'};
        s.animations=[s.front.animate([{transform:'translateX(0)'},{transform:'translateX(100%)'}],opts),incoming.animate([{transform:'translateX(-100%)'},{transform:'translateX(0)'}],opts)];
        const animations=s.animations;
        transitions.push(Promise.all(animations.map(a=>a.finished)).then(()=>{
          if(token!==epoch||!s.visible||!s.frame.isConnected||s.incoming!==incoming)return;
          s.front.remove();s.front=incoming;s.incoming=null;s.index=index;
          incoming.classList.remove('sync-photo-incoming');animations.forEach(a=>a.cancel());s.animations=[];
        }).catch(()=>{if(s.incoming===incoming)cancel(s);}));
      }
      await Promise.all(transitions);
    }finally{if(token===epoch){running=false;schedule();}}
  }
  new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('.product-card,.product-grid')||n.querySelector?.('.product-card')))))queueScan();}).observe(root,{childList:true,subtree:true});
  toggle.addEventListener('click',()=>{manualPause=!manualPause;stop();refreshButton();schedule();});
  const sync=()=>{if(blocked())stop();else if(!timer&&!running)schedule();refreshButton();};
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener?.('change',sync);
  new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
  window.addEventListener('pagehide',()=>{suspended=true;stop();});
  window.addEventListener('pageshow',()=>{suspended=false;sync();});
  scan();
}
