export const validSku = s => typeof s === 'string' && /^(book|article)-[0-9]+$/.test(s);
export const validPayPalId = s => typeof s === 'string' && /^[A-Z0-9]{10,32}$/.test(s);
export const validProduct = p => p && validSku(p.sku) && (
  (p.brand === 'wartasaya' && p.sku.startsWith('book-') && p.currency === 'USD') ||
  (p.brand === 'mjmbr' && p.sku.startsWith('article-') && p.currency === 'MYR' && p.amount === '15.00')
) && /^[0-9]+\.[0-9]{2}$/.test(p.amount) && Number(p.amount) > 0;
export const validObject = p => validProduct(p) && typeof p.object_key === 'string' &&
 p.object_key.startsWith(p.brand+'/'+p.sku+'-') &&
 /^[a-f0-9]{64}\.pdf$/.test(p.object_key.slice((p.brand+'/'+p.sku+'-').length));
export const sameAmount = (x,p) => x?.currency_code === p.currency && x?.value === p.amount;
export function verifyCapture(order,p,merchant) {
 const u=order?.purchase_units;
 if(order?.id!==p.paypal_id || order?.status!=='COMPLETED' || u?.length!==1) return null;
 const unit=u[0], c=unit.payments?.captures;
 if(unit.reference_id!==p.sku || unit.custom_id!==p.id || unit.payee?.merchant_id!==merchant ||
 !sameAmount(unit.amount,p) || c?.length!==1) return null;
 const cap=c[0];
 return validPayPalId(cap.id) && cap.status==='COMPLETED' && cap.final_capture===true && sameAmount(cap.amount,p) ? cap.id : null;
}
export const verifyDownload = (cap,p) => cap?.id===p.capture_id && cap.status==='COMPLETED' && sameAmount(cap.amount,p);
export const approvalLink = url => { try {const u=new URL(url); return u.origin==='https://www.sandbox.paypal.com' && u.pathname==='/checkoutnow' && !u.username&&!u.password;} catch{return false;} };
export const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export const hash = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
