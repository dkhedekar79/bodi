(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

  /*@SAVE@*/

  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav=$('#nav'),solid=()=>nav.classList.toggle('solid',scrollY>24);solid();addEventListener('scroll',solid,{passive:true});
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
    const src=()=>{if(!v.src)v.src=matchMedia('(max-width:760px)').matches?'film/overview-s.mp4':'film/overview.mp4';};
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

  // ---------- the desk: one story on a loop. Each moment is [ms, what changes]; css draws every state, so any step can be jumped to ----------
  const POSTS=[['Dev','@dev','hot take: nobody needs a second monitor','linear-gradient(135deg,#F2A047,#D9704F)',''],['clips daily','@clips','he did NOT see that coming','linear-gradient(135deg,#8E75D6,#4C5FB5)','linear-gradient(160deg,#4C5FB5,#D9704F 90%)'],['Ana','@ana','thread on how I organise my desk, 1/34','linear-gradient(135deg,#86D5B2,#2F8C86)','']];
  const xFeed=()=>POSTS.map(([n,h,t,a,b])=>`<div class="post"><i style="--a:${a}"></i><div><b>${n}<small>${h}</small></b><p>${t}</p>${b?`<u style="--b:${b}"></u>`:''}</div></div>`).join('');

  // ---------- the game: open something you shouldn't, and he answers a little more firmly each time ----------
  (function(){
    const play=$('#play'),feed=$('#p-feed'),text=$('#p-t'),btns=$('#p-b'),face=$('#p-face'),ask=$('#p-ask'),title=$('#p-h'),steps=$$('#ladder li'),bar=play.querySelector('.p-bad .wb');let lv=0,app='yt',busy,touched=false;
    const g=(a,b)=>`linear-gradient(145deg,${a},${b})`,NAME={yt:'YouTube',x:'X',rd:'Reddit',nf:'Netflix'},FEED={
      yt:()=>'<div class="thumbs">'+[['10 desks that changed my life','14:02','#F2A047','#8E3B5E'],['I tried waking up at 4am','22:40','#2F8C86','#1C2F57'],['Top 10 goals of the season','10:31','#4FA463','#1D4F3A'],['He built a house from cheese','31:15','#FFD068','#C9702F']].map(([t,l,a,b])=>`<div><u style="--b:${g(a,b)}" data-t="${l}"></u><p>${t}</p></div>`).join('')+'</div>',x:xFeed,
      rd:()=>'<div class="rows">'+[['12.4k','What’s a small thing that made your life better?'],['8.1k','My cat has opinions about the new sofa'],['5.7k','Is a hot dog a sandwich, final answer'],['3.2k','I made a map of every bakery in town'],['2.9k','People who left their job to farm, how is it?']].map(([n,t])=>`<p><b>${n}</b>${t}</p>`).join('')+'</div>',
      nf:()=>'<div class="reel"><h5>Still watching?</h5>'+[['#7B2E3B','#1A0D1F'],['#2B5C86','#0E1B33'],['#C97B3A','#3B1E1C'],['#3E7F6B','#0F2A2B'],['#8E75D6','#231B47'],['#D9704F','#4A1B2B']].map(([a,b])=>`<u style="--b:${g(a,b)}"></u>`).join('')+'</div>'};
    const say=(t,mood,b)=>{text.textContent=t;face.src=`bodi/mood/mood-${mood}-256.webp`;put(btns,b);},put=(at,b)=>{at.replaceChildren(...(b||[]).map(([t,f])=>{const e=el('button','',t);e.type='button';e.onclick=()=>{touched=true;f();};return e;}));};
    const light=n=>steps.forEach((s,i)=>s.classList.toggle('lit',i===n-1)),on=v=>{play.dataset.on=v;},wait=(f,ms)=>{clearTimeout(busy);busy=setTimeout(f,ms);};
    const away=(then)=>{on('push');wait(()=>{on('');then&&then();},still?0:1500);};
    const focusIn=e=>{const b=e.querySelector('button');if(b&&play.contains(document.activeElement)||document.activeElement===document.body)b&&b.focus({preventScroll:true});};
    function open(a,byHand){
      app=a;const n=NAME[a];lv=Math.min(3,lv+1);play.dataset.lv=lv;light(lv);clearTimeout(busy);
      if(lv<3){feed.innerHTML=FEED[a]();while(bar.childNodes.length>3)bar.lastChild.remove();bar.append(el('b','fi f-'+(a==='yt'?'yt':a==='rd'?'rd':'x'),a==='yt'?'▶':n[0]),n);on('');void play.offsetWidth;on('in');}
      if(lv===1)say(`That’s ${n}. 31 minutes left on the launch post.`,'encourage',[['Back to it',()=>away(()=>say('Nice. Now try that again.','proud'))],['It’s for this',()=>away(()=>say('Then I’ll leave it open. In here, try another one.','amused'))]]);
      if(lv===2){say(`${n}? Not now.`,'unimpressed');wait(()=>{away(()=>say(`Closed ${n}. You were on part two. One more and it’s locked.`,'proud',[['Undo',()=>say('In the real thing, that brings your tab back.','amused')]]));},still?300:900);}
      if(lv===3){title.textContent=n+' can wait.';lock();on('lock');}
      if(byHand)track('cta_click',{location:'other',label:'game: '+n+' '+lv});}
    function lock(){light(3);ask.innerHTML='<p>31 minutes to go on the launch post.</p>';const b=el('div','p-b');ask.append(b);put(b,[['Back to work',reset],['I need it for something',why]]);}
    function why(){light(4);ask.innerHTML='<p>What for, and how long?</p>';const b=el('div','p-b');ask.append(b);put(b,[['The launch video, 5 min',()=>answer('I need our launch video for the post. 5 minutes.','Fair enough. Five minutes, and I’m watching. Then it shuts.')],['I’m just bored',()=>answer('I’m just bored.','Honest, but no. 31 minutes, then it’s all yours.')]]);focusIn(b);}
    function answer(q,a){ask.innerHTML=`<q>${q}</q><p aria-live="polite">${a}</p>`;const b=el('div','p-b');ask.append(b);put(b,[['Back to work',reset],['Ask again',why]]);focusIn(b);}
    function reset(){lv=0;play.dataset.lv=0;on('');light(0);say('Welcome back. Go again if you like.','watch');}
    $$('.apps [data-app]').forEach(b=>b.onclick=()=>{touched=true;if(play.dataset.on==='push')return;if(lv===3)lv=0;open(b.dataset.app,true);});
    // so the section isn't empty for people who only look: the first one opens by itself
    let once=false;seen(play,v=>{if(v&&!once&&!paused){once=true;setTimeout(()=>{if(!touched&&!paused)open('yt',false);},1500);}},.6);
  })();

  // ---------- the clock runs while you look at it, and pages drift through its light ----------
  (function(){
    const sec=$('.sky-s'),t=$('#q-time'),list=$('#q-list'),rows=[...list.children],btns=$$('[data-q]'),task=$('#q-task'),NAMES=['Write the launch post','Fix the sign-up bug'];let left=1499,q=0,raf,last=0,off=0,vis=false,w=[],total=1;
    setInterval(()=>{if(!vis||paused||document.hidden)return;left=left>0?left-1:1500;t.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');},1000);
    const judge=(r,on)=>{const open=r.dataset.open[q]==='1';r.classList.toggle('yes',on&&open);r.classList.toggle('no',on&&!open);r.querySelector('em').textContent=open?'Open':'Shut';};
    const measure=()=>{w=rows.map(r=>r.offsetWidth+40);total=Math.max(w.reduce((a,b)=>a+b,0),innerWidth+420);};
    const place=()=>{let x=-off;const mid=innerWidth*.52,gap=(total-w.reduce((a,b)=>a+b,0))/rows.length;rows.forEach((r,i)=>{const c=((x+320)%total+total)%total-320,centre=c+w[i]/2;x+=w[i]+gap;const past=clamp((mid-centre)/(innerWidth*.36)),on=centre<mid+40;judge(r,on);const no=on&&r.dataset.open[q]!=='1';r.style.transform=`translate3d(${c}px,${no?past*past*150:Math.sin(c/170)*7}px,0) rotate(${no?-past*15:0}deg)`;r.style.opacity=no?1-past*.95:1;});};
    const tick=now=>{const d=Math.min(50,now-last);last=now;off=(off+d*.075)%total;place();raf=requestAnimationFrame(tick);};
    const run=()=>{cancelAnimationFrame(raf);const flat=paused;list.classList.toggle('flat',flat);if(flat){rows.forEach(r=>judge(r,true));return;}measure();place();if(vis)raf=requestAnimationFrame(n=>{last=n;tick(n);});};
    btns.forEach(b=>b.onclick=()=>{q=+b.dataset.q;btns.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));task.textContent=NAMES[q];if(paused)rows.forEach(r=>judge(r,true));else place();track('cta_click',{location:'other',label:'blocking: '+b.textContent});});
    onPause.push(run);addEventListener('resize',run);seen(sec,v=>{vis=v;run();},.05);document.fonts&&document.fonts.ready.then(run);run();
  })();

  // ---------- the day: scrolling carries the sun from 9 to 6 ----------
  (function(){
    const sec=$('#planning'),cal=$('#cal'),arc=$('#arc'),svg=arc.querySelector('svg'),path=svg.querySelector('path'),sun=$('#sun'),now=$('#cal-now'),btns=$$('[data-cal]'),AT=[540,605,622,950],STOP=[0,.3,.52,.9];
    const DAY=[[565,'Stand-up',0,''],[612,'Launch post',1,'10:10'],[693,'Sign-up bug',1,'11:35'],[762,'Lunch',0,''],[822,'Email tools',1,'1:40'],[900,'Investor call',0,''],[962,'Beta users',1,'4:00']];
    const evs=DAY.map(([m,t,work,at])=>{const e=el('div','ev',(work?L:'<i></i>')+t+(at?`<small>${at}</small>`:''));e.dataset.m=m;arc.append(e);return e;}),last=evs[6];
    const say=m=>`${(Math.floor(m/60)+11)%12+1}:${String(Math.floor(m%60)).padStart(2,'0')}`;
    const at=m=>{const t=(m-540)/540,W=innerWidth,H=cal.clientHeight,pad=W>760?.07:.08;return [W*(pad+t*(1-2*pad)),H*((W>760?.66:.335)-(W>760?.47:.17)*Math.pow(Math.sin(Math.PI*clamp(t,.0,1)),.62))];};
    let d=-1,mins=540;
    const lay=()=>{let p='';for(let m=540;m<=1080;m+=6){const[x,y]=at(m);p+=(p?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);}path.setAttribute('d',p);evs.forEach(e=>{const m=e===last&&d===3?1022:+e.dataset.m,[x,y]=at(m);e.style.left=x+'px';e.style.top=y-(innerWidth>760?26:16)+'px';});};
    const draw=()=>{const r=sec.getBoundingClientRect(),p=clamp(-r.top/(r.height-innerHeight));let k=0;while(k<3&&p>=STOP[k+1])k++;
      // time runs evenly between the moments, so the sun never jumps
      const a=STOP[k],b=k<3?STOP[k+1]:1,to=k<3?AT[k+1]:990;mins=AT[k]+(to-AT[k])*clamp((p-a)/(b-a));const[x,y]=at(mins);sun.style.transform=now.style.transform=`translate(${x}px,${y}px)`;now.textContent=say(mins);
      evs.forEach(e=>{const m=+e.dataset.m;e.classList.toggle('past',mins>m+44&&e!==last);e.classList.toggle('now',mins>=m-8&&mins<=m+44&&e!==last);});
      if(k!==d){d=k;cal.dataset.d=k;btns.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)));last.querySelector('small').textContent=k===3?'5:00':'4:00';lay();}};
    let busy=false;addEventListener('scroll',()=>{if(!busy){busy=true;requestAnimationFrame(()=>{busy=false;const r=sec.getBoundingClientRect();if(r.top<innerHeight&&r.bottom>0)draw();});}},{passive:true});addEventListener('resize',()=>{lay();draw();});
    btns.forEach(b=>b.onclick=()=>{const i=+b.dataset.cal,h=sec.offsetHeight-innerHeight,y=sec.getBoundingClientRect().top+scrollY;scrollTo({top:y+h*(STOP[i]+(i?.02:0)),behavior:still?'auto':'smooth'});track('cta_click',{location:'other',label:'calendar: '+i});});
    lay();draw();
  })();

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
