import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const bundle=readFileSync(new URL('./worker.bundle.mjs',import.meta.url),'utf8');
const {autoMetadata,AUTO_BRANDS,autoTick}=await import('data:text/javascript;base64,'+Buffer.from(bundle+'\nexport {autoMetadata,AUTO_BRANDS,autoTick};').toString('base64'));
const [w,m]=AUTO_BRANDS;
const book={catalogNumber:22,title:'New approved book',plannedAccess:'paid',priceSource:'Publisher-confirmed USD price',currency:'USD',priceUsd:'7.50'};
test('book metadata enforces price and unique publisher-approved ID',()=>{
 assert.equal(autoMetadata(w,'book-22',[book]).amount,'7.50');
 for(const b of [{...book,priceSource:'estimated'},{...book,priceUsd:'0.00'},{...book,plannedAccess:'free'},{...book,currency:'MYR'}])assert.equal(autoMetadata(w,'book-22',[b]),null);
 assert.equal(autoMetadata(w,'book-22',[book,book]),null);
});
test('article requires editorial allowlist and fixed MYR price',()=>{
 const articles={'701':{title:'New article',path:'2027/1/'}};
 assert.equal(autoMetadata(m,'article-701',articles,['701']).amount,'15.00');
 assert.equal(autoMetadata(m,'article-701',articles,[]),null);
 assert.equal(autoMetadata(m,'article-701',{'701':{title:'New',path:'https://evil.example/'}},['701']),null);
});
test('scheduled intake verifies PDF and inserts only a new product',async()=>{
 const inserts=[],pdf=new TextEncoder().encode('%PDF-1.7\n%%EOF'),existing=new Set();
 const env={PAYMENTS_ENABLED:'live',PAYPAL_WEBHOOK_ID:'configured',PAYPAL_CLIENT_ID:'configured',PAYPAL_CLIENT_SECRET:'configured',PAYPAL_MERCHANT_ID:'configured',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test',DB:{prepare(sql){return {bind(...args){return {first:async()=>existing.has(args[0])?{sku:args[0]}:null,run:async()=>{inserts.push(args);existing.add(args[0]);return {meta:{changes:1}}}}}}}}};
 const request=async(url,opts={})=>{
  url=String(url);
  if(url.includes('object/list/warta'))return Response.json([{name:'book-22.pdf'}]);
  if(url.includes('object/list/mjmbr'))return Response.json([]);
  if(url==='https://wartasaya.com/assets/books.json')return Response.json([book]);
  if(url.endsWith('intake/book-22.pdf'))return new Response(pdf,{headers:{'Content-Type':'application/pdf','Content-Length':String(pdf.length)}});
  if(opts.method==='POST'&&url.includes('/object/warta-books-live/wartasaya/book-22-')){assert.equal(opts.headers['x-upsert'],'false');return Response.json({});}
  if(opts.method==='HEAD')return new Response(null,{headers:{'Content-Type':'application/pdf','Content-Length':String(pdf.length)}});
  throw Error('unexpected request');
 };
 await autoTick(env,request); await autoTick(env,request);
 assert.equal(inserts.length,1);assert.equal(inserts[0][0],'book-22');assert.match(inserts[0][6],/^wartasaya\/book-22-[a-f0-9]{64}\.pdf$/);
});
