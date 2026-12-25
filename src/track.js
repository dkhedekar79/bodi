  // ---------- tracking (PostHog, no cookies). Event list: docs/tracking.md ----------
  const TRACK_CFG={KEY:'__PH_KEY__',HOST:'__PH_HOST__'};
  const deviceKind=()=>innerWidth<700?'mobile':innerWidth<1024?'tablet':'desktop';
  const pageName=()=>(location.pathname.split('/').pop()||'index').replace('.html','')||'index';
  function track(event,props){
    // Respect Do Not Track and Global Privacy Control.
    if(navigator.doNotTrack==='1'||navigator.globalPrivacyControl)return;
    const body={event,distinct_id:MYCODE,timestamp:new Date().toISOString(),
      properties:{...(props||{}),utm_source:SRC.utm_source,utm_campaign:SRC.utm_campaign,ref:SRC.ref,device:deviceKind(),page:pageName(),$lib:'bodi-site'}};
    try{if(window.__bodiTrackSink)window.__bodiTrackSink(body);}catch(e){}
    if(!TRACK_CFG.KEY||TRACK_CFG.KEY.indexOf('YOUR_')===0)return;
    try{const u=TRACK_CFG.HOST+'/i/v0/e/',blob=JSON.stringify({api_key:TRACK_CFG.KEY,...body});
      if(!(navigator.sendBeacon&&navigator.sendBeacon(u,blob)))fetch(u,{method:'POST',body:blob,keepalive:true,headers:{'content-type':'text/plain'}}).catch(()=>{});}catch(e){}
  }
  (function initTracking(){
    const $$=s=>[...document.querySelectorAll(s)];
    track('page_view');
    if(qp.get('ref'))track('ref_landing',{ref_code:qp.get('ref').slice(0,20)});
    // sections
    const SECTIONS={hero:'#s-hero',features:'#features',how:'#how',planning:'#planning',groups:'#groups',pricing:'#pricing',faq:'#faq',cta:'#s-cta'};
    if('IntersectionObserver' in window){
      const seen=new Set();
      const io=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting||e.intersectionRatio<.35&&e.intersectionRect.height<innerHeight*.5)return;const n=e.target.dataset.trackSection;if(seen.has(n))return;seen.add(n);track('section_view',{section:n});io.unobserve(e.target);}),{threshold:[.05,.1,.15,.2,.25,.3,.35]});
      Object.entries(SECTIONS).forEach(([n,sel])=>{const el=document.querySelector(sel);if(el){el.dataset.trackSection=n;io.observe(el);}});
    }
    // scroll depth
    const marks=[25,50,75,100],hit=new Set();
    addEventListener('scroll',()=>{const h=document.documentElement,max=h.scrollHeight-innerHeight;if(max<=0)return;const p=Math.round(scrollY/max*100);
      marks.forEach(m=>{if(p>=m&&!hit.has(m)){hit.add(m);track('scroll_depth',{percent:m});}});},{passive:true});
    // clicks
    const where=el=>el.closest('header.nav')?'nav':el.closest('.hero')?'hero':el.closest('#pricing')?'pricing':el.closest('.end')?'closing':'other';
    document.addEventListener('click',ev=>{
      const t=ev.target.closest&&ev.target.closest('[data-join],.js-cta,header.nav a,[data-cur],[data-share]');if(!t)return;
      if(t.dataset.cur){track('currency_toggle',{currency:t.dataset.cur});return;}
      if(t.matches('[data-join],.js-cta,header.nav a'))track('cta_click',{location:where(t),label:(t.textContent||'').trim().slice(0,40)});
      if(t.dataset.join&&['free','founding','lifetime'].includes(t.dataset.join))track('plan_click',{plan:t.dataset.join,location:where(t)});
    },true);
    const shown=new Set(document.querySelectorAll('details[open]')); // open from the start, so that first toggle isn't a person's
    document.addEventListener('toggle',ev=>{const d=ev.target;if(shown.delete(d))return;if(d.tagName==='DETAILS'&&d.open&&d.closest('#faq')){const q=d.querySelector('summary');track('faq_open',{question:(q&&q.textContent||'').trim().slice(0,90)});}},true);
  })();
