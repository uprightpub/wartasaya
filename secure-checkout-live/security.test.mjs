import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {validObject,verifyCapture,verifyDownload,approvalLink} from './security.mjs';
import worker from './worker.bundle.mjs';
const article={id:'local-id',sku:'article-123',brand:'mjmbr',currency:'MYR',amount:'15.00',paypal_id:'ORDER123456789012',capture_id:'CAPTURE1234567890',object_key:'mjmbr/article-123-'+'a'.repeat(64)+'.pdf'};
const book={...article,sku:'book-1',brand:'wartasaya',currency:'USD',amount:'14.00',object_key:'wartasaya/book-1-'+'b'.repeat(64)+'.pdf'};
const merchant='MERCHANT12345';
function completed(p){const amount={currency_code:p.currency,value:p.amount}; return {id:p.paypal_id,status:'COMPLETED',purchase_units:[{reference_id:p.sku,custom_id:p.id,payee:{merchant_id:merchant},amount,payments:{captures:[{id:p.capture_id,status:'COMPLETED',final_capture:true,amount}]}}]};}
test('catalog: 21 USD, 145 MYR; all disabled, unique SKU',()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./seed.sql',import.meta.url),'utf8'));
 assert.equal(db.prepare('SELECT count(*) n FROM products WHERE brand=? AND currency=?').get('wartasaya','USD').n,21);
 assert.equal(db.prepare('SELECT count(*) n FROM products WHERE brand=? AND currency=? AND amount=?').get('mjmbr','MYR','15.00').n,145);
 assert.equal(db.prepare('SELECT count(*) n FROM products WHERE enabled=1').get().n,0);
});
for(const p of [article,book]){
 test('valid completed '+p.currency,()=>assert.equal(verifyCapture(completed(p),p,merchant),p.capture_id));
 test('wrong currency/amount/merchant/pending/other order rejected '+p.currency,()=>{
  for(const mutate of [o=>o.purchase_units[0].amount={currency_code:'EUR',value:p.amount},o=>o.purchase_units[0].payments.captures[0].amount={currency_code:p.currency,value:'0.01'},o=>o.purchase_units[0].payee.merchant_id='OTHER',o=>o.purchase_units[0].payments.captures[0].status='PENDING',o=>o.id='OTHER1234567890',o=>o.purchase_units[0].custom_id='wrong',o=>o.purchase_units[0].payments.captures[0].final_capture=false,o=>o.status='APPROVED']){
   const o=completed(p);mutate(o);assert.equal(verifyCapture(o,p,merchant),null);
  }
 });
 test('file key locked to SKU '+p.currency,()=>{assert.equal(validObject(p),true);assert.equal(validObject({...p,object_key:'other.pdf'}),false);});
 test('refund stops subsequent access '+p.currency,()=>{const cap=completed(p).purchase_units[0].payments.captures[0];assert(verifyDownload(cap,p));assert(!verifyDownload({...cap,status:'REFUNDED'},p));});
}
test('only live checkout redirect',()=>{assert(approvalLink('https://www.paypal.com/checkoutnow?token=123'));assert(!approvalLink('https://www.sandbox.paypal.com/checkoutnow'));assert(!approvalLink('https://www.sandbox.paypal.com.evil.test/checkoutnow'));});
test('global disabled gate',async()=>assert.equal((await worker.fetch(new Request('https://checkout.test/checkout?sku=book-1'),{})).status,503));
test('download without browser cookie rejected',async()=>{const e={PAYMENTS_ENABLED:'live',PAYPAL_WEBHOOK_ID:'fake',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_MERCHANT_ID:merchant,DB:{},SUPABASE_URL:'https://sandboxtest.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fake'};assert.equal((await worker.fetch(new Request('https://checkout.test/download?token=ORDER123456789012'),e)).status,403);});
test('live worker refuses sandbox flag and incomplete live credentials',async()=>{
 const e={PAYMENTS_ENABLED:'sandbox',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_MERCHANT_ID:merchant,DB:{},SUPABASE_URL:'https://sandboxtest.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fake'};
 assert.equal((await worker.fetch(new Request('https://checkout.test/checkout?sku=book-1'),e)).status,503);
 assert.equal((await worker.fetch(new Request('https://checkout.test/checkout?sku=book-1'),{...e,PAYMENTS_ENABLED:'live'})).status,503);
});
test('unsigned payment webhook is refused without database access',async()=>{
 const e={PAYMENTS_ENABLED:'live',PAYPAL_WEBHOOK_ID:'fake',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_MERCHANT_ID:merchant,DB:{},SUPABASE_URL:'https://sandboxtest.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fake'};
 const req=new Request('https://checkout.test/webhook',{method:'POST',body:JSON.stringify({event_type:'PAYMENT.CAPTURE.COMPLETED'})});
 assert.equal((await worker.fetch(req,e)).status,400);
});
test('test SKU cannot be purchased on live worker',async()=>{
 const e={PAYMENTS_ENABLED:'live',PAYPAL_WEBHOOK_ID:'fake',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_MERCHANT_ID:merchant,DB:{},SUPABASE_URL:'https://sandboxtest.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fake'};
 assert.equal((await worker.fetch(new Request('https://checkout.test/checkout?sku=book-999999'),e)).status,503);
});
