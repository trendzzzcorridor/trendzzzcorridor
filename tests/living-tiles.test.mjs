import test from 'node:test';
import assert from 'node:assert/strict';
import {galleryFor,chooseTiles,chooseMobileFocus,previewBounds,transitionFrames,TRANSITIONS} from '../js/living-tiles.js';
const clean=x=>typeof x==='string'&&x.startsWith('images/')?x:'';
const red={id:'colour-1',image:'images/red1.jpeg',images:['images/red1.jpeg','images/red2.jpeg','images/red2.jpeg']};
const black={id:'colour-2',image:'images/black1.jpeg',images:['images/black1.jpeg','images/black2.jpeg']};
test('gallery stays within selected colour, deduplicated',()=>{
 assert.deepEqual(galleryFor({image:red.image,selectedVariantId:red.id,colorVariants:[red,black]},clean),['images/red1.jpeg','images/red2.jpeg']);
});
test('grouped cards do not cycle across colours',()=>{
 assert.deepEqual(galleryFor({image:black.image,colorVariants:[red,black]},clean),['images/black1.jpeg','images/black2.jpeg']);
});
test('unmatched colour remains stationary',()=>{
 assert.deepEqual(galleryFor({image:'images/unknown.jpeg',selectedVariantId:'missing',colorVariants:[red,black]},clean),['images/unknown.jpeg']);
});
test('scheduler rotates least recently used and skips hidden, held, busy, failed or single-image tiles',()=>{
 const base={visible:true,busy:false,held:false,failedAll:false,gallery:['a','b'],lastTurn:-1,order:0};
 const a={...base,order:1,lastTurn:2},b={...base,order:2},c={...base,order:3};
 assert.deepEqual(chooseTiles([a,b,c,{...base,visible:false},{...base,busy:true},{...base,held:true},{...base,failedAll:true},{...base,gallery:['a']}],2),[b,c]);
 b.lastTurn=3;c.lastTurn=4;assert.deepEqual(chooseTiles([a,b,c],1),[a]);assert.deepEqual(chooseTiles([a,b,c],0),[]);
});
test('mobile attention uses centre and touch column, excludes off-screen',()=>{
 const left={visible:true,order:0,rect:{top:250,bottom:550,height:300,left:0,width:180}};
 const right={visible:true,order:1,rect:{top:250,bottom:550,height:300,left:200,width:180}};
 assert.equal(chooseMobileFocus([left,right],800,320),right);
 assert.equal(chooseMobileFocus([left,right],800,60),left);
 assert.equal(chooseMobileFocus([{...left,visible:false}],800,60),null);
});
test('desktop preview stays inside viewport and respects width and height',()=>{
 const b=previewBounds({left:1150,top:600,width:250,height:330},1440,900);
 assert.ok(b.width<=576&&b.left>=12&&b.left+b.width<=1428&&b.top+b.width*4/3<=900);
});
test('all animation styles provide two valid keyframe sequences',()=>{
 for(const style of TRANSITIONS){const frames=transitionFrames(style);assert.equal(frames.length,2);assert.ok(frames.every(f=>f.length>=2));}
});
