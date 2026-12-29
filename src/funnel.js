  // Shared by the home page (home.js) and the old page (main.js): prices, spots left and the waitlist signup.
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

  // ---------- already joined: show people their spot instead of signing up again ----------
  const toSpot=extra=>{location.href='waitlist.html'+(extra||'');};
  if(JOINED){
    $$('[data-join]').forEach(b=>{b.dataset.joinedLabel=b.textContent;});
    $$('.js-cta').forEach(b=>{b.textContent='You’re on the list';});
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
    check:'<svg class="bodi-glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12L8 17Q9 18 10 17L21 5"/></svg>',
    lock:'<svg class="bodi-glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10V7Q7 2 12 2T17 7V10M4 14Q4 10 8 10H16Q20 10 20 14V18Q20 22 16 22H8Q4 22 4 18ZM12 15V17"/></svg>',
    arrow:'<svg class="bodi-glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12H20M13 5L20 12L13 19"/></svg>',
    back:'<svg class="bodi-glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12H4M11 5L4 12L11 19"/></svg>'};
  let st={},step=0,lastFocus=null,busy=false,PREVIEW=false,FINISHED=false;

  const tidy=t=>t.replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
  const planCard=()=>{const p=PLAN[st.plan];return `<div class="ob-plan ob-plan-${st.plan}"><div><span class="ob-plan-k">Your plan</span><b>${p.name}</b>${p.tag?`<span class="ob-plan-tag">${p.tag}</span>`:''}</div><div class="ob-plan-p"><b>${p.price()}</b><small>${p.per}</small></div></div>`;};

  const first={title:'Create your spot',
    render:()=>`${planCard()}
      <div class="ob-head"><h3 id="f-title">Save your spot</h3><p>${st.task?`First job: “${tidy(st.task)}”. `:''}Takes 30 seconds. ${st.plan==='free'?'Free forever.':'Nothing to pay today.'}</p></div>
      <div class="ob-fields">
        <div class="ob-fld"><input id="f-email" type="email" autocomplete="email" placeholder=" " required><label for="f-email">Email address</label></div>
        <div class="ob-fld"><input id="f-name" type="text" autocomplete="given-name" placeholder=" " maxlength="40"><label for="f-name">First name <span>· optional</span></label></div>
        <input id="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
      </div>
      <p class="ob-err" id="f-err" role="alert" hidden></p>
      <div class="ob-foot"><span class="ob-trust">${ICO.lock}<span>We only email you about Bodi. Unsubscribe anytime. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a>.</span></span><button class="ob-next" id="f-next">Continue ${ICO.arrow}</button></div>`,
    bind(){const e=$('#f-email'),n=$('#f-name'),err=$('#f-err');e.value=st.email||'';n.value=st.name||'';setTimeout(()=>e.focus(),60);
      const fail=m=>{err.textContent=m;err.hidden=false;};
      const sub=async()=>{if(busy)return;const v=e.value.trim();
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){fail('Enter a valid email so we can tell you when it’s your turn.');e.focus();return;}
        st.email=v;st.name=n.value.trim();if(PREVIEW){next();return;}busy=true;const nb=$('#f-next');nb.classList.add('is-busy');nb.innerHTML='<i class="ob-spin"></i>Saving';
        const r=await send({stage:'email',plan:st.plan,email:st.email,name:st.name,...(st.task?{want:'To finish: '+st.task}:{}),at:new Date().toISOString()});busy=false;
        if(r&&r.error==='rate'){nb.classList.remove('is-busy');nb.innerHTML='Continue '+ICO.arrow;fail('Too many attempts. Wait a few minutes and try again.');return;}
        if(r&&r.existing){markJoined(st.plan,st.email,st.name);toSpot('?back=1');return;}
        markJoined(st.plan,st.email,st.name);track('waitlist_join',{via:'funnel',plan:st.plan});track('survey_step',{step:1,question:'email',answer:'(not tracked)'});next();};
      $('#f-next').onclick=sub;[e,n].forEach(x=>x.onkeydown=ev=>{if(ev.key==='Enter')sub();});}};

  const qs=[
    {q:'What trips you up most?',sub:'Pick all that apply.',key:'struggle',multi:true,opts:['Starting tasks','Staying on task','Remembering deadlines','Time blindness','Getting back after a distraction']},
    {q:'Which part of Bodi do you want most?',sub:'Pick all that apply.',key:'want',multi:true,opts:['Setting up my work for me','Closing and blocking distractions','Planning my day','Learning how I work','Someone keeping me accountable']},
    {q:'Is ADHD part of the picture?',sub:'This helps us tune Bodi. It stays private.',key:'adhd',opts:['Diagnosed','Pretty sure, not diagnosed','No, I just get distracted','Prefer not to say']},
    {q:'What do you need backup with?',sub:'Pick the main one.',key:'use',opts:['My startup or side project','My job','Freelance work','School or exam prep','Something creative']},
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
    if(PREVIEW){body.innerHTML='<div class="ob-saving"><bodi-sprite moment="waitlist-success" size="128" loading="eager"></bodi-sprite><h3 id="f-title">Preview finished</h3><p style="color:var(--mut2);font-size:14px">Nothing was sent or saved. Real people go to their waitlist page here.</p><button class="ob-next" id="f-again" style="margin:6px auto 0">Run it again</button></div>';$('#f-again').onclick=()=>{st={plan:st.plan};obGo(0,1);};return;}
    body.innerHTML='<div class="ob-saving"><bodi-sprite moment="waitlist-success" size="128" loading="eager"></bodi-sprite><h3 id="f-title">Saving your spot…</h3></div>';
    const rec={stage:'complete',plan:st.plan,email:st.email,name:st.name||'',struggle:st.struggle,want:[...st.want,...(st.task?['To finish: '+st.task]:[])],adhd:st.adhd[0],use:st.use[0],stake:st.stake[0],pilot:/^Yes/.test((st.pilot||[''])[0])?'yes':'no',at:new Date().toISOString()};
    await send(rec);markJoined(st.plan,st.email,st.name);FINISHED=true;track('signup_complete',{plan:st.plan,pilot:rec.pilot});
    setTimeout(()=>toSpot('?welcome=1'),500);}
  function open(plan,preview,task){
    PREVIEW=!!preview;
    if(JOINED&&!PREVIEW){toSpot();return;}
    lastFocus=document.activeElement;st={plan,task};previewBar();ov.hidden=false;document.body.style.overflow='hidden';
    requestAnimationFrame(()=>ov.classList.add('show'));obGo(0,1);}
  function close(){if(!PREVIEW&&!FINISHED&&ov.classList.contains('show'))track('survey_abandon',{last_step:step+1,plan:st.plan});ov.classList.remove('show');setTimeout(()=>{ov.hidden=true;},180);document.body.style.overflow='';lastFocus&&lastFocus.focus();}
  // every plan click is logged (no email needed) so demand per plan can be compared
  $$('[data-join]').forEach(b=>b.addEventListener('click',()=>{if(!JOINED)send({stage:'click',plan:b.dataset.join,page:location.pathname.split('/').pop()||'index',cur:CUR});open(b.dataset.join);}));
  // secret: the © in the footer replays onboarding in preview mode (no saving, no redirect)
  const pv=$('#ob-preview');if(pv)pv.addEventListener('click',()=>open('founding',true));
  $('#f-close').onclick=close;ov.addEventListener('click',e=>{if(e.target===ov)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ov.hidden)close();});
