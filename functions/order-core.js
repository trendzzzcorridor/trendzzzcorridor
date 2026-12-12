import {normalizeInventoryProduct,variantFor,skuQuantity,pricingFor,overrideKey,remainingRecordMatches,validRemainingQuantity} from './inventory.js';
export const COL={carts:'devCarts',orders:'devOrders',inventory:'devInventory',availability:'devSkuAvailability',remaining:'devSkuRemaining',settings:'devStoreConfig'};
export const MAX_LINES=30;
export const SIZE=['S','M','L','XL','XXL'];
export const emptyCart=uid=>({uid,revision:'empty',version:0,items:[],itemCount:0,subtotalPaise:0});
export function lineKey(item){return overrideKey(item.id,item.variantId,item.size);}
export function validateLine(item){
  if(!item||typeof item.id!=='string'||!/^[a-z][a-z0-9-]{0,59}$/.test(item.id)||typeof item.variantId!=='string'||!/^colour-([1-9]|10)$/.test(item.variantId)||!SIZE.includes(item.size)||typeof item.color!=='string'||!item.color.trim()||item.color.length>100||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99)throw Error('Invalid product, colour, size or quantity.');
  return {id:item.id,variantId:item.variantId,color:item.color,size:item.size,quantity:item.quantity};
}
export function cleanLines(items){
  if(!Array.isArray(items)||items.length>MAX_LINES)throw Error('A bag can contain up to 30 distinct product options.');
  const seen=new Set();
  return items.map(item=>{const line=validateLine(item),key=lineKey(line);if(seen.has(key))throw Error('Duplicate product option. Refresh your bag.');seen.add(key);return line;});
}
export function mutateLines(items,action,input){
  const lines=cleanLines(items),line=validateLine(input),key=lineKey(line),idx=lines.findIndex(x=>lineKey(x)===key);
  if(idx>=0&&lines[idx].color!==line.color)throw Error('Colour has changed. Remove the outdated item first.');
  if(action==='remove'){if(idx<0)throw Error('Your bag has changed. Refresh and try again.');lines.splice(idx,1);}
  else if(action==='set'){if(idx<0)throw Error('Your bag has changed. Refresh and try again.');lines[idx]=line;}
  else if(action==='add'){if(idx>=0)lines[idx]={...line,quantity:lines[idx].quantity+line.quantity};else lines.push(line);}
  else throw Error('Unknown bag action.');
  return cleanLines(lines);
}
export function rawVariant(catalogue,line){
  const matches=catalogue.filter(p=>p.id===line.id);
  const p=matches.length===1?matches[0]:null,v=variantFor(p,line.variantId);
  if(!p||p.catalogueStatus!=='ACTIVE'||p.inventorySchemaVersion!==1||p.pricingSchemaVersion!==1||!v||v.name!==line.color||!Object.hasOwn(v.stockBySize||{},line.size))throw Error('A selected product option is no longer available.');
  return {p,v,physical:v.stockBySize[line.size]};
}
export function quoteLine(catalogue,line,master,overrides,remaining,{checkStock=true}={}){
  const {p}=rawVariant(catalogue,line);
  const normalized=normalizeInventoryProduct(p,master.get(p.id)?.status,overrides,true,remaining);
  const v=variantFor(normalized,line.variantId),price=pricingFor(normalized,line.variantId);
  if(!v||!price)throw Error('Product information is unavailable.');
  const available=skuQuantity(normalized,line.variantId,line.size);
  if(checkStock&&available<line.quantity)throw Error(p.name+' / '+line.color+' / '+line.size+' has only '+available+' available.');
  const unitPaise=Math.round(price.price*100),linePaise=unitPaise*line.quantity;
  if(!Number.isSafeInteger(unitPaise)||unitPaise<=0||!Number.isSafeInteger(linePaise))throw Error('Invalid catalogue price.');
  return {...line,name:p.name,unitPaise,linePaise,available};
}
export function totalPaise(lines){const n=lines.reduce((a,l)=>a+l.linePaise,0);if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid total.');return n;}
export function nextStatuses(order){
  const graph={PENDING:['CONFIRMED','CANCELLED'],CONFIRMED:['AWAITING_PAYMENT','PAID','PACKED','CANCELLED'],AWAITING_PAYMENT:['PAID','PACKED','CANCELLED'],PAID:['PACKED','CANCELLED'],PACKED:['SHIPPED','CANCELLED'],SHIPPED:['DELIVERED'],DELIVERED:[],CANCELLED:[]};
  return graph[order.status]||[];
}
export function stockEffect(order,next){
  if(!nextStatuses(order).includes(next))throw Error('This order status has changed or the action is not allowed.');
  if(next==='CONFIRMED'){if(order.stockState!=='NONE')throw Error('Stock already processed.');return -1;}
  if(next==='CANCELLED'&&order.stockState==='DEDUCTED')return 1;
  if(order.status!=='PENDING'&&order.stockState!=='DEDUCTED')throw Error('Unexpected order stock state.');
  if(order.status==='PENDING'&&order.stockState!=='NONE')throw Error('Unexpected pending stock state.');
  return 0;
}
export function stockChange(catalogue,line,master,overrides,remaining,effect,updatedAt){
  const {p,v,physical}=rawVariant(catalogue,line),key=lineKey(line),record=remaining.get(key);
  if(!Number.isSafeInteger(physical)||physical<0)throw Error('Physical stock limit is invalid.');
  if(record&&!remainingRecordMatches(record,p,v,line.size))throw Error('Stock identity has changed. Review inventory first.');
  if(effect===-1)quoteLine(catalogue,line,master,overrides,remaining);
  if(effect===1&&!record)throw Error('Cannot restore missing stock record. Review inventory first.');
  const current=record?record.remainingQuantity:physical;
  // A changed physical ceiling must not silently discard a cancelled quantity.
  const next=(effect===-1?Math.min(current,physical):current)+effect*line.quantity;
  if(!validRemainingQuantity(next,physical))throw Error('Stock restoration exceeds the current physical ceiling. Review stock in Google Sheets and the dashboard before cancelling.');
  return {key,data:{productId:p.id,variantId:v.id,colour:v.name,size:line.size,remainingQuantity:next,physicalCeiling:physical,updatedAt}};
}
export function whatsappNumber(value){const raw=String(value??'').trim();if(!/^\+?[1-9][0-9\s()-]*$/.test(raw))throw Error('Enter WhatsApp number with country code.');const n=raw.replace(/[+\s()-]/g,'');if(!/^[1-9]\d{7,14}$/.test(n))throw Error('Enter WhatsApp number with country code.');return n;}
export function customerWhatsappNumber(value){let n=String(value??'').replace(/[+\s()-]/g,'');if(/^[6-9]\d{9}$/.test(n))n='91'+n;return whatsappNumber(n);}
export function whatsappMessage(order){
  return ['Hello Trendzzz Corridor,','I would like to confirm my order.','Order ID: '+order.orderId,...order.items.map((l,i)=>['Product '+(i+1)+': '+l.name,'Colour: '+l.color,'Size: '+l.size,'Quantity: '+l.quantity].join('\n')),'Total pieces: '+order.items.reduce((n,l)=>n+l.quantity,0),'Name: '+order.customer.name,'Please confirm my order and delivery charges.'].join('\n\n');
}
export function whatsappUrl(number,message){return 'https://wa.me/'+whatsappNumber(number)+'?text='+encodeURIComponent(message);}
export function cleanAddress(a){
  const field=(key,min,max)=>{const v=typeof a?.[key]==='string'?a[key].trim():'';if(v.length<min||v.length>max)throw Error('Enter a valid '+key+'.');return v;};
  const address={street:field('street',5,200),landmark:field('landmark',0,100),city:field('city',2,80),state:field('state',2,80),pin:field('pin',6,6),country:'India'};
  if(!/^[1-9]\d{5}$/.test(address.pin))throw Error('Enter a valid 6-digit PIN code.');
  return address;
}
