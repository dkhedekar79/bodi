(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /*@SAVE@*/

  // nav
  const bg=$('#burger'),mn=$('#menu');
  bg.onclick=()=>{mn.hidden=!mn.hidden;bg.setAttribute('aria-expanded',String(!mn.hidden));};
  mn.addEventListener('click',()=>{mn.hidden=true;bg.setAttribute('aria-expanded','false');});

  const tabsHTML=list=>list.map(([t,c,on])=>`<span class="tab${on?' on':''}"><span class="fav ${c}"${c==='o'?' style="background:linear-gradient(135deg,#FFB27A,#F0612A);border-radius:50%"':''}></span>${t}</span>`).join('');

  // hero demo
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
  $('#hero-docs').innerHTML=GD('ENGL 102 Essay',ESSAY);
  let s=0,timer;
  function go(n){s=n;
    $$('#demo .scene').forEach(e=>e.classList.toggle('on',+e.dataset.scene===n));
    $$('#demo .bub').forEach(e=>e.classList.toggle('on',+e.dataset.b===n));
    $('#hero-tabs').innerHTML=tabsHTML(heroTabs[n]);$('#hero-addr').textContent=addrs[n];$('#mb-txt').textContent=mb[n][0];$('#mb-clock').textContent=mb[n][1];$('#buddy-status').textContent=watch[n];
    $$('.utab[data-s]').forEach(b=>b.setAttribute('aria-selected','false'));
    const cur=$(`.utab[data-s="${n}"]`);void cur.offsetWidth;cur.setAttribute('aria-selected','true');}
  function loop(){clearInterval(timer);if(!reduce)timer=setInterval(()=>go((s+1)%4),5000);}
  $$('.utab[data-s]').forEach(b=>b.onclick=()=>{go(+b.dataset.s);loop();});
  go(0);loop();

  // weekly bars (example data, 4h scale)
  const hrs=[2.5,1,2,3.5,2,2.5,1],mx=Math.max(...hrs);
  $('#bars').innerHTML=hrs.map(h=>`<i class="${h===mx?'b':''}" style="height:${h/4*100}%" title="${h} hrs"></i>`).join('');

  // agent judgment demo
  const tabs=[['ENGL 102 Essay','',0,1],['reddit.com','r',1],['YouTube · Lecture 7','r',0],['youtube.com/shorts','r',1],['JSTOR · Gig work','g',0],['x.com','',1],['Spotify · lofi','g',0],['instagram.com','p',1],['amazon.com','y',1]];
  const steps=[
    ['Closed','c','reddit.com','not essay stuff','reddit.com','reddit’s not essay stuff. gone'],
    ['Kept','k','YouTube · Lecture 7','it’s for your class','','kept the lecture, that’s actually for class'],
    ['Closed','c','youtube.com/shorts','shorts during a block? nah','youtube.com/shorts','shorts? nah'],
    ['Closed','c','x.com','doom-scroll risk','x.com','x can wait fr'],
    ['Kept','k','Spotify · lofi','your focus music','','kept ur lofi, that’s valid'],
    ['Blocked','b','instagram.com till 4:45','you asked for this one','instagram.com','insta’s blocked till 4:45. u asked'],
    ['Closed','c','amazon.com','shopping can wait','amazon.com','cart’s not going anywhere'],
    ['Snoozed','s','Slack + Mail till 6','nothing urgent','','snoozed slack. nobody needs u rn'],
    ['Opened','o','Essay at your last line','back to the intro','','done. back to ur intro, go']
  ];
  const T=$('#atabs'),R=$('#arows'),B=$('#act-bub');
  function reset(){T.innerHTML=tabs.map(([t,c,bad,on])=>`<span class="atab${on?' on':''}${bad?' bad':''}" data-n="${t}"><span class="fav ${c}"></span>${t}</span>`).join('');R.innerHTML='';B.innerHTML='<span class="meta"><b>Bodi</b>· Lock-in on</span>lemme clean this up rq';}
  function row(i){const [v,k,what,why,dom,say]=steps[i];const d=document.createElement('div');d.className='lrow k-'+k;
    d.innerHTML=`<span class="t">4:00:${String(2+i*3).padStart(2,'0')}</span><span><span class="tag ${k}">${v}</span> ${what}<span class="reason">${why}</span></span><span class="u">Undo</span>`;R.appendChild(d);
    if(dom){const tab=[...T.children].find(x=>x.dataset.n===dom);tab&&tab.classList.add('gone');}
    if(v==='Kept'){const tab=[...T.children].find(x=>x.dataset.n===what);tab&&tab.classList.add('keep');}
    B.innerHTML=`<span class="meta"><b>Bodi</b>· Lock-in on</span>${say}`;}
  reset();
  if(reduce){steps.forEach((_,i)=>row(i));}
  else{let i=0;setInterval(()=>{if(i<steps.length){row(i);i++;}else if(i<steps.length+3){i++;}else{i=0;reset();}},1200);}

  // setups
  const recipes=[
    {tabs:[['ENGL 102 Essay','',1],['Prompt + rubric','y',0],['JSTOR · Gig work','g',0],['Sources (2)','g',0]],
     url:'docs.google.com/document/d/engl-102/edit',html:GD('ENGL 102 Essay',`<div class="page"><div class="hd"><span>Maya Chen</span><span>Professor Alvarez</span><span>ENGL 102</span><span>29 November 2026</span></div><div class="tt">The Cost of Convenience</div><div class="outline"><b>Outline from your notes</b><br>1. Hook · 2. Thesis · 3. Body 1–3 · 4. Conclusion</div></div>`),
     say:'essay’s ready. MLA, prompt pinned, outline from ur notes. go'},
    {tabs:[['Canvas · CHEM 110','r',1],['Textbook ch. 7','y',0],['Scratch','',0]],url:'canvas.school.edu/courses/chem-110/assignments/7',
     html:`<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;height:100%;background:#F7F7F5"><div class="page" style="font-family:var(--f);font-size:12.5px;line-height:1.7;padding:18px"><b style="font-size:14px">Problem Set 7: Equilibrium</b><br><span style="color:var(--muted)">Due Mon 9:00 AM · 10 questions</span><br><br>1. Write K<sub>c</sub> for N₂ + 3H₂ ⇌ 2NH₃<br>2. At 500 K, K<sub>c</sub> = 0.061. Find…<br>3. Predict the shift when pressure…</div><div class="page" style="font-family:var(--f);font-size:12.5px;line-height:1.7;padding:18px"><b style="font-size:14px">Chapter 7 · p. 214</b><br><span style="color:var(--muted)">7.2 The equilibrium constant</span><br><br>For a general reaction aA + bB ⇌ cC + dD, the equilibrium constant expression is…</div></div>`,
     say:'problem set’s up, textbook’s on p. 214. closed the rest. ur welcome'},
    {tabs:[['Figma · Client deck','p',1],['Brief.pdf','r',0],['Spotify · focus','g',0]],url:'figma.com/design/client-deck',
     html:`<div style="display:grid;grid-template-columns:180px 1fr;height:100%;background:#2C2C2C"><div style="background:#1E1E1E;padding:14px;display:grid;gap:8px;align-content:start;color:#bbb;font-size:12px"><b style="color:#fff">Pages</b><span>Cover</span><span style="color:#fff">Problem</span><span>Solution</span><span>Pricing</span></div><div style="display:grid;place-items:center;padding:20px"><div style="background:#fff;border-radius:6px;width:min(420px,90%);aspect-ratio:16/9;padding:22px;font-size:13px;display:grid;align-content:space-between"><b style="font-size:20px;letter-spacing:-.02em">Problem</b><span style="color:var(--muted)">Teams lose 9 hrs a week to context switching</span></div></div></div>`,
     say:'deck + brief open. slack’s snoozed till 6, nobody needs u rn'}
  ];
  function rec(n){const r=recipes[n];$('#rec-tabs').innerHTML=tabsHTML(r.tabs);$('#rec-addr').textContent=r.url;
    $('#rec-body').innerHTML=r.html+`<div class="buddy"><div><div class="bub on"><span class="meta"><b>Bodi</b>· just now</span>${r.say}</div></div><span class="blob" aria-hidden="true"></span></div>`;
    $$('#rec-switch .utab').forEach(b=>b.setAttribute('aria-selected',String(+b.dataset.r===n)));}
  $$('#rec-switch .utab').forEach(b=>b.onclick=()=>rec(+b.dataset.r));
  rec(0);

  // how it works
  const how=[
    {cap:'Your morning plan',html:`<div class="cal" style="grid-template-columns:1fr"><div class="day"><h4>Today · 3 things</h4><div class="ev"><span class="tm">2:00</span><div class="bx g">Gym<small>kept</small></div></div><div class="ev"><span class="tm">4:00</span><div class="bx o">Essay draft<small>your sharpest hour</small></div></div><div class="ev"><span class="tm">8:00</span><div class="bx">Chem set<small>45 min</small></div></div></div></div>`},
    {cap:'A check-in, not a nag',html:`<div style="height:100%;background:#F7F7F5"></div><div class="buddy"><div><div class="bub on"><span class="meta"><b>Bodi</b>· 3:58 PM</span>yo essay in 2. want me to set u up?<div class="keys"><span class="key go">set me up <kbd>⏎</kbd></span><span class="key">gimme 5</span></div></div></div><span class="blob" aria-hidden="true"></span></div>`},
    {cap:'Ready in 6 seconds',html:GD('ENGL 102 Essay',`<div class="page" style="font-size:12px"><div class="hd"><span>Maya Chen</span><span>ENGL 102</span></div><div class="tt">The Cost of Convenience</div><div class="outline">Outline from your notes</div></div>`)},
    {cap:'Kept the lecture, closed the Shorts',html:`<div style="display:grid;place-items:center;height:100%;background:#F7F7F5;padding:16px"><div class="ui" style="max-width:300px"><div class="r"><span><span class="tag" style="color:var(--green);font-weight:600">Kept</span> YouTube · Lecture 7</span></div><div class="r"><span><span style="color:#C0392B;font-weight:600">Closed</span> youtube.com/shorts</span></div><div class="r"><span><span style="color:#C0392B;font-weight:600">Closed</span> reddit.com</span></div><div class="r"><span><span style="color:#B4461A;font-weight:600">Snoozed</span> Slack till 6</span></div></div></div>`},
    {cap:'What he learned this week',html:`<div style="display:grid;place-items:center;height:100%;background:#F7F7F5;padding:16px"><div class="ui" style="max-width:300px"><div class="r"><b>Week of Nov 23</b><span class="m">example</span></div><div class="r"><span>Locked in</span><b>14.5 hrs</b></div><div class="r"><span>Tasks done</span><b>9 of 11</b></div><div class="r"><span>Tabs closed</span><b>63</b></div><div class="r"><span class="m">tuesdays are rough. lighter plan next week?</span></div></div></div>`}
  ];
  function setHow(n){$('#how-body').innerHTML=how[n].html;$('#how-cap').textContent=how[n].cap;$$('.step').forEach(e=>e.classList.toggle('on',+e.dataset.h===n));}
  setHow(0);
  if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting)setHow(+e.target.dataset.h);});},{rootMargin:'-45% 0px -45% 0px'});$$('.step').forEach(e=>io.observe(e));}

  // stakes
  const terms={
    streak:['Finish the block, or your 12-day streak resets. Make it up by 9 PM and it’s safe.','<div class="who"><i style="background:#F0682A">🔥</i>Streak</div><div class="txt">12 days → 0 💀</div><span style="color:var(--muted);font-size:12px">Only if you skip and don’t make it up</span>'],
    friend:['Finish the block, or Bodi texts Sam. Make it up by 9 PM and it’s off.','<div class="who"><i>S</i>Sam · from Bodi</div><div class="txt">maya bailed on her essay block 💀 go check on her</div><span style="color:var(--muted);font-size:12px">Only sent if Maya skips and doesn’t make it up</span>'],
    app:['Finish the block, or TikTok is locked for 24 hours. Make it up by 9 PM and it’s off.','<div class="who"><i style="background:#1D1D1F">🔒</i>TikTok</div><div class="txt">locked till tmrw 4 PM. u made the deal</div><span style="color:var(--muted);font-size:12px">Emergency unlock has a 30 min cooldown</span>'],
    money:['Finish the block, or $10 goes to charity. Make it up by 9 PM and you keep it.','<div class="who"><i style="background:#2E8B57">$</i>Stake</div><div class="txt">$10 → Feeding America</div><span style="color:var(--muted);font-size:12px">Bodi keeps none of it. Refunds are one tap.</span>']};
  $$('.sopt').forEach(b=>b.onclick=()=>{$$('.sopt').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));const t=terms[b.dataset.k];$('#terms').textContent=t[0];$('#conseq').innerHTML=t[1];});


  // learning section reveal
  const reveal=['#notes','#does','#growth'].map(q=>$(q)).filter(Boolean);
  if(reduce||!('IntersectionObserver' in window)){reveal.forEach(e=>e.classList.add('in'));}
  else{const ro=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');ro.unobserve(e.target);}}),{threshold:.25});reveal.forEach(e=>ro.observe(e));}
  // waitlist funnel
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
    {q:'Real talk: what trips you up most?',key:'struggle',multi:true,opts:['Starting tasks','Staying on task','Remembering deadlines','Time blindness','Getting back after a distraction']},
    {q:'Which part of Bodi do you want most?',key:'want',multi:true,opts:['Setting up my work for me','Closing and blocking distractions','Planning my day','Tracking where my time goes','Someone keeping me accountable']},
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
    body.innerHTML=`<div class="done"><span class="blob" style="--s:52px" aria-hidden="true"></span><h3 id="f-title">You’re in${st.name?', '+esc(st.name):''}.</h3>
      <p class="lead">${paid?'Your spot’s locked. We’ll email you before you’re ever charged.':'You’re on the list. We’ll email when it’s your turn.'}</p>
      <p style="font-size:14px">Bring a friend, skip 10 spots. Brothers share.</p>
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
