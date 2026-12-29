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

  // ---------- one loop draws the page. Each part adds a function: (now, seconds since the last frame, or 0 while paused) ----------
  // Things tied to the scroll follow it at any time. Things that move by themselves use dt, so the pause button stops them.
  const parts=[],vh=()=>innerHeight,box=e=>e.getBoundingClientRect(),near=(r,m=0)=>r.top<vh()+m&&r.bottom>-m,lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);
  // how far a tall section has scrolled, 0 when its pinned screen locks and 1 when it lets go. It trails the wheel by a breath, so clicks turn into one glide
  const glide=sec=>{let v=null,l=0;return ()=>{const r=box(sec),t=-r.top/Math.max(1,r.height-vh()),n=performance.now(),k=1-Math.exp(-Math.min(300,n-l)/110);l=n;v=v===null||still||Math.abs(t-v)>1.5?t:v+(t-v)*k;return v;};};

  // ---------- the lake: up over the hero, down through the page, and away again at the end ----------
  let bubble=()=>{};
  (function(){
    const world=$('#world'),sea=$('#sea'),sh=$('#sh'),bd=$('#bd'),boat=$('#boat'),foot=$('.foot'),end=$('#s-cta'),bed=$('#trust'),after=$('#pricing'),secs=$$('[data-depth]'),pics=Object.fromEntries($$('#world>i').map(e=>[e.dataset.w,e])),small=matchMedia('(max-aspect-ratio:4/5)');
    const file={sh:'shallow',bd:'bed'},load=(e,n)=>{const u=`url(scenes/${n}${small.matches?'-s':''}.webp)`;if(e.dataset.u!==u){e.dataset.u=u;e.style.backgroundImage=u;}};
    // the wave repeats every 1200, which is how far css slides it
    $$('.wave path').forEach((p,k)=>{const i=k?1:0;let d='';for(let x=0;x<=2400;x+=20)d+=`${d?'L':'M'}${x} ${(38+Math.sin(x/1200*Math.PI*2*(i?2:3))*(i?13:17)+Math.sin(x/1200*Math.PI*2*(i?5:7))*5).toFixed(1)}`;p.setAttribute('d',k<2?d+'V150H0Z':d);});
    load(pics.aurora,'aurora');
    let D=0;
    parts.push((now,dt)=>{const h=vh(),er=box(end).top,fr=box(foot).top,up=ease(clamp((scrollY/h-.06)/.8)),down=ease(clamp((h*1.02-er)/(h*.92))),lvl=up*(1-down);
      if(lvl>0||scrollY>h*.02){load(sh,file.sh);load(bd,file.bd);}
      if(er<h*3)load(pics.dawn,'dawn');const dawn=er<h*2;pics.dawn.classList.toggle('on',dawn);pics.aurora.classList.toggle('on',!dawn);
      sea.style.transform=`translate3d(0,${((1-lvl)*(h+160)-96*lvl).toFixed(1)}px,0)`;sea.style.visibility=lvl>0?'visible':'hidden';
      world.style.setProperty('--dim',.05);if(!still){const p=dawn?clamp(er/h,-1,1):-clamp(scrollY/h);world.style.setProperty('--py',(p*1.5).toFixed(2)+'%');}
      // he rows out of the first screen, and back in for the last one
      const out=clamp(scrollY/h),back=clamp(er/h),W=innerWidth*.62;boat.style.setProperty('--sail',(still?0:dawn?-back*W:out*W).toFixed(1));boat.style.setProperty('--bo',dawn?(back<1?1:0):1-out**3);
      world.style.transform=`translateY(${Math.min(0,fr-h)}px)`;
      // depth: read between the middles of the two nearest sections
      let a=null,b=null;for(const s of secs){const r=box(s),m=r.top+r.height/2-h/2,v=+s.dataset.depth;if(m<=0)a=[m,v];else{b=[m,v];break;}}
      D=a&&b?lerp(a[1],b[1],-a[0]/(b[0]-a[0])):(a||b)[1];
      sh.style.transform=`translate3d(0,${(-D*62).toFixed(2)}%,0)`;sh.style.opacity=clamp(1.15-D*1.1).toFixed(3);sea.style.setProperty('--ry',clamp(.95-D*1.2).toFixed(3));
      const tr=box(bed),ar=box(after);bd.style.transform=`translate3d(0,${(ar.top<h?clamp((h-ar.top)/(h*.9)):1-clamp((h-tr.top)/(h*1.05)))*115}%,0)`;});
    // small lights and bubbles in the water; over the hero, the same warm lights as before
    const c=$('#motes'),x=c.getContext('2d'),c2=$('#sea-c'),x2=c2.getContext('2d');let W,H,m=[],bub=[],mx=-999,my=-999;
    const size=()=>{W=c.width=c2.width=innerWidth;H=c.height=c2.height=innerHeight;m=Array.from({length:Math.min(46,Math.round(W/30))},()=>({x:Math.random()*W,y:Math.random()*H,r:.7+Math.random()*1.9,s:.08+Math.random()*.24,a:Math.random()*7}));};size();addEventListener('resize',size);
    if(matchMedia('(pointer:fine)').matches)addEventListener('pointermove',e=>{mx=e.clientX;my=e.clientY;},{passive:true});
    bubble=(bx,by,n=1,spread=14)=>{if(paused)return;for(let i=0;i<n&&bub.length<170;i++)bub.push({x:bx+(Math.random()-.5)*spread,y:by+(Math.random()-.5)*spread,r:1.5+Math.random()**2*11,v:50+Math.random()*90,a:Math.random()*7,l:1});};
    let was=scrollY;
    parts.push((now,dt)=>{const dy=scrollY-was;was=scrollY;
      if(scrollY<H||box(end).top<H){x.clearRect(0,0,W,H);if(!paused)for(const p of m){p.y-=p.s*dt*60;p.x+=Math.sin(now/2600+p.a)*.16;const dx=p.x-mx,d2=p.y-my,d=dx*dx+d2*d2;if(d<16000){const k=(1-d/16000)*1.6;p.x+=dx/126*k;p.y+=d2/126*k;}if(p.y<-8){p.y=H+8;p.x=Math.random()*W;}const g=.25+.3*Math.sin(now/900+p.a*3);x.fillStyle=`rgba(255,206,130,${g>0?g:0})`;x.beginPath();x.arc(p.x,p.y,p.r,0,7);x.fill();}}
      if(sea.style.visibility==='hidden')return;x2.clearRect(0,0,W,H);
      // specks: they slide with the scroll, near ones faster, which is what makes it feel deep
      x2.fillStyle='#BFF3F0';if(!paused)for(const p of m){const k=p.r/2.6;p.sy=(((p.sy??p.y)-dy*k*.5-dt*6*k)%H+H)%H;x2.globalAlpha=(.12+.3*k)*(.6+.4*Math.sin(now/1300+p.a));x2.beginPath();x2.arc(p.x+Math.sin(now/2100+p.a)*14,p.sy,p.r*.9,0,7);x2.fill();}
      x2.lineWidth=1.2;x2.strokeStyle='#D8FFFA';if(dt&&Math.random()<dt*1.3)bubble(Math.random()*W,H+10,2,40);
      bub=bub.filter(b=>{b.y-=b.v*dt+dy*.75;b.x+=Math.sin(now/260+b.a)*b.r*.09;b.l-=dt*.16;if(b.y<-20||b.y>H+400||b.l<=0)return false;x2.globalAlpha=Math.min(1,b.l*2)*.6;x2.beginPath();x2.arc(b.x,b.y,b.r,0,7);x2.stroke();x2.globalAlpha*=.8;x2.beginPath();x2.arc(b.x-b.r*.35,b.y-b.r*.35,b.r*.18+.3,0,7);x2.fill();return true;});x2.globalAlpha=1;});
  })();

  // ---------- the headline's last line ----------
  (function(){const words=$$('#turn>span');let word=0;setInterval(()=>{if(paused||document.hidden||scrollY>innerHeight)return;const old=words[word];word=(word+1)%words.length;words.forEach(w=>w.classList.toggle('off',w===old));old.classList.remove('on');words[word].classList.add('on');},2800);})();


  // ---------- going under: down from the top left, along the bottom, and up and out ----------
  (function(){
    const sec=$('.dive'),sw=$('#swim');
    parts.push((now,dt)=>{const r=box(sec);if(!near(r,200))return;const h=vh(),W=innerWidth,p=clamp((h*.62-r.top)/(r.height-h*.35)),q=1-p,A=[-.22*W,-.1*h],B=[.3*W,1.5*h],C=[1.25*W,.5*h],at=i=>q*q*A[i]+2*q*p*B[i]+p*p*C[i],v=i=>2*q*(B[i]-A[i])+2*p*(C[i]-B[i]),x=at(0),y=at(1),a=Math.atan2(v(1),v(0));
      sw.style.transform=`translate3d(${x.toFixed(1)}px,${(y+(paused?0:Math.sin(now/420)*7)).toFixed(1)}px,0) rotate(${(a*57.3*.8+(paused?0:Math.sin(now/210)*2.2)).toFixed(2)}deg)`;
      if(dt&&p>.02&&p<.98&&Math.random()<dt*26){const L=sw.offsetWidth*.42;bubble(x-Math.cos(a)*L,y-Math.sin(a)*L+r.top*0,1,46);}});
  })();

  // ---------- the film: a box that floats up with the scroll. It starts from the top when you reach it, and plays silently while you can see it ----------
  (function(){
    const sec=$('#features'),bx=$('#film-box'),v=$('#film-v'),sb=$('#film-s'),lite=still||!!(navigator.connection&&navigator.connection.saveData);let on=false,k=null;
    if(lite)v.controls=true;
    const src=()=>{if(!v.src)v.src=matchMedia('(max-width:760px)').matches?'film/overview-4-s.mp4':'film/overview-4.mp4';};if(lite)v.addEventListener('play',src);if(lite)src();
    const sync=()=>{if(on&&!document.hidden&&!paused&&!lite){src();v.play().catch(()=>{});}else v.pause();};
    const sound=s=>{v.muted=!s;v.loop=!s;sec.classList.toggle('loud',s);sb.querySelector('span').textContent=s?'Sound off':'Sound on';};
    // sound starts the story again from the top, plays it once, then goes back to a silent loop
    sb.onclick=()=>{const s=v.muted;sound(s);if(s){src();v.currentTime=0;v.play().catch(()=>{});}};
    v.addEventListener('ended',()=>{sound(false);v.currentTime=0;sync();});onPause.push(sync);document.addEventListener('visibilitychange',sync);
    parts.push((now,dt)=>{const r=box(sec),h=vh();if(near(r,h)&&v.preload==='none'&&!lite){src();v.preload='auto';}
      if(near(r,h*.3)){const t=clamp((h-r.top)/(h*.95)),u=still?1:ease(t);k=k===null||still?u:k+(u-k)*.16;const q=1-k;bx.style.transform=`perspective(1600px) translate3d(0,${(q*120+(dt?Math.sin(now/1500)*5*k:0)).toFixed(1)}px,0) rotateX(${(q*16).toFixed(2)}deg) scale(${(1-q*.22).toFixed(4)})`;}
      const b=box(bx),seen=Math.min(b.bottom,h)-Math.max(b.top,0),see=seen>b.height*(on?.25:.45);if(see!==on){on=see;if(on){if(!lite&&v.readyState)v.currentTime=0;}else if(!v.muted)sound(false);sync();}});
  })();

  // ---------- the set-up: types a task, floats up what it needs, starts the clock, then takes the next one ----------
  (function(){
    const sec=$('#setup'),txt=$('#set-t'),out=$('#set-o'),clk=$('#set-c');
    const TASKS=[['Write the launch post',['doc','Draft started'],['no','Your launch notes'],['gh','What shipped']],['Fix the sign-up bug',['gh','The right file'],['no','The bug report'],['yt','A video that helps']],['Plan next week',['gc','Your calendar'],['no','Your task list'],['doc','A plan, drafted']]];
    let i=0,T=0,made=-1;const pops=()=>[...out.children],spring=t=>t<=0?0:1-Math.exp(-5.5*t)*Math.cos(9*t);
    const build=()=>{made=i;out.innerHTML=TASKS[i].slice(1).map(([l,t])=>`<div class="pop"><b><svg viewBox="0 0 24 24"><use href="#l-${l}"/></svg></b><span>${t}</span></div>`).join('');};build();
    const draw=()=>{const name=TASKS[i][0],typed=name.length*.05,END=typed+6.4,close=clamp((T-END)/.5);if(made!==i)build();
      txt.textContent=close?name.slice(0,Math.ceil(name.length*(1-close))):name.slice(0,Math.floor(T/.05));
      pops().forEach((e,k)=>{const t=T-typed-.25-k*.32,s=spring(t);e.style.opacity=close?1-close:clamp(t*5);e.style.transform=`translate3d(${Math.sin(T*1.3+k*2)*7}px,${((1-s)*vh()*.42+Math.sin(T*1.7+k*1.4)*9-close*70).toFixed(1)}px,0) scale(${(.7+.3*Math.min(1.1,s)+close*.35).toFixed(3)})`;});
      const c=T-typed-1.5;clk.classList.toggle('go',c>0&&!close);const s=c>0?1500-Math.floor(c):1500;clk.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;if(T>END+.8){T=0;i=(i+1)%TASKS.length;}};
    if(still)T=4;draw();
    parts.push((now,dt)=>{const r=box(sec);if(!dt||r.top>vh()*.7||r.bottom<0)return;const a=T;T+=dt;draw();TASKS[i].slice(1).forEach((_,k)=>{const at=TASKS[i][0].length*.05+.45+k*.32;if(a<at&&T>=at){const e=out.children[k],q=e&&box(e);if(q)bubble(q.left+q.width/2,q.top+q.height*.6,9,q.width*.8);}});});
  })();

  // ---------- bait: he comes along the lines with the scissors ----------
  (function(){
    const sec=$('#how'),pin=$('#bait'),hk=$$('.hk'),sn=$('#snip'),ask=pin.querySelector('.ask'),go=glide(sec);let k=-1;
    // where the tip of the scissors is, as shares of the screen, at each point of the scroll
    const PATH=[[0,-.1,.85],[.2,-.05,.75],[.3,.3,.44],[.46,.3,.4],[.53,.352,.24],[.62,.36,.22],[.74,.6,.12],[.84,1.25,-.1]];
    parts.push((now,dt)=>{const r=box(sec);if(!near(r,100))return;const p=clamp(go(),-.4,1.2),h=vh(),W=innerWidth,n=p<.24?0:p<.5?1:p<.76?2:3;
      hk.forEach((e,i)=>e.style.setProperty('--up',(1-ease(clamp((p+.34-i*.05)/.3))+clamp(p)*(i%2?.05:-.04)).toFixed(3)));
      let i=0;while(i<PATH.length-2&&p>PATH[i+1][0])i++;const A=PATH[i],B=PATH[i+1],t=ease(clamp((p-A[0])/(B[0]-A[0]))),w=sn.offsetWidth,x=lerp(A[1],B[1],t)*W-w*.93,y=lerp(A[2],B[2],t)*h-w*.12+(paused?0:Math.sin(now/700)*9);
      sn.style.transform=`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(paused?0:Math.sin(now/900)*3).toFixed(2)}deg)`;ask.style.transform=`translate3d(${Math.min(W*.425,W-ask.offsetWidth-16).toFixed(1)}px,${(h*.5+(paused?0:Math.sin(now/700)*6)).toFixed(1)}px,0)`;
      if(n!==k){const was=k;k=n;pin.dataset.k=n;hk.forEach((e,j)=>{const cut=n>2||n===2&&j===1;if(cut&&!e.classList.contains('cut')&&was>=0){const q=box(e);bubble(q.left,q.bottom,16,110);}e.classList.toggle('cut',cut);});}});
  })();

  // ---------- the day: seven jobs on a current. Scrolling takes them through the eight things he does with a calendar ----------
  (function(){
    const sec=$('#planning'),pin=$('#cal'),cur=$('#cur'),paths=[...cur.querySelectorAll('path')],sw=cur.querySelector('.swim'),srcs=[...cur.querySelectorAll('.src')],say=cur.querySelector('.say'),tick=$('#cal-t'),done=cur.querySelector('.wrapd'),names=[...pin.querySelectorAll('.cal-n li')],go=glide(sec),out=t=>1-(1-t)**3;
    // name, is it work, time, which calendar it came from, where it floats before he sorts the day, and where it goes
    const CAL=[['Stand-up',0,'9:15',0,.64,.08],['Launch post',1,'10:10',1,.24,.22],['Sign-up bug',1,'11:35',1,.9,.36],['Lunch',0,'12:45',2,.38,.49],['Email tools',1,'1:40',1,.77,.62],['Investor call',0,'3:00',0,.1,.76],['Beta users',1,'4:00',1,.51,.89]];
    const make=(c,h)=>{const e=el('div',c,h);cur.append(e);return e;};
    const evs=CAL.map(([t,w,at])=>make('fe'+(w?' w':''),`${w?L:''}<i></i><span>${t}</span><small>${at}</small>`)),bits=[['Collect','25 min'],['Compare','45 min'],['Decide','15 min']].map(([t,m])=>make('fe w bit',`${L}<i></i><span>${t}</span><small>${m}</small>`));
    const bar=make('run','<span>Investor call</span><em>+55 min</em>'),week=[3,2,3,2,4].map((n,d)=>make('wk',Array.from({length:n},(_,i)=>i>1&&d>3?L.replace('"lan"','"lan off"'):L).join('')+`<small>${['Mon','Tue','Wed','Thu','Fri'][d]}</small>`));
    let ph=0,k=-1,run=0;
    const put=(e,x,y,o,s=1,extra='')=>{e.style.opacity=o.toFixed(3);e.style.visibility=o<.01?'hidden':'';if(o>=.01)e.style.transform=`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${s.toFixed(3)})${extra}`;};
    const draw=(now,dt)=>{const p=still?Math.round(clamp(go())*8-.5)+.7:go()*8.35,n=clamp(Math.floor(p),0,7),W=cur.clientWidth,H=cur.clientHeight,WW=Math.max(W,1080),px=clamp(p,-3,9);
      // at(i): how far step i has come in, 0 to 1. on(i) falls away again when the next one starts
      const at=(i,d=.5)=>ease(clamp((p-i)/d)),on=i=>at(i,.35)*(1-at(i+1,.35));ph+=dt*.5;
      const focus=[.5,.5,.5,.62,.22,.22,.85,.5],q=clamp(p-n>.5?1:(p-n)*2),fx=n?lerp(focus[n-1],focus[n],ease(q)):focus[0],cam=clamp(W/2-fx*WW,W-WW,0);
      const wave=x=>H*.56+Math.sin(x/WW*5.2+ph+px*.5)*H*.075+Math.sin(x/WW*2.1-ph*.6)*H*.03;
      paths.forEach((e,i)=>{let d='';for(let x=-40;x<=W+40;x+=W/36)d+=(d?'L':'M')+x.toFixed(0)+' '+(wave(x-cam)-[34,0,66][i]-(i===1?0:Math.sin(x/W*4+i)*16)).toFixed(1);e.setAttribute('d',d);e.style.strokeDashoffset=(-(px*240+ph*60)*(1+i*.12)).toFixed(0);});
      if(n!==k){k=n;pin.dataset.k=n;names.forEach((e,i)=>e.classList.toggle('on',i===n));}names[n].style.setProperty('--f',clamp(p-n).toFixed(3));
      // 0: three calendars pour their things in
      const sx=[.18,.5,.82].map(f=>cam+WW*f),sy=H*.12;srcs.forEach((e,i)=>{const a=out(clamp((p+.75-i*.12)/.5)),o=a*(1-at(1,.3));put(e,W*[.18,.5,.82][i],sy-(1-a)*80-at(1,.3)*60,o);});
      const rise=at(7,.3),sort=at(1,.4),plan=at(2,.6),split=at(3,.45)*(1-at(4,.4)),slip=at(6,.5)*(1-at(7,.3));
      evs.forEach((e,i)=>{const [,w,,s,a,b]=CAL[i],inn=out(clamp((p+.4-i*.055)/.5)),x0=lerp(W*[.18,.5,.82][s],cam+WW*a,inn),X=lerp(x0,cam+WW*b,ease(clamp(plan*1.5-i*.07)))+(i===6?slip*WW*.05:0),Y=lerp(sy+40,wave(X-cam),inn)-Math.sin(ease(clamp(plan*1.5-i*.07))*Math.PI)*H*.13*(i%2?1:-.6)-(i===6?Math.sin(slip*Math.PI)*H*.2:0);
        const dim=i===1?1-.55*(split+slip):i===4?(1-split)*(1-.55*Math.max(on(4),on(5),slip)):i===5?(1-slip)*(1-.6*Math.max(split,on(4),on(5))):(1-.6*Math.max(on(4),split,i===6?0:slip))*(1-(i===2?1:.7)*on(5)),hot=i===1?Math.max(on(4)*.5,on(5)):i===6?slip:0;
        e.style.setProperty('--w',(w?sort:0).toFixed(3));e.style.setProperty('--t',plan.toFixed(3));put(e,X,Y-rise*H*.3,Math.min(clamp(inn*3),dim)*(1-rise)*(i===3||i===5?1-split:1),1+hot*.32);e.classList.toggle('hot',hot>.5);});
      evs[6].lastChild.textContent=slip>.5?'5:00':'4:00';
      bits.forEach((e,i)=>{const x=cam+WW*(.615+(i-1)*.085*split);e.style.setProperty('--w',1);e.style.setProperty('--t',1);put(e,x,wave(x-cam)-Math.sin(split*Math.PI)*H*.06,clamp(split*2-.3),.8+.35*split);});
      {const x=cam+WW*.76,w=WW*(.03+.11*slip);bar.style.width=w.toFixed(0)+'px';put(bar,x-WW*.035,wave(x-cam)-22,clamp(slip*3));}
      {const x=cam+WW*.22,y=wave(x-cam),a=clamp(on(4)*2-1);put(say,clamp(x+WW*.045,16,W-say.offsetWidth-16),y-H*.42+(1-a)*40,a,.8+.2*a);const b=clamp(on(5)*2-1);if(b>.5)run+=dt;const s=4800-Math.floor(clamp(p-5)*900+run);tick.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;put(tick,Math.min(x+WW*.07,W-tick.offsetWidth-16),y-H*.36+(1-b)*50,b);}
      week.forEach((e,i)=>{const a=out(clamp((p-7.05-i*.06)/.5)),x=W/2+(i-2)*Math.min(W*.17,190);put(e,x,wave(x-cam)-26+(1-a)*H*.5+(dt?Math.sin(now/900+i)*4:0),clamp(a*2));});put(done,W/2,H*.86,at(7.35,.3));
      // he swims under it all, to wherever the work is
      const S=[-.12,.3,.66,.45,.1,.1,.88,1.25],g=n?lerp(S[n-1],S[n],ease(clamp((p-n)/.6))):S[0],bx=(n<1&&p<1)?lerp(-.3,S[0],0):g,w=sw.offsetWidth,x=cam+WW*bx+(n>0&&n<7?(p-n-.5)*WW*.03:0),y=wave(x-cam)+H*.31;
      sw.style.transform=`translate3d(${(x-w/2).toFixed(1)}px,${(y-w*.2+(dt?Math.sin(now/400)*4:0)).toFixed(1)}px,0) rotate(${(Math.sin(now/210)*(dt?1.8:0)-4).toFixed(2)}deg)`;return [x-w*.45,y];};
    parts.push((now,dt)=>{const r=box(sec);if(!near(r,60))return;const [x,y]=draw(now,dt);if(dt&&Math.random()<dt*7)bubble(x,box(cur).top+y,1,24);});
  })();

  // ---------- the crew: near ones pass you faster, and the scores count up once ----------
  (function(){
    const sec=$('#groups'),li=$$('#jel li'),K=[.05,.16,.1,.02];
    parts.push(()=>{const r=box(sec);if(!near(r,300)||still)return;const c=r.top+r.height/2-vh()/2;li.forEach((e,i)=>e.style.setProperty('--py',(c*K[i]*2).toFixed(1)));});
    let up=still;seen($('#jel'),v=>{if(!v||up)return;up=true;const t0=performance.now(),n=$$('#jel strong'),tick=now=>{const k=clamp((now-t0)/1700),e=1-(1-k)**3;n.forEach(x=>x.textContent=Math.round(x.dataset.n*e));if(k<1)requestAnimationFrame(tick);};requestAnimationFrame(tick);},.1);
  })();

  // ---------- the week: loose lights gather into every number and the grid at once, as the section comes in ----------
  (function(){
    const sec=$('.lit'),c=$('#lit'),x=c.getContext('2d'),caps=[...$('#lit-c').children],FONT='-apple-system,"SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
    // what to spell, the middle of it, and the most room it may take, as shares of the screen. null is the grid of days
    const WIDE=[['15h',.245,.46,.36,.36],[null,.7,.455,.46,.3],['88%',.19,.79,.2,.145],['9 to 11',.5,.79,.235,.145],['14 days',.81,.79,.235,.145]],TALL=[['15h',.5,.3,.8,.17],[null,.5,.51,.86,.17],['88%',.27,.7,.4,.085],['14 days',.72,.7,.44,.085],['9 to 11',.5,.86,.7,.085]];
    // twelve weeks of days, 0 to 3 for how much focus
    const DAYS='021330013220122310233301322012331023330133320233310233330333313332'.padEnd(84,'3');
    let W=0,H=0,ps=[],D=1,cols=[],g0=0,lt=0;
    const size=()=>{D=Math.min(1.5,devicePixelRatio||1);W=Math.round(c.clientWidth);H=Math.round(c.clientHeight);c.width=W*D;c.height=H*D;const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d',{willReadFrequently:true});g.textAlign='center';g.textBaseline='alphabetic';
      const spots=[];(W<900?TALL:WIDE).forEach(([t,cx,cy,w,h],i)=>{const mw=w*W,mh=h*H,X=cx*W,Y=cy*H,cap=caps[W<900?[0,1,2,4,3][i]:i];let base;
        if(t){let s=mh/.72;g.font=`700 ${s}px ${FONT}`;const m=g.measureText(t).width;if(m>mw){s*=mw/m;g.font=`700 ${s}px ${FONT}`;}g.clearRect(0,0,W,H);g.fillText(t,X,Y+s*.36);base=Y+s*.38;
          const d=g.getImageData(0,0,W,H).data,step=i?2:3,a=[];for(let y=Math.max(0,Math.floor(Y-mh));y<Math.min(H,Y+mh);y+=step)for(let q=0;q<W;q+=step)if(d[(y*W+q)*4+3]>128)a.push([q,y]);const k=Math.min(1,(i?1500:2300)/a.length);for(const z of a)if(Math.random()<k)spots.push([z[0]+Math.random()*step,z[1]+Math.random()*step,i===2||i===4?1:0,1]);}
        else{const u=Math.min(mw/12,mh/7),L0=X-u*6,T0=Y-u*3.5;base=T0+u*7;for(let j=0;j<84;j++){const v=+DAYS[j],n=[4,12,24,40][v];for(let z=0;z<n;z++)spots.push([L0+(Math.floor(j/7)+.1+Math.random()*.74)*u,T0+(j%7+.1+Math.random()*.74)*u,v>2?0:1,.4+v*.2]);}}
        cap.style.left=X+'px';cap.style.top=base+Math.min(18,H*.014)+'px';});
      ps=spots.map(([tx,ty,k,b])=>({tx,ty,k,b,sx:Math.random()*W,sy:Math.random()*H,a:Math.random()*7,r:1.5+Math.random()**2*(W<900?1.6:2.6),d:Math.random()}));cols=[0,1].map(k=>ps.filter(p=>p.k===k));};
    let ready=false;addEventListener('resize',()=>ready&&size());
    // the scroll gathers them: loose while the section is coming in, whole by the time it fills the screen
    parts.push((now,dt)=>{const r=box(sec);if(!near(r,100))return;if(!ready){ready=true;size();}const h=vh(),aim=still?1:clamp((h*1.05-r.top)/(h*.68));g0=still||Math.abs(aim-g0)>.9?aim:g0+(aim-g0)*(1-Math.exp(-Math.min(200,now-lt)/70));lt=now;
      x.setTransform(D,0,0,D,0,0);x.clearRect(0,0,W,H);cols.forEach((l,k)=>{x.fillStyle=k?'#8BE3F0':'#FFCF86';for(const p of l){const e=ease(clamp(g0*1.45-p.d*.45)),q=1-e,X=p.tx+(p.sx-p.tx)*q+Math.sin(now/1100+p.a)*(q*46+.7)+Math.sin(e*Math.PI)*60*Math.sin(p.a),Y=p.ty+(p.sy-p.ty)*q+Math.cos(now/1300+p.a*2)*(q*40+.7);x.globalAlpha=p.b*(.74+.26*Math.sin(now/600+p.a*3-p.tx/160));x.fillRect(X,Y,p.r,p.r);}});x.globalAlpha=1;
      $('#lit-c').style.opacity=clamp(g0*4-3);});
  })();

  // ---------- run it. While paused or on a hidden tab only the scroll moves things ----------
  (function(){
    let last=performance.now(),id=0;const frame=now=>{const dt=paused?0:Math.min(.05,(now-last)/1000);last=now;for(const f of parts)f(now,dt);id=document.hidden?0:requestAnimationFrame(frame);};
    const go=()=>{if(!id&&!document.hidden){last=performance.now();id=requestAnimationFrame(frame);}};document.addEventListener('visibilitychange',go);go();
  })();
  if(still)setPaused(true);

  /*@FUNNEL@*/

  // the box at the top carries the task into the sign-up
  $('#try').addEventListener('submit',e=>{e.preventDefault();const task=$('#try-t').value.trim();if(!JOINED)send({stage:'click',plan:'free',page:'index',cur:CUR});open('free',false,task);});
})();
