(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], root=document.documentElement;

  /*@SAVE@*/

  // ---------- the film: scroll position -> film time -> one 3D frame plus the words for that moment ----------
  // Film time is the clock every scene in film/film.js is keyed to. Scrolling is slow while a scene's words are up (HOLD screens
  // per unit of film) and quicker in between (MOVE), blended so the speed never jumps. FILM is the length in screens.
  const HOLD=1.75,MOVE=.9,END=19.4,STEP=.02,READ=$$('.beat').map(el=>el.dataset.t.split(' ').map(Number));
  const rate=t=>MOVE+(HOLD-MOVE)*Math.max(0,...READ.map(([a,b])=>{const k=Math.min(1,Math.max(0,Math.min(t-a+.1,b-t+.1)/.35));return k*k*(3-2*k);}));
  const AT=[0];for(let i=1;i<=Math.round(END/STEP);i++)AT.push(AT[i-1]+rate((i-.5)*STEP)*STEP);
  const FILM=AT[AT.length-1],screenAt=t=>AT[Math.max(0,Math.min(AT.length-1,Math.round(t/STEP)))];
  const filmTime=s=>{let l=0,h=AT.length-1;while(h-l>1){const m=(l+h)>>1;if(AT[m]<s)l=m;else h=m;}return (l+Math.max(0,Math.min(1,(s-AT[l])/(AT[h]-AT[l]))))*STEP;};
  const film=()=>root.classList.contains('film');
  // without the film the menu links go to each section's own place on the page
  const plain=()=>$$('.mark[data-h]').forEach(m=>document.getElementById(m.dataset.h).closest('section').before(m));
  if(film()){root.style.setProperty('--film',FILM.toFixed(2));$$('.mark[data-at]').forEach(m=>m.style.setProperty('--at',screenAt(+m.dataset.at).toFixed(2)));}
  if(!film())plain();else (function(){
    const run=$('#run'),cv=$('#film'),clock=$('#clock'),late=$('#late'),ov=$('#funnel');
    // split headlines into words so they can rise one after another
    $$('.beat h1,.beat h2').forEach(h=>{let i=0;(h.children.length?[...h.children]:[h]).forEach(l=>{l.innerHTML=l.textContent.trim().split(/\s+/).map(x=>`<span class="w"><i style="--i:${i++}">${x}</i></span>`).join(' ');});});
    // the evening clock: four reels of digits that roll
    const reel='<i class="reel"><u>'+[...'0123456789'].map(d=>`<s>${d}</s>`).join('')+'</u></i>';clock.innerHTML=reel+reel+'<em>:</em>'+reel+reel;const reels=[...clock.querySelectorAll('.reel')];
    // the menu: a glass drop slides to the chapter you are in
    const dock=$('#dock'),drop=dock.querySelector('.drop'),links=[...dock.querySelectorAll('a')].map(a=>({a,to:$(a.getAttribute('href')),s:0,x:0,w:0}));let cur=-2;
    const slide=s=>{let i=-1;while(i<links.length-1&&s>links[i+1].s-.12)i++;const a=links[Math.max(0,i)],b=links[i+1],k=b?Math.min(1,Math.max(0,(s-b.s+.75)/.63)):0,e=k*k*(3-2*k);
      if(i<0){drop.style.opacity=e;drop.style.width=a.w+'px';drop.style.transform=`translateX(${a.x}px) scale(${.7+.3*e})`;}
      else{const x=b?a.x+(b.x-a.x)*e:a.x,w=(b?a.w+(b.w-a.w)*e:a.w)+Math.sin(e*Math.PI)*14;drop.style.opacity=1;drop.style.width=w+'px';drop.style.transform=`translateX(${x-Math.sin(e*Math.PI)*7}px) scaleY(${1-Math.sin(e*Math.PI)*.1})`;}
      root.classList.toggle('past-film',s>FILM-.15);const now=e>.5?i+1:i;if(now!==cur){cur=now;links.forEach((l,j)=>j===now?l.a.setAttribute('aria-current','true'):l.a.removeAttribute('aria-current'));}};
    const beats=$$('.beat').map(el=>({el,t:el.dataset.t.split(' ').map(Number),on:null}));let shown='';
    const say=t=>{for(const b of beats){const on=t>=b.t[0]&&t<b.t[1],past=t>=b.t[1];if(on===b.on&&past===b.past)continue;b.on=on;b.past=past;b.el.classList.toggle('on',on);b.el.classList.toggle('past',past);b.el.inert=!on;}
      if(t>.9&&t<2.4){const k=Math.min(1,Math.max(0,(t-1.12)/.85)),m=Math.round((k*k*(3-2*k))*194);const s=(7+Math.floor(m/60))+':'+String(m%60).padStart(2,'0');if(s!==shown){shown=s;s.padStart(5,' ').replace(':','').split('').forEach((d,i)=>{const c=reels[i];c.classList.toggle('off',d===' ');c.style.setProperty('--d',d===' '?0:d);});}late.classList.toggle('now',t>1.6);}};
    const poster=$('#poster');let H=1,end=1,p=0,last=0,eng=null,auto=0,autoY=0;
    const measure=()=>{H=run.offsetHeight/(FILM+1);end=Math.max(H*(FILM+1),root.scrollHeight-innerHeight);if(eng)eng.size();
      const sy=scrollY;links.forEach(l=>{l.s=(l.to.getBoundingClientRect().top+sy)/H;l.x=l.a.offsetLeft;l.w=l.a.offsetWidth;});};
    const target=()=>Math.max(0,scrollY)/H;
    const timeAt=s=>s<=FILM?filmTime(s):s<FILM+1?END+(s-FILM)*2:21.4+(s-FILM-1)/Math.max(.5,end/H-FILM-1)*4;
    measure();p=target();say(timeAt(p));
    let slid=-1;
    const stop=()=>{auto=0;};
    const frame=now=>{requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
      if(auto){autoY+=dt*.5*H;if(autoY>=FILM*H-2)stop();scrollTo(0,autoY);}
      // scrolling is the browser's own; the picture only takes the steps out of a mouse wheel
      const g=target(),gap=g-p;let move=gap*(1-Math.exp(-dt*14));
      if(Math.abs(gap)<4)move=Math.sign(move)*Math.min(Math.abs(move),dt*7);
      p=Math.abs(gap)<.0002?g:p+move;
      const t=timeAt(p);say(t);if(p!==slid){slid=p;slide(p);}
      if(!eng)poster.style.opacity=p>.6?0:1;       // the picture is only the opening shot
      if(eng&&ov.hidden)eng.render(t,now);};
    // "Watch him work": plays the film by scrolling. Any input hands the scroll back.
    $('#watch').onclick=()=>{autoY=scrollY;auto=1;track('cta_click',{location:'hero',label:'Watch him work'});};
    ['wheel','touchstart','keydown','pointerdown'].forEach(e=>addEventListener(e,stop,{passive:true}));
    addEventListener('resize',measure);new ResizeObserver(measure).observe(document.body);
    requestAnimationFrame(frame);
    import(new URL('film/film.js?v=@FILMV@',document.baseURI).href).then(m=>m.start(cv,{onReady:()=>cv.classList.add('ready')})).then(e=>{eng=e;measure();}).catch(err=>{
      console.warn('[Bodi] no 3D here, showing the still version',err);root.classList.remove('film');plain();beats.forEach(b=>{b.el.inert=false;});});
  })();

  /*@FUNNEL@*/
})();
