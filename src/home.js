(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

  /*@SAVE@*/

  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav=$('#nav'),solid=()=>nav.classList.toggle('solid',scrollY>24);solid();addEventListener('scroll',solid,{passive:true});
  // tells fn when el comes into view and when it leaves
  const seen=(el,fn,at=.3)=>new IntersectionObserver(es=>es.forEach(e=>fn(e.isIntersecting)),{threshold:at}).observe(el);

  // ---------- hero: four moments on a loop. It rests while off screen, paused, or with motion turned off ----------
  (function(){
    const demo=$('#demo'),typed=$('#typed'),time=$('#d-time'),cur=demo.querySelector('.cur'),go=demo.querySelector('.go'),view=demo.querySelector('.view'),btns=$$('#demo [data-go]'),pause=$('#d-pause');
    const TASK='Write the launch post',CLOCK=['45:00','44:52','31:06','30:58'],LONG=[5200,6200,5600,6200];
    let step=0,timers=[],onScreen=false,paused=still;
    const later=(f,ms)=>timers.push(setTimeout(f,ms)),clear=()=>{timers.forEach(clearTimeout);timers=[];};
    const point=(el,dx=.5)=>{const a=el.getBoundingClientRect(),b=view.getBoundingClientRect();cur.style.translate=`${a.left-b.left+a.width*dx}px ${a.top-b.top+a.height*.55}px`;};
    function show(i,play){
      clear();step=i;demo.dataset.step=i;demo.classList.remove('press');time.textContent=CLOCK[i];cur.style.opacity=0;typed.textContent=TASK;
      btns.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
      if(!play)return;
      if(i===0){typed.textContent='';[...TASK].forEach((c,j)=>later(()=>{typed.textContent+=c;},700+j*75));
        later(()=>{cur.style.opacity=1;point(go);},2500);later(()=>demo.classList.add('press'),3900);}
      if(i===2)later(()=>{const b=demo.querySelector('.s2 b');cur.style.opacity=1;point(b);},2900);
      later(()=>show((i+1)%4,true),LONG[i]);
    }
    const run=()=>{demo.classList.toggle('paused',paused);pause.setAttribute('aria-label',paused?'Play the animations':'Pause the animations');if(onScreen&&!paused)show(step,true);else clear();};
    if(still)show(1,false);
    btns.forEach(b=>b.onclick=()=>{show(+b.dataset.go,!paused);track('cta_click',{location:'hero',label:'demo: '+b.textContent});});
    pause.onclick=()=>{paused=!paused;run();};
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

  // ---------- plan my day ----------
  (function(){
    const day=$('#day'),say=$('#day-say'),go=$('#day-go');
    const S=[['Four things to do, three meetings in the way.','Plan my day'],['The launch post goes first, while you’re fresh. The rest fits around your meetings.','What if stand-up runs over?'],['Stand-up ran over, so I’ve moved things along. It all still fits.','Start again']];
    const set=i=>{day.dataset.s=i;say.textContent=S[i][0];go.textContent=S[i][1];};
    go.onclick=()=>{const i=(+day.dataset.s+1)%3;set(i);track('cta_click',{location:'other',label:'plan my day '+i});};
  })();

  /*@FUNNEL@*/

  // the last box on the page: carry the task into the sign-up
  $('#ask').addEventListener('submit',e=>{e.preventDefault();const task=$('#ask-t').value.trim();if(!JOINED)send({stage:'click',plan:'free',page:'index',cur:CUR});open('free',false,task);});
})();
