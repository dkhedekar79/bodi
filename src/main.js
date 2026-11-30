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

  // ---------- waitlist funnel ----------
  const ov=$('#funnel'),body=$('#f-body'),prog=$('#f-prog');
  const planNames={free:()=>'Free waitlist',lifetime:()=>'Lifetime · '+money(69.99)+' once',pro:()=>'Pro · '+money(12)+'/mo'};
  let st={},step=0,lastFocus=null;
  const first={render:()=>`<div><h3 id="f-title">Good call.</h3><p class="lead">${planNames[st.plan]()}${st.plan==='lifetime'?' · checkout after 5 quick questions.':' · no card today.'}</p></div>
      <div class="fld"><label for="f-email">Email</label><input id="f-email" type="email" autocomplete="email" placeholder="you@email.com"></div>
      <div class="fld"><label for="f-name">First name (optional)</label><input id="f-name" type="text" autocomplete="given-name"></div>
      <p class="err" id="f-err" hidden>Enter a valid email so we can send your invite.</p>
      <p class="lead" style="font-size:12.5px;margin:0">We only email you about Bodi. Unsubscribe anytime.</p>
      <button class="dark" id="f-next">Continue</button>`,
    bind(){const e=$('#f-email');e.value=st.email||'';$('#f-name').value=st.name||'';e.focus();
      const sub=()=>{const v=e.value.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){$('#f-err').hidden=false;e.focus();return;}st.email=v;st.name=$('#f-name').value.trim();send({stage:'email',plan:st.plan,email:st.email,name:st.name,at:new Date().toISOString()});next();};
      $('#f-next').onclick=sub;e.onkeydown=ev=>{if(ev.key==='Enter')sub();};}};
  const qs=[
    {q:'What trips you up most?',key:'struggle',multi:true,opts:['Starting tasks','Staying on task','Remembering deadlines','Time blindness','Getting back after a distraction']},
    {q:'Which part of Bodi do you want most?',key:'want',multi:true,opts:['Setting up my work for me','Closing and blocking distractions','Planning my day','Learning how I work','Someone keeping me accountable']},
    {q:'Is ADHD part of the picture?',key:'adhd',opts:['Diagnosed','Pretty sure, not diagnosed','No, I just get distracted']},
    {q:'What do you need backup with?',key:'use',opts:['School or exam prep','My job','Freelance or my own business','Creative projects']},
    {q:'What would actually keep you honest?',key:'stake',opts:['Losing my streak','A friend getting a text','An app locked for a day','Money on the line','None, just nudges']}];
  const optStep=d=>({render:()=>`<div><h3 id="f-title">${d.q}</h3>${d.multi?'<p class="lead">Pick all that apply.</p>':''}</div><div class="opts">${d.opts.map((o,i)=>`<button class="opt" aria-pressed="${(st[d.key]||[]).includes(o)}" data-i="${i}">${o}</button>`).join('')}</div><div class="rowb"><button class="ghost" id="f-back">Back</button><button class="dark" id="f-next">Continue</button></div>`,
    bind(){const ob=$$('#f-body .opt'),nb=$('#f-next');const sync=()=>{const n=(st[d.key]||[]).length;nb.disabled=!n;nb.style.opacity=n?1:.35;};sync();
      ob.forEach(b=>b.onclick=()=>{const o=d.opts[+b.dataset.i];let cur=st[d.key]||[];cur=d.multi?(cur.includes(o)?cur.filter(x=>x!==o):[...cur,o]):[o];st[d.key]=cur;ob.forEach(x=>x.setAttribute('aria-pressed',String(cur.includes(d.opts[+x.dataset.i]))));sync();if(!d.multi)setTimeout(next,200);});
      nb.onclick=next;$('#f-back').onclick=()=>{step--;draw();};ob[0].focus();}});
  const all=[first,...qs.map(optStep)];
  function draw(){prog.style.width=((step+1)/(all.length+1)*100)+'%';body.innerHTML=all[step].render();all[step].bind();}
  function next(){if(step<all.length-1){step++;draw();}else finish();}
  async function finish(){
    prog.style.width='100%';body.innerHTML='<div class="done"><span class="blob" style="--s:52px" aria-hidden="true"></span><h3 id="f-title">Saving your spot…</h3></div>';
    const rec={stage:'complete',plan:st.plan,email:st.email,name:st.name||'',struggle:st.struggle,want:st.want,adhd:st.adhd[0],use:st.use[0],stake:st.stake[0],at:new Date().toISOString()};
    await send(rec);
    try{localStorage.setItem('bodi-joined',JSON.stringify({plan:rec.plan,at:rec.at}));localStorage.setItem('bodi-email',rec.email);}catch(e){}
    if(st.plan==='lifetime'){
      body.innerHTML=`<div class="done"><span class="blob happy" style="--s:52px" aria-hidden="true"></span><h3 id="f-title">Last step${st.name?', '+esc(st.name):''}.</h3>
        <p class="lead">Lifetime access with unlimited usage for ${money(69.99)}, paid once. You’re also on the waitlist, so you’ll hear from us either way.</p>
        ${CUR==='USD'?`<p style="font-size:13px;color:var(--muted)">Charged as £69.99. Your bank converts it to about ${money(69.99)}.</p>`:''}
        <button class="dark lg" id="f-pay" style="width:100%">Pre-order for ${money(69.99)}</button>
        <a class="link" href="waitlist.html?code=${MYCODE}" style="font-size:14px">Not now, just keep my spot</a></div>`;
      $('#f-pay').onclick=()=>{const u=preorderURL(st.email);if(u)location.href=u;else{$('#f-pay').textContent='Pre-orders open soon. Your spot is saved.';$('#f-pay').disabled=true;}};
      return;}
    body.innerHTML=`<div class="done"><span class="blob happy" style="--s:52px" aria-hidden="true"></span><h3 id="f-title">You’re in${st.name?', '+esc(st.name):''}.</h3>
      <p class="lead">${st.plan==='pro'?'Your spot’s held. We’ll email you before you’re ever charged.':'You’re on the list. We’ll email you when it’s your turn.'}</p>
      <p style="font-size:14px">Bring a friend and you both move up 10 spots. <a href="waitlist.html?code=${MYCODE}">See your place in line</a></p>
      <div class="copy"><input id="f-link" readonly aria-label="Invite link"><button class="dark sm" id="f-copy">Copy</button></div>
      <button class="ghost" id="f-done" style="width:100%">Done</button></div>`;
    $('#f-link').value=inviteLink();
    $('#f-copy').onclick=async()=>{const i=$('#f-link');try{await navigator.clipboard.writeText(i.value);$('#f-copy').textContent='Copied';}catch(e){i.select();$('#f-copy').textContent='Select + copy';}};
    $('#f-done').onclick=close;}
  function open(plan){lastFocus=document.activeElement;st={plan};step=0;ov.hidden=false;document.body.style.overflow='hidden';draw();}
  function close(){ov.hidden=true;document.body.style.overflow='';lastFocus&&lastFocus.focus();}
  $$('[data-join]').forEach(b=>b.addEventListener('click',()=>open(b.dataset.join)));
  $('#f-close').onclick=close;ov.addEventListener('click',e=>{if(e.target===ov)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ov.hidden)close();});
})();
