(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /*@SAVE@*/

  // nav
  const bg=$('#burger'),mn=$('#menu');
  bg.onclick=()=>{mn.hidden=!mn.hidden;bg.setAttribute('aria-expanded',String(!mn.hidden));};
  mn.addEventListener('click',()=>{mn.hidden=true;bg.setAttribute('aria-expanded','false');});

  // ---------- hero: Bodi's moods, line and chips ----------
  const moods=[
    {v:'watch',meta:'3:58 PM',t:'Essay’s at 4. Want me to set it up?',k:['Set it up','Five more min']},
    {v:'setup',meta:'4:00 PM',t:'Done. Doc’s formatted and the outline’s from your notes. You just write.'},
    {v:'nudge',meta:'4:14 PM',t:'That’s YouTube. You’ve got 18 minutes left on the intro.',k:['Back to it','2 min']},
    {v:'lock',meta:'4:15 PM',t:'Locked till 4:45. You asked me to, remember.'},
    {v:'proud',meta:'5:10 PM',t:'Intro’s done. Three days in a row. Proud of you.'}
  ];
  let m=0,mt;
  function mood(i){m=i;const d=moods[i];
    const say=$('#say');say.classList.remove('swap');void say.offsetWidth;say.classList.add('swap');
    say.querySelector('.meta').innerHTML='<b>Bodi</b>· '+d.meta;$('#say-t').textContent=d.t;
    $('#say-k').innerHTML=(d.k||[]).map((x,j)=>`<span class="key${j?'':' go'}">${x}</span>`).join('');$('#say-k').hidden=!d.k;
    $$('.fchip').forEach(c=>c.classList.toggle('on',c.dataset.c===d.v));
    $$('#verbs span').forEach(c=>c.classList.toggle('on',c.dataset.v===d.v));
    window.bodi&&window.bodi.setState(d.v);}
  function moodLoop(){clearInterval(mt);if(!reduce)mt=setInterval(()=>mood((m+1)%moods.length),3600);}
  $$('#verbs span').forEach(s=>{s.style.cursor='pointer';s.onclick=()=>{mood(moods.findIndex(d=>d.v===s.dataset.v));moodLoop();};});
  setTimeout(()=>{mood(0);moodLoop();},300);

  // ---------- feature 01: escalation ladder ----------
  const rungs=$$('#ladder .r');let ri=0;
  if(rungs.length&&!reduce)setInterval(()=>{ri=(ri+1)%rungs.length;rungs.forEach((r,i)=>r.classList.toggle('on',i===ri));},2200);

  // ---------- demo: a day with Bodi ----------
  const tabsHTML=list=>list.map(([t,c,on])=>`<span class="tab${on?' on':''}"><span class="fav ${c}"${c==='o'?' style="background:linear-gradient(135deg,#FFB27A,#F0612A);border-radius:50%"':''}></span>${t}</span>`).join('');
  const heroTabs=[
    [['Calendar','',1],['Canvas · ENGL 102','r',0]],
    [['ENGL 102 Essay','',1],['Prompt + rubric','y',0],['Sources (3)','g',0]],
    [['ENGL 102 Essay','',0],['Prompt + rubric','y',0],['youtube.com','r',1]],
    [['Bodi','o',1],['ENGL 102 Essay','',0]]
  ];
  const addrs=['calendar.google.com/calendar/r/day','docs.google.com/document/d/engl-102/edit','youtube.com/watch?v=12hrs-realistic','bodi.app/today'];
  const mb=[['Plan ready','8:40 AM'],['Lock-in · 45:00','4:00 PM'],['Lock-in · 31:12','4:14 PM'],['2h 10m today','5:10 PM']];
  const watch=['Watching: Calendar','Watching: ENGL 102 Essay','Caught: YouTube','Block done ✓'];
  const GD=(title,page)=>`<div class="gdocs"><div class="gd-top"><span class="gd-ico"></span><div class="gd-t"><b>${title}</b><div class="gd-menu"><span>File</span><span>Edit</span><span>View</span><span>Insert</span><span>Format</span><span>Tools</span><span>Extensions</span><span>Help</span></div></div><span class="gd-share">Share</span><span class="gd-av">M</span></div><div class="gd-tools"><span>↶</span><span>↷</span><span class="sep"></span><span>100%</span><span class="sep"></span><span>Normal text</span><span class="sep"></span><span>Times New Roman</span><span class="sep"></span><span>−&nbsp;12&nbsp;+</span><span class="sep"></span><b>B</b><i>I</i><u>U</u><span class="sep"></span><span>≡</span><span>⋮</span></div><div class="gd-ruler"></div><div class="page-area">${page}</div></div>`;
  const ESSAY=`<div class="page reveal"><div class="hd"><span>Maya Chen</span><span>Professor Alvarez</span><span>ENGL 102</span><span>29 November 2026</span></div><div class="tt">The Cost of Convenience</div><div class="outline"><b>Outline from your notes</b><br>1. Hook: the 2-minute delivery promise<br>2. Thesis: convenience shifts costs onto workers<br>3. Body: gig wages · packaging waste · counterargument</div><div class="p"><span class="caret"></span></div></div>`;
  if($('#hero-docs'))$('#hero-docs').innerHTML=GD('ENGL 102 Essay',ESSAY);
  let s=0,timer;
  function go(n){if(!$('#demo'))return;s=n;
    $$('#demo .scene').forEach(e=>e.classList.toggle('on',+e.dataset.scene===n));
    $$('#demo .bub').forEach(e=>e.classList.toggle('on',+e.dataset.b===n));
    $('#hero-tabs').innerHTML=tabsHTML(heroTabs[n]);$('#hero-addr').textContent=addrs[n];
    $('#mb-txt').textContent=mb[n][0];$('#mb-clock').textContent=mb[n][1];$('#buddy-status').textContent=watch[n];
    $$('.utab[data-s]').forEach(b=>b.setAttribute('aria-selected','false'));
    const cur=$(`.utab[data-s="${n}"]`);void cur.offsetWidth;cur.setAttribute('aria-selected','true');}
  function loop(){clearInterval(timer);if(!reduce)timer=setInterval(()=>go((s+1)%4),5000);}
  $$('.utab[data-s]').forEach(b=>b.onclick=()=>{go(+b.dataset.s);loop();});
  go(0);loop();

  // ---------- waitlist funnel ----------
  const ov=$('#funnel'),body=$('#f-body'),prog=$('#f-prog');
  const planNames={free:'Free waitlist',founding:'Founding · $9/mo for life',pro:'Pro · $15/mo'};
  let st={},step=0,lastFocus=null;
  const first={render:()=>`<div><h3 id="f-title">Good call.</h3><p class="lead">${planNames[st.plan]} · no card today.</p></div>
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
    try{localStorage.setItem('bodi-joined',JSON.stringify({plan:rec.plan,at:rec.at}));}catch(e){}
    const paid=st.plan!=='free';
    body.innerHTML=`<div class="done"><span class="blob happy" style="--s:52px" aria-hidden="true"></span><h3 id="f-title">You’re in${st.name?', '+esc(st.name):''}.</h3>
      <p class="lead">${paid?'Your spot’s held. We’ll email you before you’re ever charged.':'You’re on the list. We’ll email you when it’s your turn.'}</p>
      <p style="font-size:14px">Bring a friend and you both move up 10 spots.</p>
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
