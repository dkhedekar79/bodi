(function(){
  const $=s=>document.querySelector(s);
  /*@SAVE@*/
  // the phone home page's plan buttons come here with ?plan=
  const PLAN=['founding','lifetime'].includes(qp.get('plan'))?qp.get('plan'):'free';
  const nav=$('#nav'),solid=()=>nav.classList.toggle('solid',scrollY>24);solid();addEventListener('scroll',solid,{passive:true});

  // you're in: the form goes, and a lantern with your name on it goes up
  function joined(fresh,back){
    const n=(JOINED.name||'').trim(),p=JOINED.plan;
    $('#wl-join').hidden=true;$('#wl-in').hidden=false;$('#wl-up').hidden=false;$('main').classList.add('in');
    $('#wl-tag').textContent=n||'You';
    if(back)$('#wl-sub').textContent='You’d already joined with that email, so your spot is safe. We’ll email you when it’s your turn.';
    const note={founding:'Founding spot held: Pro at '+money(3.99)+' a month for life. Nothing to pay today.',lifetime:'You’re down for Lifetime at '+money(69.99)+'. Nothing to pay today.',pro:'You’re down for Pro. Nothing to pay today.'}[p];
    if(note){$('#wl-plan').textContent=note;$('#wl-plan').hidden=false;}
    document.title='You’re on the Bodi waitlist';
    if(fresh){$('#wl-in').classList.add('show');$('#wl-up').classList.add('new');scrollTo(0,0);$('#wl-h').focus({preventScroll:true});}
  }

  $('#wl-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const e=$('#wl-email'),err=$('#wl-err'),v=e.value.trim(),name=$('#wl-name').value.trim(),go=$('#wl-go'),fail=m=>{go.classList.remove('is-busy');go.textContent='Join';err.textContent=m;err.hidden=false;};
    if(go.classList.contains('is-busy'))return;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){fail('Enter a valid email so we can tell you when it’s your turn.');e.focus();return;}
    err.hidden=true;go.classList.add('is-busy');go.innerHTML='<i class="ob-spin"></i>Joining';
    const r=await send({stage:'email',plan:PLAN,email:v,name,at:new Date().toISOString()});
    if(r&&r.error==='rate')return fail('Too many attempts. Wait a few minutes and try again.');
    if(!r||r.ok===false)return fail('Something went wrong. Check your connection and try again.');
    markJoined(PLAN,v,name);track('waitlist_join',{via:'waitlist_page',existing:!!r.existing});joined(true,!!r.existing);
  });

  if(PLAN!=='free')$('#wl-lead').textContent=PLAN==='founding'?'This holds a founding spot: Pro at '+money(3.99)+' a month for life. Nothing to pay today.':'This puts you down for Lifetime at '+money(69.99)+'. Nothing to pay today.';
  if(JOINED)joined(!!qp.get('welcome')||!!qp.get('back'),!!qp.get('back'));
})();
