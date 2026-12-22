import {test} from 'node:test';
import assert from 'node:assert/strict';
import {storageReady,storageRequest} from './storage.mjs';
const e={SUPABASE_URL:'https://sandboxtest.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fake'};
const p={sku:'book-1',brand:'wartasaya',currency:'USD',amount:'14.00',object_key:'wartasaya/book-1-'+'a'.repeat(64)+'.pdf'};
const pdfHeaders={'Content-Type':'application/pdf','Content-Length':'1234'};
test('private authenticated HEAD, no public or signed URL', async()=>{
 const r=await storageRequest(e,p,'HEAD',async (u,o)=>{
 assert.equal(u.origin,e.SUPABASE_URL);assert.equal(u.pathname,'/storage/v1/object/authenticated/warta-books-sandbox/'+p.object_key);
 assert.equal(o.headers.apikey,e.SUPABASE_SECRET_KEY);assert.equal(o.redirect,'error');assert.equal(o.method,'HEAD');
 return new Response(null,{headers:pdfHeaders});
 });assert(r?.ok);
});
test('article uses separate bucket and MYR fixed price',async()=>{
 const a={...p,sku:'article-123',brand:'mjmbr',currency:'MYR',amount:'15.00',object_key:'mjmbr/article-123-'+'b'.repeat(64)+'.pdf'};
 assert(await storageRequest(e,a,'GET',async(u,o)=>{assert(u.pathname.startsWith('/storage/v1/object/authenticated/mjmbr-articles-sandbox/'));assert.equal(o.method,'GET');return new Response('pdf',{headers:pdfHeaders});}));
});
test('refuse bad host, key, object path and method before request', async()=>{
 const no=()=>{throw Error('must not fetch')};
 assert(!storageReady({...e,SUPABASE_URL:'https://example.com'}));assert.equal(await storageRequest(e,{...p,object_key:'../secret'},'HEAD',no),null);
 assert.equal(await storageRequest({...e,SUPABASE_SECRET_KEY:'public'},p,'HEAD',no),null);
 assert.equal(await storageRequest(e,p,'DELETE',no),null);
});
test('non-PDF, oversized, missing, forbidden files all fail closed',async()=>{
 for(const [status,headers] of [[200,{'Content-Type':'text/html','Content-Length':'1234'}],[200,{'Content-Type':'application/pdf','Content-Length':'50000001'}],[200,{'Content-Type':'application/pdf'}],[404,pdfHeaders],[403,pdfHeaders]])assert.equal(await storageRequest(e,p,'HEAD',async()=>new Response(null,{status,headers})),null);
});
