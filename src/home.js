(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], root=document.documentElement;

  /*@SAVE@*/

  // ---------- the film: scroll position -> film time -> one 3D frame plus the words for that moment ----------
  // Film time is the clock every scene in film/film.js is keyed to. WARP says how many screens of scrolling each
  // moment gets, [screens, film time], so a scene can be slowed down here without touching its keys.
  const WARP=[[0,0],[2.6,2.6],[4.1,4.15],[6.2,6.1],[8.4,8.3],[10.4,10.15],[13,12.6],[14.5,14],[17,15.9],[19,17.4],[20.6,18.6],[21.5,19.4]],FILM=21.5;
  const filmTime=s=>{let i=0;while(i<WARP.length-2&&s>WARP[i+1][0])i++;const [a,b]=[WARP[i],WARP[i+1]];return a[1]+(s-a[0])/(b[0]-a[0])*(b[1]-a[1]);};
  const film=()=>root.classList.contains('film');
  if(film())(function(){
    const run=$('#run'),cv=$('#film'),clock=$('#clock'),late=$('#late'),ov=$('#funnel');
    // split headlines into words so they can rise one after another
    $$('.beat h1,.beat h2').forEach(h=>{let i=0;(h.children.length?[...h.children]:[h]).forEach(l=>{l.innerHTML=l.textContent.trim().split(/\s+/).map(x=>`<span class="w"><i style="--i:${i++}">${x}</i></span>`).join(' ');});});
    const beats=$$('.beat').map(el=>({el,t:el.dataset.t.split(' ').map(Number),on:null}));let shown='';
    const say=t=>{for(const b of beats){const on=t>=b.t[0]&&t<b.t[1],past=t>=b.t[1];if(on===b.on&&past===b.past)continue;b.on=on;b.past=past;b.el.classList.toggle('on',on);b.el.classList.toggle('past',past);b.el.inert=!on;}
      if(t>.9&&t<2.4){const k=Math.min(1,Math.max(0,(t-1.12)/.85)),m=Math.round((k*k*(3-2*k))*194);const s=(7+Math.floor(m/60))+':'+String(m%60).padStart(2,'0');if(s!==shown){shown=s;clock.innerHTML=s.replace(/\d/g,'<i>$&</i>');}late.classList.toggle('now',t>1.6);}};
    let H=1,end=1,p=0,last=0,eng=null,auto=0,autoY=0;
    const measure=()=>{H=run.offsetHeight/(FILM+1);end=Math.max(H*(FILM+1),root.scrollHeight-innerHeight);if(eng)eng.size();};
    const target=()=>Math.max(0,scrollY)/H;
    const timeAt=s=>s<=FILM?filmTime(s):s<FILM+1?19.4+(s-FILM)*2:21.4+(s-FILM-1)/Math.max(.5,end/H-FILM-1)*4;
    measure();p=target();say(timeAt(p));
    const stop=()=>{auto=0;};
    const frame=now=>{requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;
      if(auto){autoY+=dt*.4*H;if(autoY>=FILM*H-2)stop();scrollTo(0,autoY);}
      const g=target();p+=(g-p)*(1-Math.exp(-dt*7));if(Math.abs(g-p)<.0002)p=g;
      const t=timeAt(p);say(t);
      if(eng&&ov.hidden)eng.render(t,now);};
    // "Watch him work": plays the film by scrolling. Any input hands the scroll back.
    $('#watch').onclick=()=>{autoY=scrollY;auto=1;track('cta_click',{location:'hero',label:'Watch him work'});};
    ['wheel','touchstart','keydown','pointerdown'].forEach(e=>addEventListener(e,stop,{passive:true}));
    addEventListener('resize',measure);new ResizeObserver(measure).observe(document.body);
    requestAnimationFrame(frame);
    import(new URL('film/film.js?v=@FILMV@',document.baseURI).href).then(m=>m.start(cv,{onReady:()=>cv.classList.add('ready')})).then(e=>{eng=e;measure();}).catch(err=>{
      console.warn('[Bodi] no 3D here, showing the still version',err);root.classList.remove('film');beats.forEach(b=>{b.el.inert=false;});});
  })();

  /*@FUNNEL@*/
})();
