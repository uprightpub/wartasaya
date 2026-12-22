// Server-only Supabase private Storage transport. Never exposes credentials or signed URLs.
import {validObject} from './security.mjs';
export function storageReady(e) {
 return /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(e.SUPABASE_URL || '') &&
 typeof e.SUPABASE_SECRET_KEY === 'string' && e.SUPABASE_SECRET_KEY.startsWith('sb_secret_');
}
export async function storageRequest(e,p,method='HEAD',request=fetch) {
 if(!storageReady(e)||!validObject(p)||!['GET','HEAD'].includes(method))return null;
 const bucket=p.brand==='wartasaya'?'warta-books-sandbox':'mjmbr-articles-sandbox';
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
