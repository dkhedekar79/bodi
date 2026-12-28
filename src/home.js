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
  const glide=sec=>{let v=null;return ()=>{const r=box(sec),t=-r.top/Math.max(1,r.height-vh());v=v===null||still||Math.abs(t-v)>1.5?t:v+(t-v)*.14;return v;};};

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

  // ---------- the film: it grows out of a bubble with the scroll, and plays silently while you can see it ----------
  (function(){
    const sec=$('#features'),pin=sec.querySelector('.pin'),v=$('#film-v'),sb=$('#film-s'),lite=still||!!(navigator.connection&&navigator.connection.saveData),go=glide(sec);let on=false;
    if(lite)v.controls=true;
    const src=()=>{if(!v.src)v.src=matchMedia('(max-width:760px)').matches?'film/overview-3-s.mp4':'film/overview-3.mp4';};if(lite)v.addEventListener('play',src);if(lite)src();
    const sync=()=>{if(on&&!document.hidden&&!paused&&!lite){src();v.play().catch(()=>{});}else v.pause();};
    const sound=s=>{v.muted=!s;v.loop=!s;sec.classList.toggle('loud',s);sb.querySelector('span').textContent=s?'Sound off':'Sound on';};
    // sound starts the story again from the top, plays it once, then goes back to a silent loop
    sb.onclick=()=>{const s=v.muted;sound(s);if(s){src();v.currentTime=0;v.play().catch(()=>{});}};
    v.addEventListener('ended',()=>{sound(false);v.currentTime=0;sync();});onPause.push(sync);document.addEventListener('visibilitychange',sync);
    parts.push(now=>{const r=box(sec);if(!near(r,vh()*.5)){if(on){on=false;if(!v.muted)sound(false);sync();}return;}src();if(v.preload==='none'&&!lite)v.preload='auto';
      const t=go(),h=vh(),W=innerWidth,full=Math.hypot(W,h)/2+4,small=Math.min(W,h)*.2,g=ease(clamp((t+.45)/.72)),o=ease(clamp((t-.8)/.32)),R=still?full:lerp(lerp(small*.5,full,g*g*.75+g*.25),small,o);
      pin.style.setProperty('--r',R.toFixed(1)+'px');pin.style.setProperty('--cy',(50+(1-g)*14-o*22).toFixed(2)+'%');sec.classList.toggle('full',R>full*.72);
      const see=R>small*1.1&&r.top<h*.8&&r.bottom>h*.2;if(see!==on){on=see;if(!on&&!v.muted)sound(false);sync();}});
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

  // ---------- the day: a current carries it past him. m is the minute of the day, and a minute is a fixed stretch of water ----------
  (function(){
    const sec=$('#planning'),cur=$('#cur'),paths=[...cur.querySelectorAll('path')],sw=cur.querySelector('.swim'),clock=$('#fl-t'),line=$('#fl-s');
    const DAY=[[555,'Stand-up'],[620,'Launch post','10:10'],[700,'Sign-up bug','11:35'],[768,'Lunch'],[832,'Email tools','1:40'],[905,'Investor call'],[970,'Beta users','4:00']],FROM=515,TO=1110;
    const SAY=[[515,'Your day, already in order.'],[545,'Stand-up. Meetings never lock you in.'],[590,'Launch post in 5. Want him to set it up?'],[610,'Launch post, in your best hour. Focus started by itself.'],[688,'Sign-up bug next, because it’s due today.'],[757,'Lunch. He stops for your break too.'],[820,'Email tools, cut into three small blocks.'],[895,'Investor call. It’s in Google Calendar, so he left room.'],[945,'The call ran on. Beta users moved to 5:00.'],[1012,'Beta users. Last one, then you’re done.'],[1075,'Four done, nothing lost. That’s the day.']];
    const evs=DAY.map(([m,t,at])=>{const e=el('div','fe',(at?L:'<i></i>')+`<span>${t}</span>`+(at?`<small>${at}</small>`:''));cur.append(e);return e;}),last=evs[6];
    let m=still?622:FROM,said='',slip=0,ph=0;
    const say=v=>`${(Math.floor(v/60)+11)%12+1}:${String(Math.floor(v%60/5)*5).padStart(2,'0')}`;
    const draw=now=>{const W=cur.clientWidth,H=cur.clientHeight,px=Math.max(3.1,W/300),me=W*(W<760?.34:.4),wave=x=>H*.5+Math.sin(x/W*5.2+ph)*H*.17+Math.sin(x/W*2.1-ph*.6)*H*.07;
      paths.forEach((p,i)=>{let d='';for(let x=-40;x<=W+40;x+=W/36)d+=(d?'L':'M')+x.toFixed(0)+' '+(wave(x)+(i-1)*(26+Math.sin(x/W*4+i)*16)).toFixed(1);p.setAttribute('d',d);p.style.strokeDashoffset=(m*px*(1+i*.12)).toFixed(0);});
      slip+=((m>945&&m<1100?1:0)-slip)*(still?1:.05);
      evs.forEach((e,i)=>{const at=DAY[i][0]+(e===last?slip*62:0),x=me+(at-m)*px;e.style.transform=`translate3d(${x.toFixed(1)}px,${(wave(x)-(DAY[i][2]?64:38)-(e===last?Math.sin(slip*Math.PI)*90:0)).toFixed(1)}px,0)`;e.style.visibility=x<-160||x>W+160?'hidden':'';e.classList.toggle('on',Math.abs(at-m)<34&&!!DAY[i][2]);e.classList.toggle('done',at<m-34);});last.querySelector('small').textContent=slip>.4?'5:00':'4:00';
      const w=sw.offsetWidth,y=wave(me),a=Math.atan2(wave(me+60)-wave(me-60),120);sw.style.transform=`translate3d(${(me-w*1.12).toFixed(1)}px,${(y-w*.22+Math.sin(now/400)*4).toFixed(1)}px,0) rotate(${(a*50+Math.sin(now/210)*1.8).toFixed(2)}deg)`;
      clock.textContent=say(m);let s=SAY[0][1];for(const [t,q] of SAY)if(m>=t)s=q;if(s!==said){said=s;line.innerHTML=`<span>${s}</span>`;}return [me-w*1.05,y];};
    draw(0);addEventListener('resize',()=>draw(0));
    parts.push((now,dt)=>{const r=box(sec);if(!dt||!near(r))return;m+=dt*17;ph+=dt*.55;if(m>TO+40)m=FROM-70;const [x,y]=draw(now);if(Math.random()<dt*7)bubble(x,box(cur).top+y,1,24);});
  })();

  // ---------- the crew: near ones pass you faster, and the scores count up once ----------
  (function(){
    const sec=$('#groups'),li=$$('#jel li'),K=[.05,.16,.1,.02];
    parts.push(()=>{const r=box(sec);if(!near(r,300)||still)return;const c=r.top+r.height/2-vh()/2;li.forEach((e,i)=>e.style.setProperty('--py',(c*K[i]*2).toFixed(1)));});
    let up=still;seen($('#jel'),v=>{if(!v||up)return;up=true;const t0=performance.now(),n=$$('#jel strong'),tick=now=>{const k=clamp((now-t0)/1700),e=1-(1-k)**3;n.forEach(x=>x.textContent=Math.round(x.dataset.n*e));if(k<1)requestAnimationFrame(tick);};requestAnimationFrame(tick);},.1);
  })();

  // ---------- the week: loose lights gather into a number, hold, scatter, and gather into the next ----------
  (function(){
    const sec=$('.lit'),c=$('#lit'),x=c.getContext('2d'),cap=$('#lit-c'),NUMS=[['15h','of real focus this week'],['88%','of it on task'],['9 to 11','your best hours'],['14 days','in a row']];
    let W=0,H=0,ps=[],i=0,T=0,D=1;
    const aim=()=>{const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d',{willReadFrequently:true});let s=Math.min(H*.56,W*.42);const font=()=>g.font=`700 ${s}px -apple-system,"SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif`;font();const w=g.measureText(NUMS[i][0]).width;if(w>W*.84){s*=W*.84/w;font();}g.textAlign='center';g.textBaseline='middle';g.fillText(NUMS[i][0],W/2,H*.55);
      const d=g.getImageData(0,0,W,H).data,pts=[];for(let y=0;y<H;y+=3)for(let q=0;q<W;q+=3)if(d[(y*W+q)*4+3]>128)pts.push(q,y);const n=pts.length/2;ps.forEach(p=>{const k=Math.floor(Math.random()*n)*2;p.tx=pts[k]+Math.random()*3;p.ty=pts[k+1]+Math.random()*3;});cap.textContent=NUMS[i][1];cap.classList.remove('in');void cap.offsetWidth;cap.classList.add('in');};
    const size=()=>{D=Math.min(1.5,devicePixelRatio||1);W=Math.round(c.clientWidth);H=Math.round(c.clientHeight);c.width=W*D;c.height=H*D;const n=Math.round(Math.min(6800,Math.max(2200,W*4)));ps=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,vx:0,vy:0,a:Math.random()*7,r:1.3+Math.random()**2*2.6,k:2.2+Math.random()*3.4,c:Math.random()<.22?1:0}));aim();if(still||paused){ps.forEach(p=>{p.x=p.tx;p.y=p.ty;});paint(0);}};
    const paint=now=>{x.setTransform(D,0,0,D,0,0);x.clearRect(0,0,W,H);for(const col of [0,1]){x.fillStyle=col?'#8BE3F0':'#FFCF86';for(const p of ps)if(p.c===col){x.globalAlpha=.72+.28*Math.sin(now/500+p.a*3);x.fillRect(p.x,p.y,p.r,p.r);}}x.globalAlpha=1;};
    let ready=false;addEventListener('resize',()=>ready&&size());if(still)addEventListener('load',()=>{ready=true;size();});
    parts.push((now,dt)=>{const r=box(sec);if(!near(r,100))return;if(!ready){ready=true;size();}if(!dt)return;const show=r.top<vh()*.45&&r.bottom>vh()*.4;if(show)T+=dt;if(T>5){T=0;i=(i+1)%NUMS.length;aim();}
      const hold=show&&T>.9;for(const p of ps){if(hold){const f=p.k*2.4;p.vx+=((p.tx-p.x)*f-p.vx*4.6)*dt;p.vy+=((p.ty-p.y)*f-p.vy*4.6)*dt;}else{p.vx+=(Math.sin(p.y/90+now/900+p.a)*150-p.vx*1.2)*dt;p.vy+=(Math.cos(p.x/110+now/1100+p.a)*130-p.vy*1.2)*dt;}p.x+=p.vx*dt;p.y+=p.vy*dt;}paint(now);});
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
