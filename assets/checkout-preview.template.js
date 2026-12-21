document.addEventListener('DOMContentLoaded',()=>{
  const books=/*BOOKS*/[];
  const id=new URLSearchParams(location.search).get('book');
  const book=books.find(x=>x.id===id);
  const $=id=>document.getElementById(id);
  if(!book){$('checkout-message').textContent='Choose a book from the catalogue before continuing.';return;}
  $('checkout-title').textContent=book.title;
  $('checkout-authors').textContent=(book.editors?.length ? book.editors : book.authors).join(' · ');
  const cover=$('checkout-cover');cover.src=new URL(book.cover,new URL('../',location.href)).href;cover.alt=book.title+' cover';cover.hidden=false;
  $('checkout-back').href='../catalog/book/'+encodeURIComponent(book.id)+'/index.html';
  if(typeof book.priceUsd==='string' && /^\d+\.\d{2}$/.test(book.priceUsd)) $('checkout-price').textContent='USD '+book.priceUsd;
  // Deliberately no payment SDK, success simulation or download release in this preview.
});
