// Keep directory URLs clean even when a visitor opens an explicit index.html URL.
if (/\/index\.html$/.test(location.pathname)) {
  history.replaceState(history.state, '', location.pathname.replace(/index\.html$/, '') + location.search + location.hash);
}
document.addEventListener('DOMContentLoaded',()=>{const menu=document.querySelector('.menu'), nav=document.querySelector('#navigation');menu?.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open))});const dialog=document.querySelector('#cover-dialog');let previous=null;document.querySelectorAll('[data-cover]').forEach(el=>el.addEventListener('click',()=>{previous=el;const img=dialog.querySelector('img');img.src=el.dataset.cover;img.alt=el.dataset.title+' cover';dialog.querySelector('p').textContent=el.dataset.title;dialog.showModal()}));dialog?.querySelector('.close-dialog').addEventListener('click',()=>dialog.close());dialog?.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});dialog?.addEventListener('close',()=>previous?.focus());const query=document.getElementById('book-search'),year=document.getElementById('book-year'),subject=document.getElementById('book-subject');const apply=()=>{let count=0;document.querySelectorAll('[data-book]').forEach(card=>{const hit=(!query.value.trim()||card.dataset.search.includes(query.value.trim().toLowerCase()))&&(!year.value||card.dataset.year===year.value)&&(!subject.value||card.dataset.category===subject.value);card.hidden=!hit;card.style.display=hit?'':'none';if(hit)count++});document.getElementById('result-count').textContent=count+' '+(count===1?'title':'titles');document.getElementById('no-results').hidden=count!==0};if(query){query.addEventListener('input',apply);year.addEventListener('change',apply);subject.addEventListener('change',apply)}document.querySelectorAll('[data-copy]').forEach(btn=>btn.addEventListener('click',async()=>{const target=document.getElementById(btn.dataset.copy);try{if(target.classList.contains('apa-citation')&&typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){try{await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([target.textContent],{type:'text/plain'}),'text/html':new Blob([target.outerHTML],{type:'text/html'})})])}catch(_){await navigator.clipboard.writeText(target.textContent)}}else{await navigator.clipboard.writeText(target.textContent)};btn.textContent='Copied';setTimeout(()=>btn.textContent='Copy citation',1600)}catch(_){const range=document.createRange();range.selectNodeContents(target);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);btn.textContent='Citation selected'}}))});

// Shared publishing administration link; preserve the existing footer markup and styles.
(() => {
  const addAdminLink = () => {
    const footer = document.querySelector('footer');
    if (!footer || footer.querySelector('a[href="https://admin.wartasaya.com/"]')) return;
    const column = [...footer.querySelectorAll(".footer-grid > div")].find(el => el.querySelector('h3')?.textContent.trim() === "Information");
    if (!column) return;
    const link = document.createElement('a');
    link.href = 'https://admin.wartasaya.com/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Admin Login';
    column.append(link);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addAdminLink, {once:true});
  else addAdminLink();
})();

// Shared payment information for the footer, book details and checkout.
(() => {

  // A payment acceptance mark, not a security certification or endorsement.
  function paymentMark(footer = false) {
    const mark = document.createElement('div');
    mark.className = 'paypal-payment-mark';
    mark.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px;font-size:.82rem;line-height:1.4;';
    const image = document.createElement('img');
    image.src = 'https://www.paypalobjects.com/webstatic/i/logo/rebrand/ppcom.svg';
    image.alt = '';
    image.width = 82;
    image.height = 22;
    image.referrerPolicy = 'no-referrer';
    image.style.cssText = 'display:block;width:82px;height:auto;max-width:100%;object-fit:contain;background:#fff;padding:3px 5px;border-radius:3px;box-sizing:content-box;';
    const label = document.createElement('span');
    label.textContent = footer ? 'Secure payments via PayPal' : 'Secure checkout via PayPal';
    mark.append(image, label);
    return mark;
  }

  function addPaymentMarks() {
    const footer = document.querySelector('footer .footer-grid > div:first-child');
    if (footer && !footer.querySelector('.paypal-payment-mark')) footer.append(paymentMark(true));
    document.querySelectorAll('.purchase-panel a.btn.primary[href*="checkout/"][href*="book="]').forEach(link => {
      const panel = link.closest('.purchase-panel');
      if (!panel.querySelector('.paypal-payment-mark')) {
        const mark = paymentMark();
        mark.style.flexBasis = '100%';
        mark.style.marginTop = '0';
        link.after(mark);
      }
    });
    const pay = document.getElementById('secure-pay');
    if (pay) {
      const show = () => {
        if (!pay.hidden && pay.getAttribute('href') && !pay.parentElement.querySelector('.paypal-payment-mark')) {
          pay.after(paymentMark());
        }
      };
      show();
      if (pay.hidden) {
        const observer = new MutationObserver(() => { show(); if (!pay.hidden) observer.disconnect(); });
        observer.observe(pay, {attributes:true,attributeFilter:['hidden','href']});
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addPaymentMarks, {once:true});
  else addPaymentMarks();
})();
