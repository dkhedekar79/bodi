(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], root=document.documentElement;

  /*@SAVE@*/

  // ---------- the film: scroll position -> film time -> one 3D frame plus the words for that moment ----------
  // Film time is the clock every scene in film/film.js is keyed to. WARP says how many screens of scrolling each
  // moment gets, [screens, film time], so a scene can be slowed down here without touching its keys.
  const WARP=[[0,0],[2.6,2.6],[4.1,4.15],[6.2,6.1],[8.4,8.3],[10.4,10.15],[13,12.6],[14.5,14],[17,15.9],[19,17.4],[20.6,18.6],[21.5,19.4]],FILM=21.5;
  const filmTime=s=>{let i=0;while(i<WARP.length-2&&s>WARP[i+1][0])i++;const [a,b]=[WARP[i],WARP[i+1]];return a[1]+(s-a[0])/(b[0]-a[0])*(b[1]-a[1]);};
  const film=()=>root.classList.contains('film');
  // without the film the menu links go to each section's own place on the page
  const plain=()=>$$('.mark[data-h]').forEach(m=>document.getElementById(m.dataset.h).closest('section').before(m));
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
      root.classList.toggle('past-film',s>21.35);const now=e>.5?i+1:i;if(now!==cur){cur=now;links.forEach((l,j)=>j===now?l.a.setAttribute('aria-current','true'):l.a.removeAttribute('aria-current'));}};
    const beats=$$('.beat').map(el=>({el,t:el.dataset.t.split(' ').map(Number),on:null}));let shown='';
    const say=t=>{for(const b of beats){const on=t>=b.t[0]&&t<b.t[1],past=t>=b.t[1];if(on===b.on&&past===b.past)continue;b.on=on;b.past=past;b.el.classList.toggle('on',on);b.el.classList.toggle('past',past);b.el.inert=!on;}
      if(t>.9&&t<2.4){const k=Math.min(1,Math.max(0,(t-1.12)/.85)),m=Math.round((k*k*(3-2*k))*194);const s=(7+Math.floor(m/60))+':'+String(m%60).padStart(2,'0');if(s!==shown){shown=s;s.padStart(5,' ').replace(':','').split('').forEach((d,i)=>{const c=reels[i];c.classList.toggle('off',d===' ');c.style.setProperty('--d',d===' '?0:d);});}late.classList.toggle('now',t>1.6);}};
    let H=1,end=1,p=0,last=0,eng=null,auto=0,autoY=0;
    const measure=()=>{H=run.offsetHeight/(FILM+1);end=Math.max(H*(FILM+1),root.scrollHeight-innerHeight);if(eng)eng.size();
      const sy=scrollY;links.forEach(l=>{l.s=(l.to.getBoundingClientRect().top+sy)/H;l.x=l.a.offsetLeft;l.w=l.a.offsetWidth;});};
    const target=()=>Math.max(0,scrollY)/H;
    const timeAt=s=>s<=FILM?filmTime(s):s<FILM+1?19.4+(s-FILM)*2:21.4+(s-FILM-1)/Math.max(.5,end/H-FILM-1)*4;
    measure();p=target();say(timeAt(p));
    const stop=()=>{auto=0;};
    const frame=now=>{requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
      if(auto){autoY+=dt*.4*H;if(autoY>=FILM*H-2)stop();scrollTo(0,autoY);}
      const g=target();p+=(g-p)*(1-Math.exp(-dt*7));if(Math.abs(g-p)<.0002)p=g;
      const t=timeAt(p);say(t);slide(p);
      if(eng&&ov.hidden)eng.render(t,now);};
    // "Watch him work": plays the film by scrolling. Any input hands the scroll back.
    $('#watch').onclick=()=>{autoY=scrollY;auto=1;track('cta_click',{location:'hero',label:'Watch him work'});};
    ['wheel','touchstart','keydown','pointerdown'].forEach(e=>addEventListener(e,stop,{passive:true}));
    addEventListener('resize',measure);new ResizeObserver(measure).observe(document.body);
    requestAnimationFrame(frame);
    import(new URL('film/film.js?v=@FILMV@',document.baseURI).href).then(m=>m.start(cv,{onReady:()=>cv.classList.add('ready')})).then(e=>{eng=e;measure();}).catch(err=>{
      console.warn('[Bodi] no 3D here, showing the still version',err);root.classList.remove('film');plain();beats.forEach(b=>{b.el.inert=false;});});
  })();

  // ---------- liquid glass: in Chromium the edge of a glass element really bends what is behind it. Elsewhere it is plain frost. ----------
  if(navigator.userAgentData&&!matchMedia('(prefers-reduced-motion:reduce)').matches)(function(){
    const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');svg.setAttribute('width',0);svg.setAttribute('height',0);svg.setAttribute('aria-hidden','true');svg.style.position='absolute';document.body.append(svg);
    $$('.film .dock,.film .hero .btn-2').forEach((el,n)=>{let was='';const bend=()=>{const w=el.offsetWidth,h=el.offsetHeight;if(!w||was===w+'x'+h)return;was=w+'x'+h;
      const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),im=x.createImageData(w,h),r=h/2,band=h*.42;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){const cx=Math.min(w-r,Math.max(r,i+.5)),dx=i+.5-cx,dy=j+.5-r,d=Math.hypot(dx,dy)||1,k=Math.max(0,1-(r-d)/band)**2,o=(j*w+i)*4;im.data[o]=127.5-dx/d*k*127;im.data[o+1]=127.5-dy/d*k*127;im.data[o+3]=255;}
      x.putImageData(im,0,0);svg.querySelector('#lens'+n)?.remove();
      svg.insertAdjacentHTML('beforeend',`<filter id="lens${n}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${h*.9}" xChannelSelector="R" yChannelSelector="G"/></filter>`);
      el.style.backdropFilter=`blur(3px) url(#lens${n}) saturate(1.3)`;};new ResizeObserver(bend).observe(el);});
  })();

  /*@FUNNEL@*/
})();
