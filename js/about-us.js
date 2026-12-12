// Keep the team cards present even before the owner uploads their portraits.
document.querySelectorAll('[data-team-photo]').forEach(frame=>{
  const img=frame.querySelector('img'),placeholder=frame.querySelector('.team-photo-placeholder');
  img.addEventListener('load',()=>{img.hidden=false;placeholder.hidden=true;},{once:true});
  img.addEventListener('error',()=>{img.hidden=true;placeholder.hidden=false;},{once:true});
  img.src=frame.dataset.teamPhoto;
});
