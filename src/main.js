(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /*@SAVE@*/

  // run fn once, the first time el is at least `amount` visible
  const onView=(el,fn,amount)=>{if(!('IntersectionObserver' in window)){fn();return;}
    const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();fn();}},{threshold:amount});io.observe(el);};

  // nav
  const bg=$('#burger'),mn=$('#menu');
  bg.onclick=()=>{mn.hidden=!mn.hidden;bg.setAttribute('aria-expanded',String(!mn.hidden));};
  mn.addEventListener('click',()=>{mn.hidden=true;bg.setAttribute('aria-expanded','false');});

  // ---------- landing: MacBook demo (Shorts -> nudge -> tab closed -> revision doc set up) ----------
  const mac=$('#mac');
  if(mac){
    const view=mac.querySelector('.cr-view'),okb=mac.querySelector('.mbp-say-b .ok');
    const put=(x,y)=>{mac.style.setProperty('--cx',x+'px');mac.style.setProperty('--cy',y+'px');};
    const rest=()=>{if(view)put(view.clientWidth*.4,view.clientHeight*.3);};
    const aim=()=>{if(!view||!okb)return;const v=view.getBoundingClientRect(),b=okb.getBoundingClientRect(),k=v.width/view.clientWidth||1;put((b.left-v.left+b.width*.55)/k,(b.top-v.top+b.height*.45)/k);};
    // beat, step pill, how long it holds (ms)
    const beats=[['scroll',0,2100],['nudge',1,2000],['aim',1,575],['click',1,350],['close',2,1150],['open',2,1400],['setup',3,6400]];
    const show=i=>{const [b,sc]=beats[i];if(b==='scroll')rest();if(b==='aim')aim();mac.dataset.beat=b;mac.dataset.scene=String(sc);};
    if(reduce){mac.dataset.beat='setup';mac.dataset.scene='3';}
    else{let bi=0;rest();
      const tick=()=>{if(mac.dataset.hold){setTimeout(tick,500);return;}bi=(bi+1)%beats.length;show(bi);setTimeout(tick,beats[bi][2]);};
      // wait until the laptop is scrolled into view before the demo starts
      const start=()=>{show(0);setTimeout(tick,beats[0][2]);};
      onView(mac,start,.6);
      window.addEventListener('resize',()=>{const b=mac.dataset.beat;if(b==='scroll'||!b)rest();else if(b==='aim'||b==='click')aim();});}
  }

  // ---------- hero laptop: peeks under the headline, rises on scroll, slides left for the pitch ----------
  const ntHero=$('#nt-hero'),ntLap=$('#nt-lap'),ntTx=$('#nt-show-tx'),ntIn=$('#nt-hero-in');
  if(ntHero&&ntLap&&ntTx&&ntIn){
    const cl=v=>Math.min(1,Math.max(0,v)),ez=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;let qd=false;
    const upd=()=>{qd=false;
      if(innerWidth<900){ntLap.style.transform='';ntTx.style.cssText='';ntIn.style.cssText='';return;}
      const vw=innerWidth,vh=innerHeight,range=Math.max(1,ntHero.offsetHeight-vh),p=reduce?1:cl(-ntHero.getBoundingClientRect().top/range);
      const lw=ntLap.offsetWidth,lh=ntLap.offsetHeight,lid=ntLap.querySelector('.mbp-lid').offsetHeight;
      const inB=ntIn.offsetTop+ntIn.offsetHeight;
      const a=ez(cl(p/.4)),b=ez(cl((p-.42)/.33));
      const sc=Math.min(1,(vh-110)/lh),y0=Math.max(inB+44,vh-lid*.31),yc=Math.max(70,(vh-lh*sc)/2+20);
      const txL=ntTx.offsetLeft,L=Math.max(32,(vw-1240)/2),R=txL-56,s1=Math.min(sc,(R-L)/lw),x1=(L+R)/2-vw/2,y1=(vh-lh*s1)/2+20;
      const y=y0+(yc-y0)*a+(y1-yc)*b,s=1+(sc-1)*a+(s1-sc)*b,x=x1*b;
      ntLap.style.transform=`translate(calc(-50% + ${x.toFixed(1)}px),${y.toFixed(1)}px) scale(${s.toFixed(4)})`;
      ntIn.style.opacity=String(cl(1-a*1.5));ntIn.style.transform=`translateY(${(-a*110).toFixed(1)}px)`;ntIn.style.visibility=a>.98?'hidden':'';
      const ts=Math.min(1,(vh-112)/ntTx.offsetHeight);ntTx.style.opacity=String(b);ntTx.style.transform=`translate(${((1-b)*60).toFixed(1)}px,calc(-50% + 34px)) scale(${ts.toFixed(4)})`;ntTx.style.pointerEvents=b>.5?'':'none';};
    const q=()=>{if(!qd){qd=true;requestAnimationFrame(upd);}};
    addEventListener('scroll',q,{passive:true});addEventListener('resize',q);upd();
  }

  // ---------- night landing: nav background once you scroll ----------
  const ntNav=$('.nt-nav');
  if(ntNav){const f=()=>ntNav.classList.toggle('scrolled',scrollY>30);f();addEventListener('scroll',f,{passive:true});}

  // ---------- hero: "Bodi helps you <lock in>" rotating phrase ----------
  const ntRot=$('#nt-rot');
  if(ntRot&&!reduce){const words=['lock in','stay focused','get work done','stay on task'];let wi=0;
    setInterval(()=>{ntRot.classList.add('out');setTimeout(()=>{wi=(wi+1)%words.length;ntRot.textContent=words[wi];ntRot.classList.remove('out');ntRot.classList.add('pre');void ntRot.offsetWidth;ntRot.classList.remove('pre');},380);},2600);}

  // ---------- hero: Bodi's nudge card cycles through real moments ----------
  const nud=$('#nt-nudge');
  if(nud){
    const S=[
      {fav:'yt',site:'youtube.com',mins:23,msg:'You’ve been on YouTube for 23 minutes. Want me to set up your English essay?',done:'Essay open, outline in, timer on. 45 minutes.'},
      {fav:'tt',site:'tiktok.com',mins:41,msg:'That’s 41 minutes of TikTok. Want me to open your maths problem set?',done:'Problem set open on question 4. Timer on, 25 minutes.'},
      {fav:'rd',site:'reddit.com',mins:17,msg:'Reddit’s had you for 17 minutes. Shall I set up your chemistry revision?',done:'Notes and flashcards open. TikTok locked till 6:30.'},
      {fav:'ig',site:'instagram.com',mins:12,msg:'12 minutes on Instagram. Want me to open your cover letter draft?',done:'Draft open where you left it. 30 minutes, then a break.'}];
    const site=$('#nt-site'),mins=$('#nt-mins'),msg=$('#nt-msg'),doneT=$('#nt-done-t');let k=0,timers=[];
    const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
    function play(){const s=S[k];nud.classList.remove('done','press');
      site.querySelector('.nt-fav').className='nt-fav '+s.fav;site.querySelector('span').textContent=s.site;doneT.textContent=s.done;
      let m=Math.max(1,s.mins-6);mins.textContent=m+' min';
      const tick=setInterval(()=>{if(m<s.mins){m++;mins.textContent=m+' min';}else clearInterval(tick);},260);
      if(reduce){msg.textContent=s.msg;return;}
      msg.innerHTML='<span class="c"></span>';let i=0;
      const type=()=>{if(i<=s.msg.length){msg.innerHTML=esc(s.msg.slice(0,i))+'<span class="c"></span>';i+=2;later(type,22);}else{msg.textContent=s.msg;
        later(()=>nud.classList.add('press'),1500);later(()=>{nud.classList.remove('press');nud.classList.add('done');},1800);
        later(()=>{k=(k+1)%S.length;play();},4400);}};
      later(type,350);}
    play();
  }

  // ---------- features card 2: nudge, redirect, lock ----------
  const ntSeg=$$('#nt-seg span');
  if(ntSeg.length&&!reduce){let i=0;const bub=$('.nt-viz-drift .nt-bubble span');const L=['That’s YouTube. 18 minutes left on the intro.','Closed it. You’re back on your intro.','Locked till 4:45. You asked me to.'];
    setInterval(()=>{i=(i+1)%3;ntSeg.forEach((s,j)=>s.classList.toggle('on',j===i));if(bub)bub.textContent=L[i];},2600);}

  // ---------- your time: list on the left switches the app on the right ----------
  const accs=$$('.nt-acc-i'),pvs=$$('.nt-pv');
  if(accs.length){let ai=0,at;
    const show=i=>{ai=i;accs.forEach((a,j)=>a.setAttribute('aria-selected',String(j===i)));pvs.forEach((p,j)=>p.classList.toggle('on',j===i));};
    const auto=()=>{clearInterval(at);if(!reduce)at=setInterval(()=>show((ai+1)%accs.length),5200);};
    accs.forEach((a,j)=>a.addEventListener('click',()=>{show(j);auto();}));
    // tabs and the countdown wait until the section is scrolled into view
    const ring=$('.nt-ring b');
    onView($('.nt-panel')||accs[0],()=>{auto();if(ring&&!reduce){let t=38*60+12;setInterval(()=>{t=t>0?t-1:45*60;ring.textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0');},1000);}},.5);}

  // ---------- scroll reveals: cards rise in, quotes slide in left, right, left ----------
  if(!reduce&&'IntersectionObserver' in window){
    document.documentElement.classList.add('nt-anim');
    const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{threshold:.2,rootMargin:'0px 0px -8% 0px'});
    $$('.nt-reveal,.nt-q').forEach(el=>io.observe(el));
  }

  // ---------- hero clouds: drift across, break into wisps where the cursor passes ----------
  (function clouds(){
    const hero=$('.nt-stage');if(!hero)return;
    const cv=document.createElement('canvas');cv.className='nt-clouds';cv.setAttribute('aria-hidden','true');
    hero.querySelector('.nt-scene').after(cv);
    const cx=cv.getContext('2d');let W=0,H=0,dpr=1;
    // one soft puff, tinted by moonlight, drawn once and stamped many times
    const puff=document.createElement('canvas');puff.width=puff.height=128;
    {const p=puff.getContext('2d'),g=p.createRadialGradient(64,64,0,64,64,64);
      g.addColorStop(0,'rgba(214,224,242,1)');g.addColorStop(.35,'rgba(184,198,226,.6)');g.addColorStop(.7,'rgba(140,156,196,.18)');g.addColorStop(1,'rgba(120,136,180,0)');
      p.fillStyle=g;p.fillRect(0,0,128,128);}
    const rnd=(a,b)=>a+Math.random()*(b-a);
    let cl=[],wisps=[];
    function makeCloud(x){
      const w=rnd(.18,.32)*W,h=w*rnd(.07,.11),y=rnd(.16,.5)*H;
      const n=Math.round(w/6.5),parts=[];
      for(let i=0;i<n;i++){
        // a flat-bottomed lump: wider in the middle, puffier on top
        const u=rnd(-1,1),spread=Math.sqrt(1-u*u);
        parts.push({ox:u*w/2,oy:-Math.abs(rnd(0,1))*h*spread*rnd(.4,1)+rnd(-.1,.15)*h,r:rnd(.5,1)*h*(.6+spread*.6),a:rnd(.035,.08),dx:0,dy:0,vx:0,vy:0,fade:0});
      }
      return {x,y,w,speed:rnd(6,14)*(W/1400),parts};
    }
    function size(){const r=hero.getBoundingClientRect();dpr=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;cx.setTransform(dpr,0,0,dpr,0,0);
      if(!cl.length){const n=W<700?3:4;for(let i=0;i<n;i++)cl.push(makeCloud(rnd(-.1,1.05)*W));}}
    size();addEventListener('resize',size);
    // cursor, with its velocity so wisps get dragged along the stroke
    const m={x:-9999,y:-9999,vx:0,vy:0,t:0};
    hero.addEventListener('pointermove',e=>{const r=hero.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,now=performance.now(),dt=Math.max(8,now-m.t);
      if(m.x>-9000){m.vx=(x-m.x)/dt*16;m.vy=(y-m.y)/dt*16;}m.x=x;m.y=y;m.t=now;});
    hero.addEventListener('pointerleave',()=>{m.x=m.y=-9999;});
    let last=performance.now(),run=true;
    function frame(now){
      const dt=Math.min(.05,(now-last)/1000);last=now;
      cx.clearRect(0,0,W,H);
      const R=Math.max(90,W*.07),speed=Math.hypot(m.vx,m.vy);
      for(const c of cl){
        c.x+=c.speed*dt;
        if(c.x-c.w/2>W+40){Object.assign(c,makeCloud(-c.w/2-40));c.x=-c.w/2-40;}
        for(const p of c.parts){
          const px=c.x+p.ox+p.dx,py=c.y+p.oy+p.dy;
          const ddx=px-m.x,ddy=py-m.y,d=Math.hypot(ddx,ddy);
          if(d<R){const f=(1-d/R);
            // push outwards and along the cursor's path, with a little swirl
            p.vx+=(ddx/(d||1))*f*90*dt*10+m.vx*f*.9-ddy/(d||1)*f*18*dt*10;
            p.vy+=(ddy/(d||1))*f*90*dt*10+m.vy*f*.9+ddx/(d||1)*f*18*dt*10;
            p.fade=Math.min(1,p.fade+f*dt*(2+speed*.08));
            if(speed>2&&Math.random()<f*.35&&wisps.length<500)
              wisps.push({x:px+rnd(-p.r*.4,p.r*.4),y:py+rnd(-p.r*.3,p.r*.3),vx:m.vx*rnd(.2,.6)+rnd(-20,20)*.05,vy:m.vy*rnd(.2,.6)+rnd(-20,20)*.05,r:rnd(3,9),a:p.a*rnd(1.5,3),life:1});}
          // spring home, slowly, so the gap lingers then knits back together
          p.vx+=-p.dx*.9*dt;p.vy+=-p.dy*.9*dt;p.vx*=Math.pow(.12,dt);p.vy*=Math.pow(.12,dt);
          p.dx+=p.vx*dt*6;p.dy+=p.vy*dt*6;p.fade=Math.max(0,p.fade-dt*.25);
          const a=p.a*(1-p.fade*.85);if(a<.004)continue;
          cx.globalAlpha=a;const s=p.r*2*(1+p.fade*.4);cx.drawImage(puff,px-s,py-s*.35,s*2,s*.7);
        }
      }
      // wisps: tiny puffs that stretch, drift and fade
      for(let i=wisps.length-1;i>=0;i--){const w=wisps[i];w.life-=dt*.7;if(w.life<=0){wisps.splice(i,1);continue;}
        w.x+=w.vx*dt*8;w.y+=w.vy*dt*8-dt*4;w.vx*=Math.pow(.25,dt);w.vy*=Math.pow(.25,dt);
        cx.globalAlpha=Math.min(.22,w.a)*w.life;const s=w.r*2*(1+(1-w.life)*1.5);cx.drawImage(puff,w.x-s,w.y-s*.3,s*2,s*.6);}
      cx.globalAlpha=1;m.vx*=.85;m.vy*=.85;
      if(run)requestAnimationFrame(frame);
    }
    if(reduce){run=false;frame(performance.now());return;}
    requestAnimationFrame(frame);
    if('IntersectionObserver' in window)new IntersectionObserver(es=>{const v=es[0].isIntersecting;if(v&&!run){run=true;last=performance.now();requestAnimationFrame(frame);}else if(!v)run=false;}).observe(hero);
  })();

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
    founding:{name:'Founding member',price:()=>money(3.99),per:'/month for life',tag:'Half price, for life'},
    pro:{name:'Pro',price:()=>money(7.99),per:'/month',tag:''},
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
