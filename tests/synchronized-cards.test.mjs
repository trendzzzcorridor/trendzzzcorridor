import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO_DWELL_MS, PHOTO_FADE_MS, sequenceIndex, nextPhase, parseGallery } from '../js/synchronized-cards.js';
import { PHOTO_CYCLE_MS, fadePhotoLayers } from '../js/photo-transition.js';
test('three and four photos share reset; shorter holds last',()=>{
 let p=0;const states=[];
 for(let n=0;n<5;n++){states.push([sequenceIndex(p,3),sequenceIndex(p,4)]);p=nextPhase(p,[3,4]);}
 assert.deepEqual(states,[[0,0],[1,1],[2,2],[2,3],[0,0]]);
});
test('single photo remains still and five photos reset together',()=>{
 assert.equal(sequenceIndex(4,1),0);assert.equal(nextPhase(4,[1,3,5]),0);
});
test('timing',()=>{assert.equal(PHOTO_DWELL_MS,4500);assert.equal(PHOTO_FADE_MS,800);});
test('gallery paths only, exact case and unique',()=>{
 assert.deepEqual(parseGallery(JSON.stringify(['images/A.jpeg','images/A.jpeg','images/B.jpeg','https://x/a.jpeg','images/../x.jpeg'])),['images/A.jpeg','images/B.jpeg']);
 assert.deepEqual(parseGallery('bad'),[]);
});
test('shared hero fade uses opacity only, no horizontal movement',()=>{
 const calls=[];const element=()=>({animate:(frames,options)=>{calls.push({frames,options});return {finished:Promise.resolve()};}});
 assert.equal(fadePhotoLayers(element(),element()).length,2);
 assert.deepEqual(calls,[{frames:[{opacity:1},{opacity:0}],options:{duration:800,easing:'ease',fill:'both'}},{frames:[{opacity:0},{opacity:1}],options:{duration:800,easing:'ease',fill:'both'}}]);
 assert.equal(PHOTO_CYCLE_MS,5300);
});
