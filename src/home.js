(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

  /*@SAVE@*/

  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav=$('#nav'),menu=$('#menu');let was=scrollY;
  // on phones the header steps aside while you read down, and comes back as soon as you scroll up
  const solid=()=>{nav.classList.toggle('solid',scrollY>24);if(Math.abs(scrollY-was)>6){nav.classList.toggle('away',scrollY>was&&scrollY>200);was=scrollY;}};solid();addEventListener('scroll',solid,{passive:true});
  $('#menu-o').onclick=()=>menu.showModal();$('#menu-x').onclick=()=>menu.close();$$('#menu a').forEach(a=>a.addEventListener('click',()=>menu.close()));
  // tells fn when el comes into view and when it leaves
  const seen=(el,fn,at=.3)=>new IntersectionObserver(es=>es.forEach(e=>fn(e.isIntersecting)),{threshold:at}).observe(el);

  const el=(t,c,h)=>{const e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e;},root=document.documentElement,L='<svg class="lan" viewBox="0 0 64 76" aria-hidden="true"><use href="#lantern"/></svg>';
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
  // one switch stops everything that moves by itself. Parts add themselves to onPause
  let paused=still;const onPause=[],setPaused=v=>{paused=v;root.classList.toggle('paused',v);$('#d-pause').setAttribute('aria-label',v?'Play the animations':'Pause the animations');onPause.forEach(f=>f());};
  $('#d-pause').onclick=()=>setPaused(!paused);

  // ---------- the overview film: loads when it comes on screen, plays silently while on screen ----------
  (function(){
    const box=$('#film-box'),v=$('#film-v'),pb=$('#film-p'),sb=$('#film-s'),lite=still||!!(navigator.connection&&navigator.connection.saveData);
    let inView=false,want=!lite;
    const src=()=>{if(!v.src)v.src=matchMedia('(max-width:760px)').matches?'film/overview-3-s.mp4':'film/overview-3.mp4';};
    const sync=()=>{if(want&&inView&&!document.hidden){src();v.play().catch(()=>{});}else v.pause();};
    const draw=()=>{const on=!v.paused;box.classList.toggle('playing',on);pb.setAttribute('aria-label',on?'Pause the film':'Play the film');};
    const sound=on=>{v.muted=!on;v.loop=!on;box.classList.toggle('loud',on);$('span',sb).textContent=on?'Sound off':'Sound on';};
    ['play','pause'].forEach(e=>v.addEventListener(e,draw));
    pb.onclick=()=>{want=v.paused;inView=inView||want;sync();};
    // sound starts the story again from the top, plays it once, then goes back to a silent loop
    sb.onclick=()=>{const on=v.muted;sound(on);if(on){src();v.currentTime=0;want=inView=true;sync();}};
    v.addEventListener('ended',()=>{sound(false);want=!lite&&!paused;v.currentTime=0;sync();});
    onPause.push(()=>{want=!paused&&!lite;sync();});document.addEventListener('visibilitychange',sync);
    if(!lite)new IntersectionObserver((es,o)=>{if(es.some(e=>e.isIntersecting)){src();v.preload='auto';o.disconnect();}},{rootMargin:'0px'}).observe(box);
    seen(box,x=>{inView=x;sync();},.3);
  })();

  // ---------- the valley: the section in the middle of the screen picks the painting ----------
  (function(){
    const world=$('#world'),pics=Object.fromEntries($$('#world>i').map(e=>[e.dataset.w,e])),secs=$$('[data-scene]'),small=matchMedia('(max-aspect-ratio:4/5)'),order=secs.map(s=>s.dataset.scene),boat=$('#boat'),foot=$('.foot');
    const load=n=>{const p=pics[n],u=`url(scenes/${n}${small.matches?'-s':''}.webp)`;if(p&&p.dataset.u!==u){p.dataset.u=u;p.style.backgroundImage=u;}};small.addEventListener('change',()=>Object.entries(pics).forEach(([n,p])=>p.dataset.u&&load(n)));
    let now=-1,busy=false;
    const draw=()=>{busy=false;const h=innerHeight,mid=h*.55;let i=secs.findIndex(s=>{const r=s.getBoundingClientRect();return r.top<=mid&&r.bottom>mid;});if(i<0)i=secs.length-1;
      const s=secs[i],r=s.getBoundingClientRect(),p=clamp((mid-r.top)/r.height);
      if(!still){world.style.setProperty('--py',((.5-p)*3).toFixed(2)+'%');world.style.setProperty('--ps',(1.03+p*.05).toFixed(4));
        // he rows out of the first screen, and back in for the last one
        const out=clamp(scrollY/h),back=clamp(secs[secs.length-1].getBoundingClientRect().top/h),W=innerWidth*.62;boat.style.setProperty('--sail',(out<1?out*W:-back*W).toFixed(1));boat.style.setProperty('--bo',out<1?1-out**3:back<1?1:0);}
      else boat.style.setProperty('--bo',i===0||i===secs.length-1?1:0);
      // the picture leaves with the last section, so the footer slides over nothing
      world.style.transform=`translateY(${Math.min(0,foot.getBoundingClientRect().top-h)}px)`;
      if(i!==now){now=i;load(order[i]);load(order[i+1]);load(order[i-1]);Object.entries(pics).forEach(([n,e])=>{e.classList.toggle('on',n===order[i]);e.style.opacity='';});world.classList.remove('scrub');world.style.setProperty('--dim',s.dataset.dim);}
      if(s.id==='planning'){load('dusk');world.classList.add('scrub');pics.dawn.style.opacity=1;pics.dusk.style.opacity=clamp((p-.5)/.34).toFixed(3);}};
    const ask=()=>{if(!busy){busy=true;requestAnimationFrame(draw);}};addEventListener('scroll',ask,{passive:true});addEventListener('resize',ask);load('aurora');load('dusk');draw();
    // small warm lights drifting up, and away from the pointer
    const c=$('#motes'),x=c.getContext('2d');let W,H,raf,mx=-999,my=-999,m=[];const size=()=>{W=c.width=innerWidth;H=c.height=innerHeight;const n=Math.min(46,Math.round(W/30));m=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,r:.7+Math.random()*1.9,s:.08+Math.random()*.24,a:Math.random()*7}));};size();addEventListener('resize',size);
    if(matchMedia('(pointer:fine)').matches)addEventListener('pointermove',e=>{mx=e.clientX;my=e.clientY;},{passive:true});
    const tick=t=>{x.clearRect(0,0,W,H);for(const p of m){p.y-=p.s;p.x+=Math.sin(t/2600+p.a)*.16;const dx=p.x-mx,dy=p.y-my,d=dx*dx+dy*dy;if(d<16000){const k=(1-d/16000)*1.6;p.x+=dx/126*k;p.y+=dy/126*k;}if(p.y<-8){p.y=H+8;p.x=Math.random()*W;}const g=.25+.3*Math.sin(t/900+p.a*3);x.fillStyle=`rgba(255,206,130,${g>0?g:0})`;x.beginPath();x.arc(p.x,p.y,p.r,0,7);x.fill();}raf=requestAnimationFrame(tick);};
    const go=()=>{cancelAnimationFrame(raf);if(!paused&&!document.hidden)raf=requestAnimationFrame(tick);else x.clearRect(0,0,W,H);};onPause.push(go);document.addEventListener('visibilitychange',go);go();
  })();

  // ---------- the headline's last line ----------
  (function(){const words=$$('#turn>span');let word=0;setInterval(()=>{if(paused||document.hidden||scrollY>innerHeight)return;const old=words[word];word=(word+1)%words.length;words.forEach(w=>w.classList.toggle('off',w===old));old.classList.remove('on');words[word].classList.add('on');},2800);})();

  // ---------- getting distracted: press the app. The first time he nudges, then he pushes it off the screen, then he sits on it. css draws every state from data-on ----------
  (function(){
    const sec=$('#how'),app=$('#g-app'),say=$('#g-say'),sub=$('#g-sub'),row=$('#g-b'),flood=sec.querySelector('.gm-f'),firms=$$('.gm-n [data-f]'),apps=$$('.gm-l [data-l]'),NAME={yt:'YouTube',ig:'Instagram',x:'X',rd:'Reddit'};
    let k='yt',firm=1,timer=0,clock=0,noes=0,held=false;const n=()=>NAME[k],wait=(f,ms)=>{clearTimeout(timer);timer=setTimeout(f,still?0:ms);};
    const talk=(t,s,acts)=>{held=held&&document.activeElement===document.body||row.contains(document.activeElement)||document.activeElement===app;say.textContent=t;say.classList.toggle('clock',/^\d+:/.test(t));sub.textContent=s||'';if(!still)[say,sub].forEach(e=>{e.style.animation='none';void e.offsetWidth;e.style.animation='';});
      row.replaceChildren(...(acts||[]).map(([l,f])=>{const b=el('button','',l);b.type='button';b.onclick=f;return b;}));if(held)(row.firstChild||app).focus({preventScroll:true});};
    const on=v=>{sec.dataset.on=v;app.disabled=!['','back','lock'].includes(v);},setFirm=f=>{firm=f;sec.dataset.firm=f;firms.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.f===f)));};
    // the app's own colour grows out of its icon until it is the whole screen
    const measure=()=>{const a=app.getBoundingClientRect(),s=sec.getBoundingClientRect(),v={t:a.top-s.top,r:s.right-a.right,b:s.bottom-a.bottom,l:a.left-s.left,x:a.left-s.left+a.width/2,y:a.top-s.top+a.height/2};for(const i in v)flood.style.setProperty('--'+i,v[i]+'px');};
    const dare=()=>talk(...[,['Go on. Open '+n()+'.','You said you’d write the launch post.'],['Open it again.','See what happens this time.'],['Third time lucky?','I wouldn’t.']][firm]);
    const reset=f=>{clearTimeout(timer);clearInterval(clock);noes=0;on('');setFirm(f);dare();};
    function open(){
      clearTimeout(timer);
      if(sec.dataset.on==='lock'){app.classList.remove('no');void app.offsetWidth;app.classList.add('no');return;}
      if(firm===3){on('lock');locked('It’s shut until the post is done.');return;}
      measure();on('open');
      if(firm===1){talk('Is this for the launch post?','',[['No, take me back',()=>reset(2)],['It is, honest',()=>{talk('Then it stays open.','I only shut the things that aren’t for the task.',[['I’m done with it',()=>reset(2)]]);}]]);return;}
      talk('Nope.','');wait(()=>{on('push');wait(()=>{on('back');setFirm(3);talk('Closed it for you.','You can try once more.');},1700);},1000);}
    const locked=s=>talk(n()+' can wait.',s,[['I need it for something',why],['Start again',()=>reset(1)]]);
    function why(){talk('Go on then. What for?','',[['The demo clip',()=>talk('Fine. Five minutes.','I’ll check that’s what you’re doing.',[['Open '+n(),visit]])],['I’m just bored',()=>{noes++;if(noes>1)talk('Still no.','It’s all yours when the post is done.',[['Start again',()=>reset(1)]]);else talk('Honest, but no.','Finish the post, then it’s all yours.',[['Ask again',why],['Start again',()=>reset(1)]]);}]]);}
    function visit(){let s=300;const show=()=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;measure();on('open');talk(show(),'Then it shuts itself.',[['I’m done with it',()=>{reset(1);talk('Quicker than you said. Good.','');}]]);say.setAttribute('aria-live','off');clearInterval(clock);clock=setInterval(()=>{if(sec.dataset.on!=='open'){clearInterval(clock);return;}if(!paused&&!document.hidden&&s>0)say.textContent=(s--,show());if(!s)reset(1);},1000);setTimeout(()=>say.setAttribute('aria-live','polite'),500);}
    app.onclick=()=>{open();track('cta_click',{location:'other',label:'distracted: '+n()+' '+firm});};
    apps.forEach(b=>b.onclick=()=>{k=b.dataset.l;sec.dataset.app=k;apps.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));app.setAttribute('aria-label','Open '+n());sec.querySelectorAll('.gm-f use,.gm-t use').forEach(u=>u.setAttribute('href','#l-'+k));on('');dare();});
    firms.forEach(b=>b.onclick=()=>reset(+b.dataset.f));
    addEventListener('resize',()=>{if(sec.dataset.on==='open')measure();});seen(sec,v=>v&&sec.classList.add('seen'),.35);
  })();

  // ---------- the clock runs while you look at it, and pages drift through its light ----------
  (function(){
    const sec=$('.sky-s'),t=$('#q-time'),list=$('#q-list'),rows=[...list.children],btns=$$('[data-q]'),task=$('#q-task'),NAMES=['Write the launch post','Fix the sign-up bug'];let left=1499,q=0,raf,last=0,off=0,vis=false,w=[],total=1;
    setInterval(()=>{if(!vis||paused||document.hidden)return;left=left>0?left-1:1500;t.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');},1000);
    const judge=(r,on)=>{const open=r.dataset.open[q]==='1';r.classList.toggle('yes',on&&open);r.classList.toggle('no',on&&!open);r.querySelector('em').textContent=open?'Open':'Shut';};
    const measure=()=>{w=rows.map(r=>r.offsetWidth+40);total=Math.max(w.reduce((a,b)=>a+b,0),innerWidth+420);};
    const place=()=>{let x=-off;const mid=innerWidth*.52,gap=(total-w.reduce((a,b)=>a+b,0))/rows.length;rows.forEach((r,i)=>{const c=((x+320)%total+total)%total-320,centre=c+w[i]/2;x+=w[i]+gap;const past=clamp((mid-centre)/(innerWidth*.36)),on=centre<mid+40;judge(r,on);const no=on&&r.dataset.open[q]!=='1';r.style.transform=`translate3d(${c}px,${no?past*past*150:Math.sin(c/170)*7}px,0) rotate(${no?-past*15:0}deg)`;r.style.opacity=no?1-past*.95:1;});};
    const tick=now=>{const d=Math.min(50,now-last);last=now;off=(off+d*.075)%total;place();raf=requestAnimationFrame(tick);};
    const list_=matchMedia('(max-width:760px)'),run=()=>{cancelAnimationFrame(raf);const flat=paused||list_.matches;list.classList.toggle('flat',flat);if(flat){rows.forEach(r=>judge(r,true));return;}measure();place();if(vis)raf=requestAnimationFrame(n=>{last=n;tick(n);});};
    btns.forEach(b=>b.onclick=()=>{q=+b.dataset.q;btns.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));task.textContent=NAMES[q];if(paused||list_.matches)rows.forEach(r=>judge(r,true));else place();track('cta_click',{location:'other',label:'blocking: '+b.textContent});});
    onPause.push(run);addEventListener('resize',run);seen(sec,v=>{vis=v;run();},.05);document.fonts&&document.fonts.ready.then(run);run();
  })();

  // ---------- the day: scrolling carries the sun from 8:30 to 6 through eight moments. Something moves the whole way, so it never feels stuck ----------
  (function(){
    const sec=$('#planning'),cal=$('#cal'),arc=$('#arc'),svg=arc.querySelector('svg'),path=svg.querySelector('path'),lit=$('#arc-on'),sun=$('#sun'),now=$('#cal-now'),btns=$$('[data-cal]'),cards=$$('.cd'),N=8,AT=[510,522,534,548,604,611,950,1046,1072],timer=$('#cx-t'),tn=$('#cx-n'),ts=$('#cx-s');
    const DAY=[[565,'Stand-up',0,''],[612,'Launch post',1,'10:10'],[693,'Sign-up bug',1,'11:35'],[762,'Lunch',0,''],[822,'Email tools',1,'1:40'],[900,'Investor call',0,''],[962,'Beta users',1,'4:00']];
    const evs=DAY.map(([m,t,work,at])=>{const e=el('div','ev'+(work?' job':''),(work?L:'<i></i>')+`<b>${t}</b>`+(at?`<small>${at}</small>`:''));e.dataset.m=m;arc.append(e);return e;}),last=evs[6],dots=evs.filter(e=>!e.matches('.job')),jobs=evs.filter(e=>e.matches('.job'));
    const say=m=>`${(Math.floor(m/60)+11)%12+1}:${String(Math.floor(m%60)).padStart(2,'0')}`;
    const at=m=>{const t=(m-510)/570,W=innerWidth,H=cal.clientHeight,pad=W>760?.07:.08;return [W*(pad+t*(1-2*pad)),H*((W>760?.66:.335)-(W>760?.47:.17)*Math.pow(Math.sin(Math.PI*clamp(t,.0,1)),.62))];};
    let d=-1,cur=-1,want=0,going=false,run=[0];
    const lay=()=>{let p='',px,py;run=[0];for(let m=510;m<=1080;m+=6){const[x,y]=at(m);if(p)run.push(run[run.length-1]+Math.hypot(x-px,y-py));px=x;py=y;p+=(p?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);}path.setAttribute('d',p);lit.setAttribute('d',p);lit.setAttribute('pathLength','1');evs.forEach(e=>{const m=e===last&&d>5?1022:+e.dataset.m,[x,y]=at(m);e.style.left=x+'px';e.style.top=y-(innerWidth>760?26:16)+'px';});};
    const along=m=>{const i=(m-510)/6,k=Math.floor(i);return (run[k]+(run[Math.min(k+1,run.length-1)]-run[k])*(i-k))/run[run.length-1];};
    const draw=()=>{const f=Math.min(cur*N,N-.0001),k=Math.floor(f),p=f-k,s=clamp((p-.06)/.72);
      // the long stretch from the launch post to the call waits a moment, then sweeps
      const mins=AT[k]+(AT[k+1]-AT[k])*(k===5?p**2.6:p),[x,y]=at(mins);sun.style.transform=now.style.transform=`translate(${x}px,${y}px)`;now.textContent=say(mins);lit.style.strokeDashoffset=1-along(mins);
      cal.style.setProperty('--p',s.toFixed(3));btns.forEach((b,i)=>b.style.setProperty('--f',i<k?1:i>k?0:p.toFixed(3)));
      // meetings land with the calendars, work lands when he plans
      dots.forEach((e,i)=>e.classList.toggle('wait',k===0&&s<.12+i*.3));jobs.forEach((e,i)=>e.classList.toggle('wait',k<2||k===2&&s<.12+i*.24));
      evs.forEach(e=>{const m=+e.dataset.m,l=e===last;e.classList.toggle('past',!l&&mins>m+44&&k<7);e.classList.toggle('now',k===7&&e.matches('.job')||k>3&&k<7&&!l&&mins>=m-8&&mins<=m+44||k===3&&e===evs[4]||k===6&&l);});
      if(k===5){const j=mins<690?[690,'Launch post','Locked in until 11:30']:mins<765?[765,'Sign-up bug','Locked in until 12:45']:mins<815?[0,'Lunch','He stops for your break']:mins<900?[900,'Email tools','Locked in until 3:00']:[0,'Investor call','Meetings never lock you in'];
        tn.textContent=j[1];ts.textContent=j[2];const r=(j[0]-mins)*60;timer.textContent=j[0]?`${Math.floor(r/60)}:${String(Math.floor(r%60)).padStart(2,'0')}`:'Off';}
      if(k!==d){const was=d;d=k;cal.dataset.d=k;cards.forEach((e,i)=>{e.classList.toggle('on',i===k);e.classList.toggle('gone',i<k);});btns.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)));last.querySelector('small').textContent=k>5?'5:00':'4:00';if(was<0||(was>5)!==(k>5))lay();}};
    // the picture trails the scroll by a breath, so wheel clicks turn into one glide
    const step=()=>{const gap=want-cur;cur=Math.abs(gap)<.0004||still?want:cur+gap*.16;draw();if(cur!==want)requestAnimationFrame(step);else going=false;};
    const read=()=>{const r=sec.getBoundingClientRect();want=clamp(-r.top/(r.height-innerHeight));if(cur<0||r.top>innerHeight||r.bottom<0){if(cur!==want){cur=want;draw();}return;}if(!going){going=true;requestAnimationFrame(step);}};
    addEventListener('scroll',read,{passive:true});addEventListener('resize',()=>{lay();read();});
    btns.forEach(b=>b.onclick=()=>{const i=+b.dataset.cal,h=sec.offsetHeight-innerHeight,y=sec.getBoundingClientRect().top+scrollY;scrollTo({top:y+h*(i+(i===5?.5:.8))/N,behavior:still?'auto':'smooth'});track('cta_click',{location:'other',label:'calendar: '+b.textContent});});
    lay();read();
  })();

  // ---------- pricing on phones: one plan at a time ----------
  $$('.which button').forEach(b=>b.onclick=()=>{$('.plans').dataset.w=b.dataset.w;$$('.which button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});

  // ---------- groups: lanterns rise to their score, and a room you can step into ----------
  (function(){
    const rise=$('#rise'),room=$('#room'),t=$('#room-t'),s=$('#room-s'),b=$('#room-b');let up=false,left=2700,id;
    seen(rise,v=>{if(!v||up)return;up=true;rise.classList.add('up');if(still)return;const t0=performance.now(),n=$$('#rise strong'),tick=now=>{const k=clamp((now-t0)/1700),e=1-(1-k)**3;n.forEach(x=>x.textContent=Math.round(x.dataset.n*e));if(k<1)requestAnimationFrame(tick);};tick(t0);},.25);
    b.onclick=()=>{const go=!room.classList.contains('in');room.classList.toggle('in',go);clearInterval(id);b.textContent=go?'Leave':'Join';left=2700;const put=()=>{t.textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;};if(go){put();s.textContent='You, Tom and Priya are in';id=setInterval(()=>{if(!paused){left--;put();}},1000);}else{t.textContent='Tom opened a room';s.textContent='45 minutes, everyone on the same clock';}track('cta_click',{location:'other',label:'room: '+(go?'join':'leave')});};
  })();

  // ---------- the widgets fill in when you reach them ----------
  (function(){
    const dots=$('#dots'),sites=$('.sites');let r=7;const rnd=()=>(r=r*16807%2147483647)/2147483647;
    for(let i=0;i<84;i++){const e=el('i'),w=Math.floor(i/7),day=i%7,streak=i>=66&&i<80,k=streak?.55+rnd()*.45:rnd()<(day>4?.62:.2)-w*.014?0:.2+rnd()*(.45+w*.035);if(i<80&&k)e.style.cssText=`--k:${Math.min(1,k).toFixed(2)};--w:${w*55+day*18}ms`;if(i===79)e.className='today';dots.append(e);}
    [dots,sites].forEach(e=>seen(e,v=>v&&e.classList.add('in'),.3));
  })();
  if(still)setPaused(true);

  /*@FUNNEL@*/

  // the box at the top and the one at the end: carry the task into the sign-up
  [['#try','#try-t'],['#ask','#ask-t']].forEach(([f,i])=>$(f).addEventListener('submit',e=>{e.preventDefault();const task=$(i).value.trim();if(!JOINED)send({stage:'click',plan:'free',page:'index',cur:CUR});open('free',false,task);}));
})();
