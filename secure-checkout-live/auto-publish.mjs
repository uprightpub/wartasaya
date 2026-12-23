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
