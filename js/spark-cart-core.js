// Spark cart: client-owned requests, never authoritative stock or prices.
export const BUSINESS_WHATSAPP='919657866233';
export const MAX_CART_LINES=30;
const LINE=/^[a-z][a-z0-9-]{0,59}[|]colour-([1-9]|10)[|](S|M|L|XL|XXL)[|]([1-9]|[1-9][0-9])[|][^|\r\n]{1,100}$/;
export const key=l=>[l.id,l.variantId,l.size].join('|');
export function encodeLine(l){
  if(!l||!Number.isInteger(l.quantity)||typeof l.color!=='string'||!l.color.trim())throw Error('Invalid cart item.');
  const s=[l.id,l.variantId,l.size,l.quantity,l.color].join('|');
  if(!LINE.test(s))throw Error('Invalid product, colour, size or quantity.');
  return s;
}
export function decodeLine(s){
  if(typeof s!=='string'||!LINE.test(s))throw Error('Invalid cart item.');
  const [id,variantId,size,q,color]=s.split('|');
  return {id,variantId,size,quantity:Number(q),color};
}
export function encodeItems(items){
  if(!Array.isArray(items)||items.length>MAX_CART_LINES)throw Error('A bag can contain up to 30 distinct product options.');
  const seen=new Set();
  return items.map(l=>{const s=encodeLine(l),k=key(l);if(seen.has(k))throw Error('Duplicate cart option.');seen.add(k);return s;});
}
export function decodeItems(items){
  if(!Array.isArray(items)||items.length>MAX_CART_LINES)throw Error('Invalid shopping bag.');
  const decoded=items.map(decodeLine);encodeItems(decoded);return decoded;
}
export function mutateItems(items,action,input){
  const lines=decodeItems(encodeItems(items)),line=decodeLine(encodeLine(input)),i=lines.findIndex(l=>key(l)===key(line));
  if(i>=0&&lines[i].color!==line.color)throw Error('Colour changed. Remove the old item first.');
  if(action==='remove'){if(i<0)throw Error('Your bag changed. Refresh and try again.');lines.splice(i,1);}
  else if(action==='set'){if(i<0)throw Error('Your bag changed. Refresh and try again.');lines[i]=line;}
  else if(action==='add'){if(i<0)lines.push(line);else lines[i]={...line,quantity:lines[i].quantity+line.quantity};}
  else throw Error('Invalid cart action.');
  return decodeItems(encodeItems(lines));
}
export function whatsappUrl(items){
  encodeItems(items);
  if(!items.length)throw Error('Your bag is empty.');
  const text=['Hello Trendzzz Corridor,','I would like to place an order.',...items.map((l,i)=>[
    'Product '+(i+1)+': '+String(l.name||l.id).replace(/[\r\n]+/g,' '),
    'Product ID: '+l.id,'Colour: '+l.color,'Size: '+l.size,'Quantity: '+l.quantity
  ].join('\n')),'Total pieces: '+items.reduce((n,l)=>n+l.quantity,0),'Please confirm availability, final price and delivery details.'].join('\n\n');
  return 'https://wa.me/'+BUSINESS_WHATSAPP+'?text='+encodeURIComponent(text);
}
