(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

  /*@SAVE@*/

  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav=$('#nav'),solid=()=>nav.classList.toggle('solid',scrollY>24);solid();addEventListener('scroll',solid,{passive:true});
  // tells fn when el comes into view and when it leaves
  const seen=(el,fn,at=.3)=>new IntersectionObserver(es=>es.forEach(e=>fn(e.isIntersecting)),{threshold:at}).observe(el);

  // ---------- hero: one story on a loop. Each moment is [ms, what changes]; everything else is drawn from the state by css, so any step can be jumped to. It rests while off screen, paused, or with motion turned off ----------
  (function(){
    const demo=$('#demo'),typed=$('#typed'),time=$('#d-time'),lines=$('#lines'),cur=demo.querySelector('.cur'),view=demo.querySelector('.view'),btns=$$('#demo [data-go]'),pause=$('#d-pause'),tabs=$$('#demo [data-tab]');
    const TASK='Write the launch post',DOC=[['h5','1. The problem, in one line'],['p','Every team we spoke to loses a day a week to work nobody asked for.'],['h5','2. What we built'],['h5','3. Who it’s for'],['h5','4. Try it']],MORE='So we made one place where a request has to say who it’s for.';
    lines.innerHTML=DOC.map(([t])=>`<${t}></${t}>`).join('');const more=document.createElement('p');lines.children[2].after(more);
    const row=[...lines.children].filter(e=>e!==more);
    const JUNK='home j1 j2 j3',WORK='grp doc page notes';
    // text: the task box. doc: how many rows of the outline are in. more: the paragraph you add yourself. at: where the pointer goes
    const STORY=[
      {ms:4300,start:{tabs:JUNK,on:'home',pane:'home',pop:'',ticks:0,text:'',doc:0,more:false,clock:'45:00',timer:false,cam:'in'},cues:[
        [250,{text:TASK}],[950,{who:'you',at:'.go'}],[1450,{tap:'.go'}],[1600,{pop:'plan',cam:''}],[2700,{at:'.ok'}],[3650,{tap:'.ok'}],[3850,{pop:'work'}]]},
      {ms:6600,start:{text:TASK,cam:'',pop:'work'},cues:[
        [150,{tabs:'home j2 j3'}],[270,{tabs:'home j3'}],[390,{tabs:'home',ticks:1}],[650,{tabs:'grp doc',on:'doc',pane:'doc',who:'bodi',at:'.sheet h4'}],
        [1000,{doc:1,at:'#lines>:nth-child(1)'}],[1450,{doc:2}],[2350,{ticks:2,tabs:'grp doc page',on:'page',pane:'page',at:'.site b'}],[3150,{tabs:WORK,on:'notes',pane:'notes',ticks:3,at:'.pad p'}],
        [3950,{on:'doc',pane:'doc',doc:3,at:'#lines>:nth-child(3)'}],[4350,{doc:4}],[4650,{doc:5}],[5000,{ticks:4,timer:true,who:''}],[5700,{pop:''}]]},
      {ms:3500,start:{tabs:WORK,on:'doc',pane:'doc',doc:5,ticks:4,timer:true,pop:'',who:''},cues:[
        [150,{clock:'31:06'}],[900,{tabs:WORK+' x',on:'x',pane:'x'}],[1700,{pop:'nudge'}]]},
      {ms:4200,start:{tabs:WORK+' x',on:'x',pane:'x',pop:'nudge',clock:'31:06'},cues:[
        [450,{shut:true}],[800,{tabs:WORK,on:'doc',pane:'doc',pop:'done',shut:false}],[1200,{more:true,clock:'30:58'}]]}];
    let step=0,timers=[],raf=[],onScreen=false,paused=still,S={};
    const later=(f,ms)=>timers.push(setTimeout(f,ms)),clear=()=>{timers.forEach(clearTimeout);timers=[];raf.forEach(cancelAnimationFrame);raf=[];};
    const point=q=>{const el=demo.querySelector(q);if(!el)return;const a=el.getBoundingClientRect(),b=view.getBoundingClientRect(),x=Math.min(a.width*.55,a.width-24);cur.style.translate=`${a.left-b.left+Math.max(8,x)}px ${a.top-b.top+Math.min(a.height*.6,40)}px`;};
    // letters arrive a few at a time, so long lines take no longer than short ones
    const write=(el,text,ms)=>{const t0=performance.now();const tick=t=>{const n=Math.min(text.length,Math.ceil((t-t0)/ms*text.length));el.textContent=text.slice(0,Math.max(0,n));if(n<text.length)raf.push(requestAnimationFrame(tick));};raf.push(requestAnimationFrame(tick));};
    const secs=c=>{const[m,s]=c.split(':');return m*60+ +s;},say=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.round(n)%60).padStart(2,'0');
    const spin=(from,to,ms)=>{const t0=performance.now(),a=secs(from),b=secs(to);const tick=t=>{const k=Math.min(1,(t-t0)/ms);time.textContent=say(a+(b-a)*(1-(1-k)**3));if(k<1)raf.push(requestAnimationFrame(tick));};raf.push(requestAnimationFrame(tick));};
    function paint(p,play){
      const was=S;S={...S,...p};
      if('tabs'in p||'on'in p){const open=S.tabs.split(' ');tabs.forEach(t=>{t.classList.toggle('open',open.includes(t.dataset.tab));t.classList.toggle('on',t.dataset.tab===S.on);});}
      ['pane','pop','ticks','cam'].forEach(k=>{if(k in p)demo.dataset[k]=S[k];});
      if('shut'in p)demo.classList.toggle('shut',!!p.shut);if('timer'in p)demo.classList.toggle('timed',p.timer);
      if('text'in p){if(play&&p.text)write(typed,p.text,620);else typed.textContent=p.text;}
      if('doc'in p)row.forEach((e,i)=>{const full=DOC[i][1];if(i>=p.doc)e.textContent='';else if(play&&i===p.doc-1&&p.doc>(was.doc||0))write(e,full,i===1?750:280);else e.textContent=full;});
      if('more'in p){if(play&&p.more)write(more,MORE,2200);else more.textContent=p.more?MORE:'';}
      if('clock'in p){if(play&&was.clock&&secs(was.clock)-secs(p.clock)>60)spin(was.clock,p.clock,700);else time.textContent=p.clock;}
      if('who'in p){cur.dataset.who=p.who;}if(p.at)point(p.at);
      if(p.tap&&play){const el=demo.querySelector(p.tap);point(p.tap);cur.classList.add('tap');el.classList.add('hit');later(()=>{cur.classList.remove('tap');el.classList.remove('hit');},260);}
    }
    function show(i,play){
      clear();step=i;demo.dataset.step=i;$$('#demo .hit').forEach(e=>e.classList.remove('hit'));cur.classList.remove('tap');
      btns.forEach((b,k)=>{b.setAttribute('aria-pressed',String(k===i));});demo.style.setProperty('--ms',STORY[i].ms+'ms');
      // where the story stands by now, then this step's own opening
      const before=Object.assign({who:'',shut:false},...STORY.slice(0,i).flatMap(s=>[s.start,...s.cues.map(c=>c[1])]),STORY[i].start);delete before.at;delete before.tap;paint(before,false);
      if(!play){const end=Object.assign({},...STORY[i].cues.map(c=>c[1]),i===0?{pop:'plan',ticks:0}:i===1?{pop:'work'}:{},{who:''});delete end.at;delete end.tap;paint(end,false);return;}
      STORY[i].cues.forEach(([ms,p])=>later(()=>paint(p,true),ms));
      later(()=>show((i+1)%4,true),STORY[i].ms);
    }
    const run=()=>{const go=onScreen&&!paused;demo.classList.toggle('paused',paused);demo.classList.toggle('playing',go);pause.setAttribute('aria-label',paused?'Play the animations':'Pause the animations');if(go)show(step,true);else clear();};
    show(still?1:0,false);if(!still)paint(STORY[0].start,false);
    btns.forEach(b=>b.onclick=()=>{show(+b.dataset.go,!paused);track('cta_click',{location:'hero',label:'demo: '+b.textContent});});
    pause.onclick=()=>{paused=!paused;run();if(paused)show(step,false);};
    // the headline's last line changes every few seconds. The same pause button holds it, and reduced motion keeps the first one
    const words=$$('#turn>span');let word=0;
    setInterval(()=>{if(paused||document.hidden||scrollY>innerHeight)return;const old=words[word];word=(word+1)%words.length;words.forEach(w=>w.classList.toggle('off',w===old));old.classList.remove('on');words[word].classList.add('on');},2800);
    seen(demo,v=>{if(v!==onScreen){onScreen=v;run();}},.15);
  })();

  // ---------- work he sets up: a list of tabs beside one picture ----------
  (function(){
    const tabs=$$('.jobs [role=tab]'),stage=$('#job');
    const pick=(i,focus)=>{tabs.forEach((t,j)=>{t.setAttribute('aria-selected',String(i===j));t.tabIndex=i===j?0:-1;});stage.dataset.job=i;stage.setAttribute('aria-labelledby','jt'+i);if(focus)tabs[i].focus();};
    tabs.forEach((t,i)=>{t.onclick=()=>pick(i);t.onkeydown=e=>{const d={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];if(d){e.preventDefault();pick((i+d+tabs.length)%tabs.length,true);}};});
  })();

  // ---------- drift: the slope passes just above each heading, wherever the text wraps ----------
  (function(){
    const path=$('.path'),wrap=path.parentElement,h=$$('.climb h3');
    const fit=()=>{if(getComputedStyle(path).display==='none')return;const w=wrap.getBoundingClientRect(),W=document.documentElement.clientWidth;
      const p=h.map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top-w.top-34];}),top=Math.min(...p.map(q=>q[1]))-70,H=wrap.parentElement.getBoundingClientRect().bottom-w.top-top;
      path.style.setProperty('--path',top+'px');path.style.height=H+'px';path.setAttribute('viewBox',`0 0 ${W} ${H}`);
      const y=i=>p[i][1]-top,x=i=>p[i][0],s=x(1)-x(0);
      // a ridge: level under each step, steeper and rougher in between
      let d=`M0 ${y(0)+46}L${x(0)*.5} ${y(0)+18} ${x(0)} ${y(0)}`;
      [0,1].forEach(i=>{const X=x(i),Y=y(i),D=y(i+1)-Y;d+=` ${X+s*.52} ${Y-6} ${X+s*.6} ${Y+D*.24} ${X+s*.67} ${Y+D*.2} ${X+s*.8} ${Y+D*.72} ${X+s*.86} ${Y+D*.68} ${X+s*.96} ${Y+D}`;});
      d+=` ${x(2)+s*.6} ${y(2)-6} ${x(2)+s*.74} ${y(2)-34} ${x(2)+s*.84} ${y(2)-28} ${W} ${y(2)-66}`;path.querySelector('.edge').setAttribute('d',d);path.querySelector('.fill').setAttribute('d',d+`V${H}H0z`);};
    fit();new ResizeObserver(fit).observe(wrap);document.fonts&&document.fonts.ready.then(fit);
  })();

  // ---------- the focus clock really runs, while you look at it ----------
  (function(){
    const t=$('#q-time'),bar=$('#q-bar');let left=1499,id;
    seen($('.quiet'),v=>{clearInterval(id);if(v)id=setInterval(()=>{left=left>0?left-1:1500;t.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');bar.style.width=(1500-left)/15+'%';},1000);});
  })();

  // ---------- selective blocking: the same pages, judged against whichever task you pick ----------
  (function(){
    const btns=$$('[data-q]'),rows=$$('#q-list li'),task=$('#q-task'),NAMES=['Write the launch post','Fix the sign-up bug'];
    const set=i=>{btns.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));task.textContent=NAMES[i];rows.forEach(r=>{const open=r.dataset.open[i]==='1';r.classList.toggle('no',!open);r.querySelector('em').textContent=open?'Open':'Shut';});};
    btns.forEach(b=>b.onclick=()=>{set(+b.dataset.q);track('cta_click',{location:'other',label:'blocking: '+b.textContent});});set(0);
  })();

  // ---------- the calendar: the day moves on by itself until you pick a moment ----------
  (function(){
    const cal=$('#cal'),btns=$$('[data-cal]'),now=$('#cal-now'),AT=[540,605,622,1010];let d=0,id,mins=AT[0],raf,held=still;
    const say=m=>`${(Math.floor(m/60)+11)%12+1}:${String(Math.floor(m%60)).padStart(2,'0')}`,put=m=>{mins=m;now.textContent=say(m);cal.style.setProperty('--now',(m-540)/60);};
    const move=to=>{cancelAnimationFrame(raf);if(still)return put(to);const from=mins,t0=performance.now(),ms=Math.min(1300,400+Math.abs(to-from)*4);const tick=t=>{const k=Math.min(1,(t-t0)/ms),e=k<.5?2*k*k:1-(2-2*k)**2/2;put(from+(to-from)*e);if(k<1)raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);};
    const set=i=>{d=i;cal.dataset.d=i;btns.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));move(AT[i]);};
    btns.forEach(b=>b.onclick=()=>{held=true;clearInterval(id);set(+b.dataset.cal);track('cta_click',{location:'other',label:'calendar: '+b.firstChild.textContent});});
    put(AT[0]);$('#d-pause').addEventListener('click',()=>clearInterval(id));
    seen(cal,v=>{clearInterval(id);cal.classList.toggle('in',v||cal.classList.contains('in'));if(v&&!held)id=setInterval(()=>{if(!$('#demo').classList.contains('paused'))set((d+1)%4);},3800);},.25);
  })();

  /*@FUNNEL@*/

  // the last box on the page: carry the task into the sign-up
  $('#ask').addEventListener('submit',e=>{e.preventDefault();const task=$('#ask-t').value.trim();if(!JOINED)send({stage:'click',plan:'free',page:'index',cur:CUR});open('free',false,task);});
})();
