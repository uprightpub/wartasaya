const validSku = s => typeof s === 'string' && /^(book|article)-[0-9]+$/.test(s);
const validPayPalId = s => typeof s === 'string' && /^[A-Z0-9]{10,32}$/.test(s);
const validProduct = p => p && validSku(p.sku) && (
  (p.brand === 'wartasaya' && p.sku.startsWith('book-') && p.currency === 'USD') ||
  (p.brand === 'mjmbr' && p.sku.startsWith('article-') && p.currency === 'MYR' && p.amount === '15.00')
) && /^[0-9]+\.[0-9]{2}$/.test(p.amount) && Number(p.amount) > 0;
const validObject = p => validProduct(p) && typeof p.object_key === 'string' &&
 p.object_key.startsWith(p.brand+'/'+p.sku+'-') &&
 /^[a-f0-9]{64}\.pdf$/.test(p.object_key.slice((p.brand+'/'+p.sku+'-').length));
const sameAmount = (x,p) => x?.currency_code === p.currency && x?.value === p.amount;
function verifyCapture(order,p,merchant) {
 const u=order?.purchase_units;
 if(order?.id!==p.paypal_id || order?.status!=='COMPLETED' || u?.length!==1) return null;
 const unit=u[0], c=unit.payments?.captures;
 if(unit.reference_id!==p.sku || unit.custom_id!==p.id || unit.payee?.merchant_id!==merchant ||
 !sameAmount(unit.amount,p) || c?.length!==1) return null;
 const cap=c[0];
 return validPayPalId(cap.id) && cap.status==='COMPLETED' && cap.final_capture===true && sameAmount(cap.amount,p) ? cap.id : null;
}
const verifyDownload = (cap,p) => cap?.id===p.capture_id && cap.status==='COMPLETED' && sameAmount(cap.amount,p);
const approvalLink = url => { try {const u=new URL(url); return u.origin==='https://www.paypal.com' && u.pathname==='/checkoutnow' && !u.username&&!u.password;} catch{return false;} };
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
// Server-only Supabase private Storage transport. Never exposes credentials or signed URLs.
function storageReady(e) {
 return /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(e.SUPABASE_URL || '') &&
 typeof e.SUPABASE_SECRET_KEY === 'string' && e.SUPABASE_SECRET_KEY.startsWith('sb_secret_');
}
async function storageRequest(e,p,method='HEAD',request=fetch) {
 if(!storageReady(e)||!validObject(p)||!['GET','HEAD'].includes(method))return null;
 const bucket=p.brand==='wartasaya'?'warta-books-live':'mjmbr-articles-live';
 const key=p.object_key.split('/').map(encodeURIComponent).join('/');
 const url=new URL('/storage/v1/object/authenticated/'+bucket+'/'+key,e.SUPABASE_URL);
 const r=await request(url,{method,headers:{apikey:e.SUPABASE_SECRET_KEY},redirect:'error',cache:'no-store'});
 if(!r.ok||!/^application\/pdf(?:;|$)/i.test(r.headers.get('Content-Type')||'')){
  await r.body?.cancel();return null;
 }
 const length=Number(r.headers.get('Content-Length'));
 if(!Number.isSafeInteger(length)||length<=0||length>50_000_000){await r.body?.cancel();return null;}
 return r;
}
const API='https://api-m.paypal.com', TTL=86400;
const now=()=>Math.floor(Date.now()/1000);
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://www.paypal.com; base-uri 'none'; frame-ancestors 'none'; script-src 'self'"};
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page=(title,body,status=200,extra={})=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>'+escape(title)+'</title><style>body{font:17px system-ui;max-width:640px;margin:4rem auto;padding:1rem;color:#16343a;background:#faf8f3}main{background:white;border:1px solid #ddd;padding:2rem;border-radius:12px}button,a.button{background:#174b50;color:white;padding:12px 18px;border:0;border-radius:6px;text-decoration:none;font:inherit;cursor:pointer;display:inline-block}small{color:#555}</style><main><small>Secure PayPal checkout</small><h1>'+escape(title)+'</h1>'+body+'</main></html>',{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8',...extra}});
const blocked=()=>page('Checkout unavailable','<p>PDF delivery is not enabled for this item.</p>',503);
const query=(e,sql,...args)=>e.DB.prepare(sql).bind(...args);
const ready=e=>e.PAYMENTS_ENABLED==='live' && e.PAYPAL_WEBHOOK_ID && e.PAYPAL_CLIENT_ID && e.PAYPAL_CLIENT_SECRET && e.PAYPAL_MERCHANT_ID && e.DB && storageReady(e);
const cookie=(req)=>req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-ws_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const setCookie=s=>'__Host-ws_session='+s+'; Path=/; Max-Age='+TTL+'; Secure; HttpOnly; SameSite=Lax';
async function access(e) {
 const r=await fetch(API+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+btoa(e.PAYPAL_CLIENT_ID+':'+e.PAYPAL_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
 if(!r.ok)throw Error('OAuth'); const j=await r.json(); if(!j.access_token)throw Error('OAuth'); return j.access_token;
}
async function paypal(e,path,method='GET',body,id) {
 const r=await fetch(API+path,{method,headers:{Authorization:'Bearer '+await access(e),'Content-Type':'application/json',...(id?{'PayPal-Request-Id':id}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 if(!r.ok){const error=new Error('PayPal request failed');const details=await r.json().catch(()=>null);Object.assign(error,{issue:details?.details?.[0]?.issue});throw error;} return r.json();
}
async function product(e,sku){return validSku(sku)&&!sku.endsWith('-999999')?query(e,'SELECT * FROM products WHERE sku=?',sku).first():null;}
async function order(e,req,id){
 const s=cookie(req); if(!s||!validPayPalId(id)) return null;
 const p=await query(e,'SELECT * FROM orders WHERE paypal_id=? AND session_hash=? AND expires>?',id,await hash(s),now()).first();
 return validObject(p)?p:null;
}
async function create(e,req,u){
 const origin=req.headers.get('Origin'),s0=cookie(req),form=await req.formData();
 if((origin&&origin!=='null'&&origin!==u.origin)||!s0||form.get('csrf')!==await hash(s0))return page('Invalid request','',403);
 const sku=form.get('sku'),p=await product(e,sku);
 if(!p?.enabled||!validObject(p)||!await storageRequest(e,p))return blocked();
 const s=cookie(req)||randomToken(),id=crypto.randomUUID();
 await query(e,'INSERT INTO orders(id,session_hash,sku,brand,title,currency,amount,object_key,expires) VALUES(?,?,?,?,?,?,?,?,?)',id,await hash(s),p.sku,p.brand,p.title,p.currency,p.amount,p.object_key,now()+TTL).run();
 const o=await paypal(e,'/v2/checkout/orders','POST',{intent:'CAPTURE',purchase_units:[{reference_id:p.sku,custom_id:id,description:p.title.slice(0,120),amount:{currency_code:p.currency,value:p.amount},payee:{merchant_id:e.PAYPAL_MERCHANT_ID}}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:u.origin+'/return',cancel_url:u.origin+'/cancel'}}}},id);
 const link=o.links?.find(x=>['approve','payer-action'].includes(x.rel))?.href;
 if(!validPayPalId(o.id)||!approvalLink(link))throw Error('Invalid approval');
 await query(e,'UPDATE orders SET paypal_id=?,state=? WHERE id=?',o.id,'created',id).run();
 return new Response(null,{status:303,headers:{...headers,Location:link,'Set-Cookie':setCookie(s)}});
}
async function capture(e,req,u){
 const p=await order(e,req,u.searchParams.get('token')); if(!p)return page('Order not found','<p>Use the original checkout browser.</p>',403);
 const path='/v2/checkout/orders/'+p.paypal_id;
 let o=await paypal(e,path),declined=p.state==='declined';
 if(o.status==='APPROVED'&&!declined) {
  if(!await storageRequest(e,p))return blocked();
  try {await paypal(e,path+'/capture','POST',{},p.id.replaceAll('-','')+'-cap');} catch (error) { declined=error.issue==='INSTRUMENT_DECLINED'; /* reconcile via GET */ }
  o=await paypal(e,path);
 }
 if(o.status==='APPROVED'&&declined){await query(e,"UPDATE orders SET state='declined' WHERE id=? AND state<>'paid'",p.id).run();return page('Payment method declined','<p>PayPal did not complete the payment. No PDF has been released. Start a new checkout with a different payment method.</p><a class="button" href="/checkout?sku='+p.sku+'">Try another payment method</a>',402);}
 if(o.status==='APPROVED')return page('Payment approval received','<p>PayPal has approved your order, but capture is not yet confirmed. Please wait a minute, then retry verification. Do not make another purchase.</p><a class="button" href="/return?token='+p.paypal_id+'">Retry verification</a>',409,{'Retry-After':'60'});
 const cap=verifyCapture(o,p,e.PAYPAL_MERCHANT_ID);
 if(!cap)return page('Payment not verified','<p>No PDF has been released. If payment was made, contact support.</p>',409);
 await query(e,'UPDATE orders SET capture_id=?,state=?,expires=? WHERE id=?',cap,'paid',now()+TTL,p.id).run();
 return page('Payment verified','<p>'+escape(p.title)+'</p><p>Your PDF download should start automatically.</p><a class="button" id="pdf" href="/download?token='+p.paypal_id+'">Download PDF</a><script src="/auto.js"></script>',200,{'Set-Cookie':setCookie(cookie(req))});
}
async function download(e,req,u){
 const p=await order(e,req,u.searchParams.get('token'));
 if(p?.state!=='paid'||!validPayPalId(p.capture_id))return page('Download unavailable','<p>A verified payment is required.</p>',403);
 const c=await paypal(e,'/v2/payments/captures/'+p.capture_id);
 if(!verifyDownload(c,p))return page('Download unavailable','<p>The payment is no longer valid.</p>',403);
 const file=await storageRequest(e,p,'GET');
 if(!file)return page('File unavailable','<p>Contact support with your order reference.</p>',503);
 return new Response(file.body,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+p.sku+'.pdf"'}});
}
async function webhook(e,req){
 const raw=await req.text();if(raw.length>1000000)return new Response(null,{status:413});
 const event=JSON.parse(raw),keys=['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'];
 const verification={webhook_id:e.PAYPAL_WEBHOOK_ID,webhook_event:event};
 for(const key of keys){const value=req.headers.get('paypal-'+key);if(!value)return new Response(null,{status:400});verification[key.replaceAll('-','_')]=value;}
 const v=await paypal(e,'/v1/notifications/verify-webhook-signature','POST',verification);if(v.verification_status!=='SUCCESS')return new Response(null,{status:403});
 const resource=event.resource,kind=event.event_type;
 if(kind==='PAYMENT.CAPTURE.COMPLETED'){
  const id=resource?.supplementary_data?.related_ids?.order_id;
  if(!validPayPalId(id))return new Response(null,{status:204});
  const p=await query(e,'SELECT * FROM orders WHERE paypal_id=?',id).first();
  if(p && validObject(p)){
   const o=await paypal(e,'/v2/checkout/orders/'+id);
   const cap=verifyCapture(o,p,e.PAYPAL_MERCHANT_ID);
   if(cap && cap===resource.id)await query(e,"UPDATE orders SET capture_id=?,state='paid',expires=MAX(expires,?) WHERE id=? AND state NOT IN ('refunded','reversed')",cap,now()+TTL,p.id).run();
  }
 }else if(['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(kind)){
  const id=resource?.supplementary_data?.related_ids?.capture_id || (kind==='PAYMENT.CAPTURE.REVERSED'?resource?.id:null);
  if(validPayPalId(id)){
   const p=await query(e,'SELECT * FROM orders WHERE capture_id=?',id).first();
   if(p){const c=await paypal(e,'/v2/payments/captures/'+id);if(!verifyDownload(c,p))await query(e,'UPDATE orders SET state=? WHERE id=?',kind.endsWith('REFUNDED')?'refunded':'reversed',p.id).run();}
  }
 }
 return new Response(null,{status:204});
}
export default {async scheduled(controller,e,ctx){ctx.waitUntil(autoTick(e));},async fetch(req,e){
 try{
 const u=new URL(req.url);
 if(req.method==='GET'&&u.pathname==='/auto.js')return new Response("document.getElementById('pdf')?.click();",{headers:{...headers,'Content-Type':'application/javascript'}});
 if(!ready(e))return blocked();
 if(req.method==='GET'&&u.pathname==='/checkout'){
  const p=await product(e,u.searchParams.get('sku')); if(!p?.enabled||!validObject(p)||!await storageRequest(e,p))return blocked();
  const session=cookie(req)||randomToken(),csrf=await hash(session);
  return page('Secure PDF checkout','<p>'+escape(p.title)+'</p><h2>'+p.currency+' '+p.amount+'</h2><form method="post" action="/create"><input type="hidden" name="sku" value="'+p.sku+'"><input type="hidden" name="csrf" value="'+csrf+'"><button>Pay with PayPal</button></form>',200,{'Set-Cookie':setCookie(session)});
 }
 if(req.method==='POST'&&u.pathname==='/webhook')return await webhook(e,req);
 if(req.method==='POST'&&u.pathname==='/create')return await create(e,req,u);
 if(req.method==='GET'&&u.pathname==='/return')return await capture(e,req,u);
 if(req.method==='GET'&&u.pathname==='/download')return await download(e,req,u);
 if(req.method==='GET'&&u.pathname==='/cancel')return page('Checkout cancelled','<p>No PDF was released.</p>');
 return page('Not found','',404);
 }catch{return page('Temporarily unavailable','<p>Retry later. If charged, contact support.</p>',503);}
}};

// Tick only from a trusted Cron Trigger. No public intake or admin route.
const AUTO_BRANDS = [
 {brand:'wartasaya', bucket:'warta-books-live', prefix:'book', currency:'USD'},
 {brand:'mjmbr', bucket:'mjmbr-articles-live', prefix:'article', currency:'MYR'}
];
function autoMetadata(config, sku, catalog, allowed) {
 const id=sku.split('-')[1];
 if (!/^[1-9][0-9]{0,9}$/.test(id)||id==='999999')return null;
 let title,amount,path;
 if(config.brand==='wartasaya'){
  if(!Array.isArray(catalog))return null;
  const rows=catalog.filter(b=>String(b.catalogNumber)===id);
  if(rows.length!==1)return null;
  const b=rows[0];
  if(b.plannedAccess!=='paid'||b.priceSource!=='Publisher-confirmed USD price'||b.currency!=='USD')return null;
  title=b.title;amount=b.priceUsd;path='catalog/'+id+'/';
 }else{
  if(!Array.isArray(allowed)||!allowed.some(x=>String(x)===id)||!Object.hasOwn(catalog,id))return null;
  const a=catalog[id];
  title=a.title;amount='15.00';path=a.path;
  if(!/^20[0-9]{2}\/[1-9][0-9]*\/$/.test(path||''))return null;
 }
 if(typeof title!=='string'||!title.trim()||title.length>2000||typeof amount!=='string'||!/^\d{1,6}\.\d{2}$/.test(amount)||Number(amount)<=0)return null;
 return {sku,brand:config.brand,title:title.trim(),currency:config.currency,amount,url:'https://'+(config.brand==='wartasaya'?'wartasaya.com':'mjmbr.my')+'/'+path};
}
async function autoJson(url,request=fetch,options={}){
 const r=await request(url,{...options,redirect:'error',cache:'no-store'});
 if(!r.ok)throw Error('auto JSON request failed');
 const raw=await r.text();
 if(raw.length>3_000_000)throw Error('auto catalog too large');
 return JSON.parse(raw);
}
async function autoTick(e,request=fetch){
 if(!ready(e))return;
 for(const config of AUTO_BRANDS){
  try{
   const base=e.SUPABASE_URL.replace(/\/$/,'')+'/storage/v1/';
   const h={apikey:e.SUPABASE_SECRET_KEY};
   // Only process files in the authenticated publisher intake directory.
   const files=await autoJson(base+'object/list/'+config.bucket,request,{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({prefix:'intake',limit:100,offset:0,sortBy:{column:'created_at',order:'desc'}})});
   if(!Array.isArray(files))continue;
   let catalog,allowed;
   for(const f of files){
    const pattern=new RegExp('^('+config.prefix+'-[1-9][0-9]{0,9})\\.pdf$');
    const m=pattern.exec(f.name||'');
    if(!m||m[1].endsWith('-999999'))continue;
    const sku=m[1];
    if(await product(e,sku))continue; // never edit or reactivate an existing item
    if(!catalog){
     if(config.brand==='wartasaya')catalog=await autoJson('https://wartasaya.com/assets/books.json',request);
     else{
      allowed=await autoJson('https://mjmbr.my/assets/paid-pdf-articles.json',request);
      catalog=await autoJson('https://mjmbr.my/assets/article-catalog.json',request);
     }
    }
    const p=autoMetadata(config,sku,catalog,allowed);
    if(!p)continue;
    const privateBase=base+'object/authenticated/'+config.bucket+'/';
    const intake=await request(privateBase+'intake/'+f.name,{headers:h,redirect:'error',cache:'no-store'});
    const size=Number(intake.headers.get('Content-Length'));
    if(!intake.ok||!/^application\/pdf(?:;|$)/i.test(intake.headers.get('Content-Type')||'')||!Number.isSafeInteger(size)||size<=0||size>50_000_000){await intake.body?.cancel();continue;}
    const data=await intake.arrayBuffer();
    if(data.byteLength!==size||new TextDecoder().decode(data.slice(0,5))!=='%PDF-')continue;
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
    p.object_key=config.brand+'/'+sku+'-'+digest+'.pdf';
    // Upload immutable copy, never overwrite a registered edition.
    const up=await request(base+'object/'+config.bucket+'/'+p.object_key,{method:'POST',headers:{...h,'Content-Type':'application/pdf','x-upsert':'false'},body:data,redirect:'error'});
    await up.body?.cancel();
    if(!up.ok){
      if(![400,409].includes(up.status))continue;
      const existing=await storageRequest(e,p,'GET',request);
      if(!existing)continue;
      const bytes=await existing.arrayBuffer();
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if(actual!==digest)continue;
    }
    const verified=await storageRequest(e,p,'HEAD',request);
    if(!verified||Number(verified.headers.get('Content-Length'))!==size)continue;
    const result=await query(e,'INSERT OR IGNORE INTO products(sku,brand,title,currency,amount,url,object_key,enabled) VALUES (?,?,?,?,?,?,?,1)',p.sku,p.brand,p.title,p.currency,p.amount,p.url,p.object_key).run();
    console.log('Auto publish',sku,result.meta?.changes||0);
    break; // limit processing to one new item per brand each tick
   }
  }catch{console.error('Auto publish failed',config.brand);}
 }
}
