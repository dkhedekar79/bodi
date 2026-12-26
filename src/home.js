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

  // ---------- the desk: one story on a loop. Each moment is [ms, what changes]; css draws every state, so any step can be jumped to ----------
  const POSTS=[['Dev','@dev','hot take: nobody needs a second monitor','linear-gradient(135deg,#F2A047,#D9704F)',''],['clips daily','@clips','he did NOT see that coming','linear-gradient(135deg,#8E75D6,#4C5FB5)','linear-gradient(160deg,#4C5FB5,#D9704F 90%)'],['Ana','@ana','thread on how I organise my desk, 1/34','linear-gradient(135deg,#86D5B2,#2F8C86)','']];
  const xFeed=()=>POSTS.map(([n,h,t,a,b])=>`<div class="post"><i style="--a:${a}"></i><div><b>${n}<small>${h}</small></b><p>${t}</p>${b?`<u style="--b:${b}"></u>`:''}</div></div>`).join('');

  // ---------- the game: each go he is a little firmer (nudge, close, lock), or as firm as you set him. The counter runs while something you shouldn't have is open ----------
  (function(){
    const play=$('#play'),feed=$('#p-feed'),text=$('#p-t'),btns=$('#p-b'),ask=$('#p-ask'),lockEl=$('#p-lock'),title=$('#p-h'),bad=play.querySelector('.p-bad'),bar=bad.querySelector('.wb'),waste=$('#g-waste'),left=$('#g-left'),line=$('#g-line'),url=$('#g-url'),firms=$$('.firm [data-f]'),toasts=$$('.toasts button');
    let firm=1,chosen=false,app='',name='',touched=false,busy=0,t0=0,total=0,noes=0,allowed=new Set(),shut=new Set(),lines=0;
    const g=(a,b)=>`linear-gradient(145deg,${a},${b})`,NAME={yt:'YouTube',x:'X',ig:'Instagram',rd:'Reddit',nf:'Netflix'},TILES=[['#7B2E3B','#1A0D1F'],['#2B5C86','#0E1B33'],['#C97B3A','#3B1E1C'],['#3E7F6B','#0F2A2B'],['#8E75D6','#231B47'],['#D9704F','#4A1B2B']],FEED={
      yt:()=>'<div class="thumbs">'+[['10 desks that changed my life','14:02','#F2A047','#8E3B5E'],['I tried waking up at 4am','22:40','#2F8C86','#1C2F57'],['Top 10 goals of the season','10:31','#4FA463','#1D4F3A'],['He built a house from cheese','31:15','#FFD068','#C9702F']].map(([t,l,a,b])=>`<div><u style="--b:${g(a,b)}" data-t="${l}"></u><p>${t}</p></div>`).join('')+'</div>',x:xFeed,
      rd:()=>'<div class="rows">'+[['12.4k','What’s a small thing that made your life better?'],['8.1k','My cat has opinions about the new sofa'],['5.7k','Is a hot dog a sandwich, final answer'],['3.2k','I made a map of every bakery in town'],['2.9k','People who left their job to farm, how is it?']].map(([n,t])=>`<p><b>${n}</b>${t}</p>`).join('')+'</div>',
      nf:()=>'<div class="reel"><h5>Still watching?</h5>'+TILES.map(([a,b])=>`<u style="--b:${g(a,b)}"></u>`).join('')+'</div>',
      any:()=>'<div class="reel sq">'+TILES.concat(TILES.slice(0,3).reverse()).map(([a,b])=>`<u style="--b:${g(b,a)}"></u>`).join('')+'</div>'};
    const POST=['One place where a request has to say who it’s for.',' No name on it, no work on it.',' It takes a minute to set up.',' That’s the whole idea.'];
    const FUN=/youtu|tiktok|insta|facebook|reddit|netflix|twitter|^x$|twitch|discord|whatsapp|snap|pinterest|tumblr|hulu|disney|prime|spotify|steam|game|chess|wordle|shop|amazon|ebay|vinted|asos|shein|news|bbc|cnn|guardian|daily|sport|espn|football|hacker|tinder|hinge|chat|meme|9gag|buzz|zillow|rightmove/i,WORK=/\bdocs?\b|google\.?doc|drive|notion|gmail|github|figma|canva|linear|jira|calendar|product ?hunt|wiki|how to|launch|writ|grammar|thesaurus|dictionar|stack ?overflow|claude|chatgpt|usebodi|bodi/i;
    const on=v=>{play.dataset.on=v;lockEl.inert=v!=='lock';},wait=(f,ms)=>{clearTimeout(busy);busy=setTimeout(f,ms);},put=(at,b)=>at.replaceChildren(...(b||[]).map(([t,f])=>{const e=el('button','',t);e.type='button';e.onclick=()=>{touched=true;f();};return e;}));
    const say=(t,b,lean)=>{text.textContent=t;put(btns,b);play.classList.toggle('lean',!!lean);};
    const spent=()=>total+(t0?performance.now()-t0:0),secs=n=>(n/1000).toFixed(1),meter=()=>{waste.textContent=secs(spent())+'s';if(t0)requestAnimationFrame(meter);},start=()=>{if(!t0){t0=performance.now();play.classList.add('losing');meter();}},stop=()=>{total=spent();t0=0;play.classList.remove('losing');waste.textContent=secs(total)+'s';};
    const setFirm=n=>{firm=n;play.dataset.firm=n;firms.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.f===n)));},firmer=()=>{if(!chosen)setFirm(Math.min(3,firm+1));};
    // back on the post, the next sentence gets written
    const write=()=>{if(lines<POST.length)line.append(el('span','new',POST[lines++]));};
    const home=()=>{stop();on('');write();};
    const shove=then=>{on('push');play.classList.remove('lean');stop();wait(()=>{home();then();},still?0:1500);};
    const page=()=>{feed.innerHTML=(FEED[app]||FEED.any)();while(bar.childNodes.length>3)bar.lastChild.remove();bar.append(el('b','fi f-'+app,app==='yt'?'▶':name[0].toUpperCase()),name);on('');void bad.offsetWidth;on('in');};
    const back=()=>{home();firmer();say(`Nice. That one cost you ${secs(total)} seconds.`,[['Try again',()=>{say('Go on, then. I’m firmer now.');}]].slice(0,chosen?0:1));};
    function open(k,n,from){
      app=k;name=n;clearTimeout(busy);
      if(from){const a=from.getBoundingClientRect(),b=bad.parentElement.getBoundingClientRect();bad.style.setProperty('--ox',(a.left+a.width/2-b.left)+'px');bad.style.setProperty('--oy',(a.top+a.height/2-b.top)+'px');}else{bad.style.setProperty('--ox','30%');bad.style.setProperty('--oy','0px');}
      if(allowed.has(n)){page();say(`You said ${n} is for the post. It stays open.`,[['Done with it',()=>{home();say('Good. Back to it.');}]]);return;}
      if(shut.has(n)){lock();return;}
      page();start();say('',[]);
      if(firm===1)wait(nudge,900);
      if(firm===2)wait(()=>{say(`${n}? Not now.`,[],true);wait(()=>shove(()=>{firmer();say(`Closed ${n}. You were on part two.`,[['Undo',()=>{page();start();say('Your call. It’s back. I’m still watching the clock.',[['Back to it',back]]);}]]);}),1000);},800);
      if(firm===3)wait(lock,600);}
    function nudge(){
      const q=app==='ask';say(q?`Is ${name} for the launch post?`:`That’s ${name}. 31 minutes left on the launch post.`,[['Back to it',back],['It’s for this',()=>{stop();allowed.add(name);firmer();say('Fair enough. I’ll leave it open for this task.',[['Done with it',()=>{home();say('Good. Try another one.');}]]);}]],true);
      // ignore him and he does it himself, unless you asked for nudges only
      wait(()=>{if(chosen)say(`Still on ${name}. That’s ${secs(spent())} seconds.`,[['Back to it',back]],true);else{say('Right. My turn.',[],true);wait(()=>shove(()=>{firmer();say(`Closed ${name}. That was ${secs(total)} seconds.`);}),700);}},6500);}
    const lockAll=()=>toasts.forEach((b,i)=>setTimeout(()=>{if(!allowed.has(NAME[b.dataset.app])){b.classList.add('shut');shut.add(NAME[b.dataset.app]);}},still?0:350+i*110));
    const row=b=>{const e=el('div','p-b');put(e,b);return e;},focusIn=e=>{const b=e.querySelector('input,button');if(b&&touched)b.focus({preventScroll:true});};
    function lock(){stop();shut.add(name);title.textContent=name+' can wait.';ask.replaceChildren(el('p','',`Shut until the post is done. You wasted ${secs(total)} seconds in all.`),row([['Back to work',reset],['I need it for something',noes>1?no:why]]));say('');on('lock');lockAll();focusIn(ask);}
    function why(){
      const f=el('form','ask-f'),i=el('input'),m=el('div','ask-m'),go=el('button','ask-go','Ask Bodi');let mins=5;i.type='text';i.maxLength=80;i.placeholder='What do you need it for?';i.setAttribute('aria-label','What do you need it for?');i.autocomplete='off';go.type='submit';
      m.setAttribute('role','group');m.setAttribute('aria-label','For how long');[2,5,10,15].forEach(n=>{const b=el('button','',n+' min');b.type='button';b.setAttribute('aria-pressed',String(n===mins));b.onclick=()=>{mins=n;[...m.children].forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};m.append(b);});
      f.append(i,m,go);f.onsubmit=e=>{e.preventDefault();judge(i.value.trim(),mins);};
      const ideas=el('p','ask-i','Try ');[['the demo clip for the post'],['I’m just bored']].forEach(([t],k)=>{if(k)ideas.append(' or ');const b=el('button','',t);b.type='button';b.onclick=()=>{i.value=t[0].toUpperCase()+t.slice(1);i.focus();};ideas.append(b);});
      ask.replaceChildren(f,ideas);focusIn(f);}
    function judge(q,mins){
      if(!q){ask.querySelector('input').focus();return;}
      const quote=el('q','',q),bored=/bor(ed|ing)|fun|break|relax|chill|scroll|laugh|tired|nothing|dunno|idk|because|please|want|miss/i.test(q),vague=q.split(/\s+/).length<3;
      if(!bored&&vague){ask.replaceChildren(quote,el('p','big','What for, exactly?'),row([['Tell him more',why],['Back to work',reset]]));focusIn(ask);return;}
      if(bored){noes++;if(noes>1)return no(quote);ask.replaceChildren(quote,el('p','big','Honest, but no. 31 minutes, then it’s all yours.'),row([['Back to work',reset],['Ask once more',why]]));focusIn(ask);return;}
      const n=Math.min(mins,5);ask.replaceChildren(quote,el('p','big',mins>n?`${mins} is a lot for that. Have ${n}.`:`Fair enough. ${n} minutes.`),row([['Open it',()=>visit(n)]]));focusIn(ask);}
    function no(quote){ask.replaceChildren(...(quote instanceof Node?[quote]:[]),el('p','big','That’s two noes. It’s shut until you’re done.'),row([['Start the game again',again]]));focusIn(ask);}
    function visit(n){page();left.parentElement.classList.add('pass');let s=n*60;const show=()=>`${name}, ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')} left. I’m checking you meant it.`,done=()=>{clearInterval(id);left.parentElement.classList.remove('pass');home();say('Quicker than you said. Good.',[['Start again',again]]);},id=setInterval(()=>{if(play.dataset.on!=='in'){clearInterval(id);return;}if(!paused&&s>0){s--;text.textContent=show();}},1000);say(show(),[['Done with it',done]]);text.setAttribute('aria-live','off');setTimeout(()=>text.setAttribute('aria-live','polite'),(n*60+1)*1000);}
    function reset(){home();say(`${secs(total)} seconds wasted. The rest went on the post.`,[['Beat it',again]]);}
    function again(){clearTimeout(busy);t0=0;total=0;noes=0;allowed.clear();shut.clear();lines=0;line.textContent='';chosen=false;setFirm(1);toasts.forEach(b=>b.classList.remove('shut'));stop();on('');say('Pick one. I dare you.');}
    const free=()=>play.dataset.on!=='push';
    toasts.forEach(b=>b.onclick=()=>{touched=true;if(!free())return;open(b.dataset.app,NAME[b.dataset.app],b);track('cta_click',{location:'other',label:'game: '+NAME[b.dataset.app]+' '+firm});});
    firms.forEach(b=>b.onclick=()=>{touched=chosen=true;setFirm(+b.dataset.f);if(play.dataset.on==='')say(['','Only nudges, then. I’ll be polite.','I’ll close them for you.','Strict. I like it.'][firm]);});
    $('#g-go').addEventListener('submit',e=>{e.preventDefault();touched=true;if(!free())return;
      const raw=url.value.trim().replace(/^https?:\/\//i,'').replace(/^www\./i,'').split('/')[0];if(!raw){url.focus();return;}url.value='';
      const known=Object.entries(NAME).find(([k,n])=>raw.toLowerCase().replace(/\.\w+$/,'')===n.toLowerCase()),nice=raw.replace(/\.(com|org|net|co\.uk|tv|io|app)$/i,'').replace(/^./,x=>x.toUpperCase()).replace(/^Tiktok$/,'TikTok').replace(/^Whatsapp$/,'WhatsApp').replace(/^Linkedin$/,'LinkedIn').replace(/^Github$/,'GitHub');
      track('cta_click',{location:'other',label:'game: typed a site'});
      if(known)return open(known[0],known[1]);if(!FUN.test(raw)&&WORK.test(raw)){home();return say(`${nice} is for the post. I’d leave that open.`);}open(FUN.test(raw)?'any':'ask',nice);});
    // so the section isn't empty for people who only look: the first one opens by itself, and he deals with it
    let once=false;seen(play,v=>{play.classList.toggle('seen',v||once);if(v&&!once&&!paused){once=true;setTimeout(()=>{if(!touched&&!paused)open('yt','YouTube',toasts[0]);},2200);}if(!v&&t0&&!touched){stop();}},.45);
    if(still)play.classList.add('seen');write();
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
