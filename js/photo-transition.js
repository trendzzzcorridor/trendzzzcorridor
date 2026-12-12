// Same opacity-only crossfade as the hero carousel.
export const PHOTO_DWELL_MS=4500;
export const PHOTO_FADE_MS=800;
export const PHOTO_CYCLE_MS=PHOTO_DWELL_MS+PHOTO_FADE_MS;
export function fadePhotoLayers(outgoing,incoming){
  const opts={duration:PHOTO_FADE_MS,easing:'ease',fill:'both'};
  return [outgoing.animate([{opacity:1},{opacity:0}],opts),incoming.animate([{opacity:0},{opacity:1}],opts)];
}
