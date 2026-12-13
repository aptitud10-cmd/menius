/**
 * Scripts inline del layout raíz, en un solo lugar para que el proxy pueda
 * permitirlos por hash en la CSP estricta de /app y /admin (src/lib/csp/dashboard-csp.ts).
 * El layout raíz no puede leer headers (rompería el ISR del menú), así que no
 * lleva nonce: sus scripts entran por sha256. Cambiar el texto cambia el hash
 * solo: los dos lados importan la misma constante.
 */

export const LANG_SCRIPT = `try{var p=location.pathname;if(p==='/es'||p.indexOf('/es/')===0||/(?:^|; )menius_locale=es(?:;|$)/.test(document.cookie))document.documentElement.lang='es'}catch(e){}`;

export const IOS_RUBBER_BAND_SCRIPT = `
/* Blocks the iOS root rubber-band at the very top/bottom of the page.
   Two things this must get right:

   1. WHICH element scrolls. On store and dashboard pages the scroller is <body>
      (see globals.css → body[data-store-scroll]/[data-dashboard-scroll]), not
      <html>. Reading documentElement.scrollTop there always returns 0, so the
      old version thought "we're at the top" on every single move and called
      preventDefault() mid-scroll.

   2. Cost per event. This is on the hot path of every touch scroll, so the old
      getComputedStyle() walk up the DOM — a forced style recalc per move — is
      replaced by scrollHeight/clientHeight checks, which read cached layout.

   3. iOS only. A non-passive touchmove on document makes the browser wait for
      the main thread before every scroll. Android/desktop don't need it
      (overscroll-behavior in globals.css already works there) and paid that
      cost anyway: the Counter on a Galaxy Tab A11 scrolled sluggishly. iPadOS
      reports itself as "Macintosh", hence the maxTouchPoints check. */
(function(){
  var ua=navigator.userAgent;
  if(!/iP(hone|ad|od)/.test(ua)&&!(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1))return;
  var startY=0;
  function scroller(){
    var b=document.body;
    /* The data attrs are set by StoreScrollFix/DashboardScrollFix while those
       pages are mounted; anywhere else the root is still the scroller. */
    return (b&&(b.hasAttribute('data-store-scroll')||b.hasAttribute('data-dashboard-scroll')))
      ? b : document.documentElement;
  }
  document.addEventListener('touchstart',function(e){startY=e.touches[0].pageY;},{passive:true});
  document.addEventListener('touchmove',function(e){
    var root=scroller();
    /* Inside a nested scrollable (category rail, bottom sheet, modal) let iOS
       handle it — only the page-level scroller gets clamped. */
    var el=e.target;
    while(el&&el!==root&&el!==document.documentElement){
      if(el.scrollHeight>el.clientHeight+1)return;
      el=el.parentElement;
    }
    var st=root.scrollTop;
    var dy=e.touches[0].pageY-startY;
    if((st<=1&&dy>0)||(st+root.clientHeight>=root.scrollHeight-1&&dy<0))e.preventDefault();
  },{passive:false});
})();
        `;

export const SERVICE_WORKER_SCRIPT = `
          if ('serviceWorker' in navigator) {
            // Captured BEFORE register: on a first visit the fresh SW's
            // clients.claim() fires controllerchange on this same page — that
            // is not a deploy, so it must not trigger a reload.
            var hadController = !!navigator.serviceWorker.controller;
            window.addEventListener('load', function() {
              navigator.serviceWorker.register('/sw.js');
            });
            // Auto-reload when a new SW takes control (deploy happened): the SW
            // does skipWaiting + clients.claim, so open tabs would keep serving
            // stale HTML whose /_next chunks no longer exist (chunk-load errors
            // on all-day KDS/Counter tablets). Guard avoids reload loops.
            var reloaded = false;
            navigator.serviceWorker.addEventListener('controllerchange', function() {
              if (!hadController || reloaded) return;
              reloaded = true;
              window.location.reload();
            });
          }
        `;

export const ROOT_INLINE_SCRIPTS = [LANG_SCRIPT, IOS_RUBBER_BAND_SCRIPT, SERVICE_WORKER_SCRIPT];
