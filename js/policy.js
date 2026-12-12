// Measure rendered text lines rather than duplicating or flattening policy markup.
// Without JavaScript, the complete policy remains readable.
const phone=window.matchMedia('(max-width:700px)');
const entries=[...document.querySelectorAll('.policy-section')].map(section=>({
  section,body:section.querySelector('.policy-body'),button:section.querySelector('.policy-toggle'),expanded:false,links:new Map()
})).filter(e=>e.body&&e.button);

function textLines(body){
  const range=document.createRange(),walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
  const rects=[];
  while(walker.nextNode()){
    if(!walker.currentNode.textContent.trim())continue;
    range.selectNodeContents(walker.currentNode);
    for(const r of range.getClientRects())if(r.width>0&&r.height>0)rects.push({top:r.top,bottom:r.bottom});
  }
  rects.sort((a,b)=>a.top-b.top||a.bottom-b.bottom);
  const lines=[];
  for(const r of rects){
    const last=lines[lines.length-1];
    if(last&&r.top<last.bottom-2){last.bottom=Math.max(last.bottom,r.bottom);}
    else lines.push({...r});
  }
  return lines;
}
function restoreLinks(entry){
  for(const [link,tab] of entry.links){
    if(tab===null)link.removeAttribute('tabindex');else link.setAttribute('tabindex',tab);
  }
  entry.links.clear();
}
function render(entry){
  const {body,button}=entry;
  restoreLinks(entry);
  body.classList.remove('is-collapsed');
  const lines=textLines(body),limit=phone.matches?6:8;
  const needsToggle=lines.length>limit;
  button.hidden=!needsToggle;
  if(needsToggle&&!entry.expanded){
    // End just beyond the last complete visible text line, not mid-letter.
    const end=lines[limit-1].bottom;
    const next=lines[limit].top;
    const cutoff=Math.max(end,Math.min(end+4,next-1));
    body.style.setProperty('--policy-preview-height',Math.ceil(cutoff-body.getBoundingClientRect().top)+'px');
    body.classList.add('is-collapsed');
    for(const link of body.querySelectorAll('a[href]')){
      if([...link.getClientRects()].some(r=>r.bottom>cutoff+1)){
        entry.links.set(link,link.getAttribute('tabindex'));link.setAttribute('tabindex','-1');
      }
    }
  }else body.style.removeProperty('--policy-preview-height');
  const open=entry.expanded||!needsToggle;
  button.setAttribute('aria-expanded',String(open));
  button.querySelector('.policy-toggle-label').textContent=open?'Read less':'Read more';
  button.querySelector('.policy-toggle-symbol').textContent=open?'−':'+';
}
for(const entry of entries){
  entry.button.addEventListener('click',()=>{
    entry.expanded=!entry.expanded;
    render(entry);
    if(!entry.expanded){
      const rect=entry.button.getBoundingClientRect();
      if(rect.top<0||rect.bottom>window.innerHeight)entry.section.scrollIntoView({block:'start'});
    }
  });
  render(entry);
}
let pending=0;
function refresh(){
  if(pending)return;
  pending=requestAnimationFrame(()=>{pending=0;entries.forEach(render);});
}
window.addEventListener('resize',refresh,{passive:true});
document.fonts?.ready.then(refresh);
