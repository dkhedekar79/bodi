(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /*@SAVE@*/

  // nav
  const bg=$('#burger'),mn=$('#menu');
  bg.onclick=()=>{mn.hidden=!mn.hidden;bg.setAttribute('aria-expanded',String(!mn.hidden));};
  mn.addEventListener('click',()=>{mn.hidden=true;bg.setAttribute('aria-expanded','false');});

  // ---------- feature 01: nudge → redirect → lock ----------
  const seg=$$('#seg span:not(.pill-bg)'),pb=$('#seg .pill-bg'),yt=$('#yt'),say1=$('#say1');
  const lines=['That’s YouTube. 18 minutes left on the intro.','Closed it. You’re back on your intro.','Locked till 4:45. You asked me to.'];
  let si=0;
  function stepTo(i){si=i;seg.forEach((s,k)=>s.classList.toggle('on',k===i));if(pb)pb.style.transform=`translateX(${i*100}%) translateX(${i*2}px)`;
    if(say1)say1.textContent=lines[i];
    if(yt){yt.classList.toggle('gone',i===1);yt.classList.toggle('locked',i===2);yt.classList.toggle('on',i!==1);}}
  if(seg.length){seg.forEach((s,k)=>{s.style.cursor='pointer';s.onclick=()=>stepTo(k);});if(!reduce)setInterval(()=>stepTo((si+1)%3),2600);}

  // ---------- landing: MacBook demo (Shorts -> nudge -> tab closed -> revision doc set up) ----------
  const mac=$('#mac');
  if(mac){
    const view=mac.querySelector('.cr-view'),okb=mac.querySelector('.mbp-say-b .ok');
    const put=(x,y)=>{mac.style.setProperty('--cx',x+'px');mac.style.setProperty('--cy',y+'px');};
    const rest=()=>{if(view)put(view.clientWidth*.4,view.clientHeight*.3);};
    const aim=()=>{if(!view||!okb)return;const v=view.getBoundingClientRect(),b=okb.getBoundingClientRect(),k=v.width/view.clientWidth||1;put((b.left-v.left+b.width*.55)/k,(b.top-v.top+b.height*.45)/k);};
    // beat, step pill, how long it holds (ms)
    const beats=[['scroll',0,4200],['nudge',1,2000],['aim',1,1150],['click',1,700],['close',2,1150],['open',2,1400],['setup',3,6400]];
    const show=i=>{const [b,sc]=beats[i];if(b==='scroll')rest();if(b==='aim')aim();mac.dataset.beat=b;mac.dataset.scene=String(sc);};
    if(reduce){mac.dataset.beat='setup';mac.dataset.scene='3';}
    else{let bi=0;show(0);
      const tick=()=>{if(mac.dataset.hold){setTimeout(tick,500);return;}bi=(bi+1)%beats.length;show(bi);setTimeout(tick,beats[bi][2]);};
      setTimeout(tick,beats[0][2]);
      window.addEventListener('resize',()=>{const b=mac.dataset.beat;if(b==='scroll')rest();else if(b==='aim'||b==='click')aim();});}
  }

  // ---------- landing: Sound Familiar quotes slide in one by one (left, right, left) ----------
  const famQs=[...document.querySelectorAll('.lp-band .lp-q')];
  if(famQs.length&&!reduce&&'IntersectionObserver' in window){
    document.documentElement.classList.add('lp-anim');
    const famIO=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');famIO.unobserve(e.target);}}),{threshold:.35,rootMargin:'0px 0px -8% 0px'});
    famQs.forEach(q=>famIO.observe(q));
  }

  // ---------- landing: rotating word in "He learns how you work on ..." ----------
  const rot=$('#lp-rot');
  if(rot&&!reduce){const words=['essays','problem sets','mornings','exam weeks','your 20-minute wall'];let wi=0;
    setInterval(()=>{rot.classList.add('out');setTimeout(()=>{wi=(wi+1)%words.length;rot.textContent=words[wi];rot.classList.remove('out');},260);},2400);}

  // ---------- landing: stakes picker + draw-in for the learns/stakes section ----------
  const ls=document.querySelector('.lp-ls');
  if(ls){
    if('IntersectionObserver' in window&&!reduce){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){ls.classList.add('in');io.disconnect();}},{threshold:.25});io.observe(ls);}else ls.classList.add('in');
    const say={streak:'Your streak goes back to zero.',friend:'Sam gets a text from Bodi.',app:'Instagram stays locked until tomorrow.',money:'£5 goes to charity.'};
    const opts=[...ls.querySelectorAll('.lp-opt')],out=$('#lp-slip-txt');
    const pick=o=>{opts.forEach(x=>{const on=x===o;x.setAttribute('aria-checked',on);x.tabIndex=on?0:-1;});if(out)out.textContent=say[o.dataset.k];};
    opts.forEach((o,i)=>{o.addEventListener('click',()=>pick(o));o.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(d){e.preventDefault();const n=opts[(i+d+opts.length)%opts.length];pick(n);n.focus();}});});
  }

  // ---------- demo: a day with Bodi ----------
  const tabsHTML=list=>list.map(([t,c,on])=>`<span class="tab${on?' on':''}"><span class="fav ${c}"${c==='o'?' style="background:linear-gradient(135deg,#FFB27A,#F0612A);border-radius:50%"':''}></span>${t}</span>`).join('');
  const heroTabs=[
    [['Bodi · Lock-in','o',1],['ENGL 102 Essay','',0]],
    [['ENGL 102 Essay','',1],['Prompt + rubric','y',0],['Sources (3)','g',0]],
    [['ENGL 102 Essay','',0],['Prompt + rubric','y',0],['youtube.com','r',1]],
    [['Bodi','o',1],['ENGL 102 Essay','',0]]
  ];
  const addrs=['bodi.app/lock-in','docs.google.com/document/d/engl-102/edit','youtube.com/watch?v=12hrs-realistic','bodi.app/today'];
  const mb=[['Ready','3:58 PM'],['Lock-in · 45:00','4:00 PM'],['Lock-in · 31:12','4:14 PM'],['2h 10m today','5:10 PM']];
  const watch=['Off task today: 24m','Watching: ENGL 102 Essay','Caught: YouTube','Block done ✓'];
  const GD=(title,page)=>`<div class="gdocs"><div class="gd-top"><span class="gd-ico"></span><div class="gd-t"><b>${title}</b><div class="gd-menu"><span>File</span><span>Edit</span><span>View</span><span>Insert</span><span>Format</span><span>Tools</span><span>Extensions</span><span>Help</span></div></div><span class="gd-share">Share</span><span class="gd-av">M</span></div><div class="gd-tools"><span>↶</span><span>↷</span><span class="sep"></span><span>100%</span><span class="sep"></span><span>Normal text</span><span class="sep"></span><span>Times New Roman</span><span class="sep"></span><span>−&nbsp;12&nbsp;+</span><span class="sep"></span><b>B</b><i>I</i><u>U</u><span class="sep"></span><span>≡</span><span>⋮</span></div><div class="gd-ruler"></div><div class="page-area">${page}</div></div>`;
  const ESSAY=`<div class="page reveal"><div class="hd"><span>Maya Chen</span><span>Professor Alvarez</span><span>ENGL 102</span><span>29 November 2026</span></div><div class="tt">The Cost of Convenience</div><div class="outline"><b>Outline from your notes</b><br>1. Hook: the 2-minute delivery promise<br>2. Thesis: convenience shifts costs onto workers<br>3. Body: gig wages · packaging waste · counterargument</div><div class="p"><span class="caret"></span></div></div>`;
  if($('#hero-docs'))$('#hero-docs').innerHTML=GD('ENGL 102 Essay',ESSAY);
  let s=0,timer;
  function go(n){if(!$('#demo'))return;s=n;
    $$('#demo .scene').forEach(e=>e.classList.toggle('on',+e.dataset.scene===n));
    $$('#demo .bub').forEach(e=>e.classList.toggle('on',+e.dataset.b===n));
    $('#hero-tabs').innerHTML=tabsHTML(heroTabs[n]);$('#hero-addr').textContent=addrs[n];
    $('#mb-txt')&&($('#mb-txt').textContent=mb[n][0]);$('#buddy-status').textContent=watch[n];
    $$('.utab[data-s]').forEach(b=>b.setAttribute('aria-selected','false'));
    const cur=$(`.utab[data-s="${n}"]`);void cur.offsetWidth;cur.setAttribute('aria-selected','true');}
  function loop(){clearInterval(timer);if(!reduce)timer=setInterval(()=>go((s+1)%4),5000);}
  $$('.utab[data-s]').forEach(b=>b.onclick=()=>{go(+b.dataset.s);loop();});
  go(0);loop();

  // ---------- currency toggle ----------
  initCurrency();

  // ---------- spots left. Hidden unless the server answers; never a made-up number ----------
  (async()=>{
    const j=await getJSON('action=counts');
    if(!j||!Number.isFinite(j.founding)||!Number.isFinite(j.lifetime))return;
    [['founding',500,j.founding],['lifetime',200,j.lifetime]].forEach(([k,cap,used])=>{
      const el=$(`[data-left="${k}"]`);if(!el)return;
      const left=Math.max(0,cap-used);
      el.textContent=`${left} of ${cap} left`;el.classList.toggle('out',left===0);el.hidden=false;});
  })();

  // ---------- already joined: send people to their leaderboard instead of signing up again ----------
  const toBoard=extra=>{location.href='waitlist.html'+(extra||'');};
  if(JOINED){
    $$('[data-join]').forEach(b=>{b.dataset.joinedLabel=b.textContent;});
    $$('.js-cta').forEach(b=>{b.textContent='See your rank';});
    document.documentElement.classList.add('is-joined');
  }

  // ---------- onboarding ----------
  const ov=$('#funnel'),body=$('#f-body');
  const PLAN={
    free:{name:'Free',price:()=>money(0),per:'',tag:'Waitlist spot'},
    founding:{name:'Founding member',price:()=>money(7),per:'/month for life',tag:'Price rises at launch'},
    pro:{name:'Pro',price:()=>money(12),per:'/month',tag:''},
    lifetime:{name:'Lifetime',price:()=>money(69.99),per:'one-time',tag:'Unlimited usage, forever (fair use)'}};
  const ICO={
    check:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    lock:'<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 7V5.2a2.5 2.5 0 015 0V7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    arrow:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    back:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4M7.5 4.5L4 8l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'};
  let st={},step=0,lastFocus=null,busy=false,PREVIEW=false,FINISHED=false;

  const planCard=()=>{const p=PLAN[st.plan];return `<div class="ob-plan ob-plan-${st.plan}"><div><span class="ob-plan-k">Your plan</span><b>${p.name}</b>${p.tag?`<span class="ob-plan-tag">${p.tag}</span>`:''}</div><div class="ob-plan-p"><b>${p.price()}</b><small>${p.per}</small></div></div>`;};

  const first={title:'Create your spot',
    render:()=>`${planCard()}
      <div class="ob-head"><h3 id="f-title">Save your spot</h3><p>Takes 30 seconds. ${st.plan==='free'?'Free forever.':'Nothing to pay today.'}</p></div>
      <div class="ob-fields">
        <div class="ob-fld"><input id="f-email" type="email" autocomplete="email" placeholder=" " required><label for="f-email">Email address</label></div>
        <div class="ob-fld"><input id="f-name" type="text" autocomplete="given-name" placeholder=" " maxlength="40"><label for="f-name">First name <span>· shown on the leaderboard</span></label></div>
        <input id="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
      </div>
      <p class="ob-err" id="f-err" role="alert" hidden></p>
      <div class="ob-foot"><span class="ob-trust">${ICO.lock}<span>We only email you about Bodi. Unsubscribe anytime. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a>.</span></span><button class="ob-next" id="f-next">Continue ${ICO.arrow}</button></div>`,
    bind(){const e=$('#f-email'),n=$('#f-name'),err=$('#f-err');e.value=st.email||'';n.value=st.name||'';setTimeout(()=>e.focus(),60);
      const fail=m=>{err.textContent=m;err.hidden=false;};
      const sub=async()=>{if(busy)return;const v=e.value.trim();
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){fail('Enter a valid email so we can send your invite.');e.focus();return;}
        st.email=v;st.name=n.value.trim();if(PREVIEW){next();return;}busy=true;const nb=$('#f-next');nb.classList.add('is-busy');nb.innerHTML='<i class="ob-spin"></i>Saving';
        const r=await send({stage:'email',plan:st.plan,email:st.email,name:st.name,at:new Date().toISOString()});busy=false;
        if(r&&r.error==='rate'){nb.classList.remove('is-busy');nb.innerHTML='Continue '+ICO.arrow;fail('Too many attempts. Wait a few minutes and try again.');return;}
        if(r&&r.existing){markJoined(st.plan,st.email);toBoard('?back=1');return;}
        markJoined(st.plan,st.email);track('waitlist_join',{via:'funnel',plan:st.plan});track('survey_step',{step:1,question:'email',answer:'(not tracked)'});next();};
      $('#f-next').onclick=sub;[e,n].forEach(x=>x.onkeydown=ev=>{if(ev.key==='Enter')sub();});}};

  const qs=[
    {q:'What trips you up most?',sub:'Pick all that apply.',key:'struggle',multi:true,opts:['Starting tasks','Staying on task','Remembering deadlines','Time blindness','Getting back after a distraction']},
    {q:'Which part of Bodi do you want most?',sub:'Pick all that apply.',key:'want',multi:true,opts:['Setting up my work for me','Closing and blocking distractions','Planning my day','Learning how I work','Someone keeping me accountable']},
    {q:'Is ADHD part of the picture?',sub:'This helps us tune Bodi. It stays private.',key:'adhd',opts:['Diagnosed','Pretty sure, not diagnosed','No, I just get distracted','Prefer not to say']},
    {q:'What do you need backup with?',sub:'Pick the main one.',key:'use',opts:['School or exam prep','My job','Freelance or my own business','Creative projects']},
    {q:'What would actually keep you honest?',sub:'Pick the main one.',key:'stake',opts:['Losing my streak','A friend getting a text','An app locked for a day','Money on the line','None, just nudges']},
    {q:'Want to test Bodi with a real person first?',sub:'A short call or chat with us while you try it. Totally optional.',key:'pilot',opts:['Yes, I’m in','Not now']}];
  const optStep=d=>({
    render:()=>`<div class="ob-head"><h3 id="f-title">${d.q}</h3><p>${d.sub}</p></div>
      <div class="ob-opts" role="${d.multi?'group':'radiogroup'}" aria-labelledby="f-title">${d.opts.map((o,i)=>`<button class="ob-opt" ${d.multi?'aria-pressed':'role="radio" aria-checked'}="${(st[d.key]||[]).includes(o)}" data-i="${i}"><kbd>${i+1}</kbd><span>${o}</span><i class="ob-tick">${ICO.check}</i></button>`).join('')}</div>
      <div class="ob-foot"><button class="ob-back" id="f-back">${ICO.back}Back</button><button class="ob-next" id="f-next">${step===all.length-1?'Finish':'Continue'} ${ICO.arrow}</button></div>`,
    bind(){const ob=$$('#f-body .ob-opt'),nb=$('#f-next'),attr=d.multi?'aria-pressed':'aria-checked';
      const sync=()=>{nb.disabled=!(st[d.key]||[]).length;};sync();
      const pick=i=>{const o=d.opts[i];let cur=st[d.key]||[];cur=d.multi?(cur.includes(o)?cur.filter(x=>x!==o):[...cur,o]):[o];st[d.key]=cur;
        ob.forEach(x=>x.setAttribute(attr,String(cur.includes(d.opts[+x.dataset.i]))));sync();
        track('survey_step',{step:step+1,question:d.key,answer:d.key==='adhd'?'(not tracked)':cur.join(' | ').slice(0,120)});if(!d.multi)setTimeout(next,260);};
      ob.forEach(b=>b.onclick=()=>pick(+b.dataset.i));
      body.onkeydown=ev=>{const k=+ev.key;if(k>=1&&k<=d.opts.length&&ev.target.tagName!=='INPUT'){pick(k-1);}else if(ev.key==='Enter'&&!nb.disabled&&ev.target.classList.contains('ob-opt')===false){next();}};
      nb.onclick=next;$('#f-back').onclick=()=>obGo(step-1,-1);ob[0].focus({preventScroll:true});}});

  const all=[first,...qs.map(optStep)];
  function previewBar(){
    const bar=$('#ob-pv');if(!PREVIEW){bar&&bar.remove();return;}
    if(bar)return;
    const el=document.createElement('div');el.className='ob-preview';el.id='ob-pv';
    el.innerHTML='<span>Preview mode · nothing is saved</span>'+['free','founding','lifetime'].map(p=>`<button type="button" data-pv="${p}" aria-pressed="${st.plan===p}">${PLAN[p].name.split(' ')[0]}</button>`).join('');
    $('#f-prog').after(el);
    el.querySelectorAll('[data-pv]').forEach(b=>b.onclick=()=>{st={plan:b.dataset.pv};el.querySelectorAll('[data-pv]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));obGo(0,1);});}
  function chrome(){
    $('#f-step').textContent=`Step ${step+1} of ${all.length}`;
    $('#f-prog').innerHTML=all.map((_,i)=>`<i class="${i<step?'done':i===step?'on':''}"></i>`).join('');}
  function obGo(i,dir){step=i;body.onkeydown=null;chrome();
    body.classList.remove('in-l','in-r');void body.offsetWidth;body.classList.add(dir<0?'in-l':'in-r');
    body.innerHTML=all[step].render();all[step].bind();}
  function next(){if(step<all.length-1)obGo(step+1,1);else finish();}
  async function finish(){
    body.onkeydown=null;$('#f-prog').innerHTML=all.map(()=>'<i class="done"></i>').join('');$('#f-step').textContent='Done';
    if(PREVIEW){body.innerHTML='<div class="ob-saving"><bodi-sprite moment="waitlist-success" size="128" loading="eager"></bodi-sprite><h3 id="f-title">Preview finished</h3><p style="color:var(--mut2);font-size:14px">Nothing was sent or saved. Real users go to the leaderboard here.</p><button class="ob-next" id="f-again" style="margin:6px auto 0">Run it again</button></div>';$('#f-again').onclick=()=>{st={plan:st.plan};obGo(0,1);};return;}
    body.innerHTML='<div class="ob-saving"><bodi-sprite moment="waitlist-success" size="128" loading="eager"></bodi-sprite><h3 id="f-title">Building your spot on the board…</h3></div>';
    const rec={stage:'complete',plan:st.plan,email:st.email,name:st.name||'',struggle:st.struggle,want:st.want,adhd:st.adhd[0],use:st.use[0],stake:st.stake[0],pilot:/^Yes/.test((st.pilot||[''])[0])?'yes':'no',at:new Date().toISOString()};
    await send(rec);markJoined(st.plan,st.email);FINISHED=true;track('signup_complete',{plan:st.plan,pilot:rec.pilot});
    setTimeout(()=>toBoard('?welcome=1'),500);}
  function open(plan,preview){
    PREVIEW=!!preview;
    if(JOINED&&!PREVIEW){toBoard();return;}
    lastFocus=document.activeElement;st={plan};previewBar();ov.hidden=false;document.body.style.overflow='hidden';
    requestAnimationFrame(()=>ov.classList.add('show'));obGo(0,1);}
  function close(){if(!PREVIEW&&!FINISHED&&ov.classList.contains('show'))track('survey_abandon',{last_step:step+1,plan:st.plan});ov.classList.remove('show');setTimeout(()=>{ov.hidden=true;},180);document.body.style.overflow='';lastFocus&&lastFocus.focus();}
  // every plan click is logged (no email needed) so demand per plan can be compared
  $$('[data-join]').forEach(b=>b.addEventListener('click',()=>{if(!JOINED)send({stage:'click',plan:b.dataset.join,page:location.pathname.split('/').pop()||'index',cur:CUR});open(b.dataset.join);}));
  // secret: the © in the footer replays onboarding in preview mode (no saving, no redirect)
  const pv=$('#ob-preview');if(pv)pv.addEventListener('click',()=>open('founding',true));
  $('#f-close').onclick=close;ov.addEventListener('click',e=>{if(e.target===ov)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ov.hidden)close();});
})();
