import {encodeItems,decodeItems,key} from './spark-cart-core.js';
export const ORDER_STATUSES=['CONFIRMED','PACKED','SHIPPED','DELIVERED','CANCELLED'];
export const statusLabel=s=>({CONFIRMED:'Confirmed',PACKED:'Packed',SHIPPED:'Shipped',DELIVERED:'Delivered',CANCELLED:'Cancelled'})[s]||'Unknown';
export function orderItems(lines,products){
  const clean=decodeItems(encodeItems(lines));
  if(!clean.length)throw Error('Select at least one product.');
  return clean.map(l=>{
    const p=products.get(l.id),v=p?.colorVariants?.find(x=>x.id===l.variantId);
    if(!p||!v||v.name!==l.color||!Object.hasOwn(v.stockBySize||{},l.size))throw Error('Product option no longer matches the catalogue: '+l.id+'. Review the selection.');
    const name=String(p.name||l.id).replace(/[|\r\n]/g,' ').trim().slice(0,160);
    return { ...l,name:name||l.id };
  });
}
export function encodeOrderItems(items){
  const lines=encodeItems(items);
  if(!lines.length)throw Error('Order is empty.');
  return lines.map((line,i)=>{
    const name=items[i].name;
    if(typeof name!=='string'||!name.trim()||name.length>160||/[|\r\n]/.test(name))throw Error('Invalid product name.');
    return line+'|'+name;
  });
}
export function decodeOrderItems(items){
  if(!Array.isArray(items)||!items.length||items.some(s=>typeof s!=='string'||s.split('|').length!==6))throw Error('Invalid order items.');
  const names=items.map(s=>s.slice(s.lastIndexOf('|')+1));
  const lines=decodeItems(items.map(s=>s.slice(0,s.lastIndexOf('|'))));
  const result=lines.map((l,i)=>({...l,name:names[i]}));encodeOrderItems(result);return result;
}
export function removeConfirmedItems(bag,ordered){
  const current=decodeItems(encodeItems(bag));
  const selected=new Map(decodeItems(encodeItems(ordered)).map(l=>[key(l),l]));
  return current.flatMap(l=>{
    const match=selected.get(key(l));
    const quantity=match&&match.color===l.color?Math.max(0,l.quantity-match.quantity):l.quantity;
    return quantity?[{...l,quantity}]:[];
  });
}
export function removeBagLine(items,lineKey){
  const clean=decodeItems(encodeItems(items));
  if(!clean.some(l=>key(l)===lineKey))throw Error('This bag item has changed.');
  return clean.filter(l=>key(l)!==lineKey);
}
export function validStatus(status){if(!ORDER_STATUSES.includes(status))throw Error('Invalid order status.');return status;}
