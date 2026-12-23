document.addEventListener('DOMContentLoaded',async()=>{
 const $=id=>document.getElementById(id);
 const msg=$('checkout-message'),pay=$('secure-pay');
 try{
  const r=await fetch(new URL('../assets/books.json',location.href),{cache:'no-cache'});
  if(!r.ok)throw Error('catalogue');
  const books=await r.json(),id=new URLSearchParams(location.search).get('book');
  const book=books.find(b=>String(b.id)===id);
  if(!book){msg.textContent='Choose a book from the catalogue before continuing.';return;}
  const n=String(book.catalogNumber);
  $('checkout-title').textContent=book.title;
  $('checkout-authors').textContent=(book.editors?.length?book.editors:book.authors||[]).join(' · ');
  const cover=$('checkout-cover');cover.src=new URL(book.cover,new URL('../',location.href)).href;cover.alt=book.title+' cover';cover.hidden=false;
  if(!/^[1-9]\d*$/.test(n))throw Error('catalogue number');
  $('checkout-back').href='../catalog/'+encodeURIComponent(n)+'/';
  if(typeof book.priceUsd!=='string'||!/^\d+\.\d{2}$/.test(book.priceUsd)||Number(book.priceUsd)<=0)return;
  $('checkout-price').textContent='USD '+book.priceUsd;
  if(book.priceSource!=='Publisher-confirmed USD price'||book.plannedAccess!=='paid'){
   msg.textContent='This edition is not yet available for online purchase. Contact the publisher for assistance.';return;
  }
  pay.href='https://warta-checkout-live.abcreorg.workers.dev/checkout?sku=book-'+encodeURIComponent(n);
  pay.hidden=false;pay.style.removeProperty('display');
  msg.textContent='Continue to secure checkout to verify the current price and availability before paying.';
 }catch{msg.textContent='Unable to load the catalogue. Please retry or contact the publisher.';}
});
