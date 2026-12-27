(function(){
  const $=s=>document.querySelector(s);
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /*@SAVE@*/
  const qc=(qp.get('code')||'').toLowerCase();
  if(qc)setCode(qc);
  // the phone home page's plan buttons come here with ?plan=
  const PLAN=['founding','lifetime'].includes(qp.get('plan'))?qp.get('plan'):'free';
  let me=null;
  const COLORS=['#F0612A','#6A4BD6','#2F6FDE','#2E9E5B','#D6457A','#C98A0E','#178F94','#8A5A3C'];
  const avatar=n=>{let h=0;for(const c of n)h=(h*31+c.charCodeAt(0))>>>0;return `<span class="av" style="background:${COLORS[h%COLORS.length]}">${esc((n[0]||'?').toUpperCase())}</span>`;};
  const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;

  const row=(r,isMe)=>`<li class="${r.rank<=3?'top r'+r.rank:''}${isMe?' me':''}"><span class="rk">${r.rank}</span>${avatar(r.name)}<span class="nm">${esc(r.name)}${isMe?' · you':''}</span><span class="ct"><b>${r.referrals}</b> ${r.referrals===1?'invite':'invites'}</span></li>`;
  // the top three stand on the ice; everyone else is a row underneath
  const MOODS=['celebrate','proud','watch'];
  const step=(r,i,isMe)=>`<li class="${r?'':'open'}${isMe?' me':''}"><img src="bodi/mood/mood-${MOODS[i]}-256.webp" width="132" height="132" alt=""><div class="ice"><span class="nm">${r?esc(r.name)+(isMe?' · you':''):'Open spot'}</span><span class="ct">${r?plural(r.referrals,'invite'):'Could be you'}</span><span class="rk">${i+1}</span></div></li>`;
  async function board(){
    const j=await getJSON('action=leaderboard');const lb=$('#lb'),pod=$('#podium');
    if(!j){pod.innerHTML='';lb.innerHTML='<li class="empty">The leaderboard appears here once people start joining.</li>';return;}
    $('#wl-count').textContent=plural(j.total,'person').replace('persons','people')+' on the waitlist';
    const inTop=me&&me.position<=j.top.length,mine=r=>!!(r&&inTop&&r.rank===me.position);
    pod.innerHTML=[0,1,2].map(i=>step(j.top[i],i,mine(j.top[i]))).join('');
    lb.innerHTML=j.top.slice(3).map(r=>row(r,mine(r))).join('')
      +(me&&!inTop?'<li class="gap" aria-hidden="true">···</li>'+row({rank:me.position,name:me.name||'You',referrals:me.referrals},true):'');
  }

  function share(){
    const link=inviteLink(),msg='I keep losing whole evenings to tabs. I just joined the waitlist for Bodi, an AI buddy that sets up your work and pulls you back when you drift. Get in early with my link:';
    $('#wl-link').value=link;
    $('#sh-x').href='https://x.com/intent/post?text='+encodeURIComponent(msg)+'&url='+encodeURIComponent(link);
    $('#sh-wa').href='https://wa.me/?text='+encodeURIComponent(msg+' '+link);
    $('#sh-sms').href='sms:?&body='+encodeURIComponent(msg+' '+link);
    $('#sh-mail').href='mailto:?subject='+encodeURIComponent('This might actually help you focus')+'&body='+encodeURIComponent(msg+'\n\n'+link);
    $('#sh-li').href='https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(link);
    $('#sh-sms').onclick=()=>track('share_click',{channel:'sms'});$('#sh-mail').onclick=()=>track('share_click',{channel:'email'});$('#sh-li').onclick=()=>track('share_click',{channel:'linkedin'});
    $('#sh-x').onclick=()=>track('share_click',{channel:'post'});$('#sh-wa').onclick=()=>track('share_click',{channel:'whatsapp'});
    $('#sh-more').onclick=async()=>{if(navigator.share)track('share_click',{channel:'native'});if(navigator.share){try{await navigator.share({title:'Bodi',text:msg,url:link});}catch(e){}}else $('#wl-copy').click();};
    $('#wl-copy').onclick=async()=>{track('share_click',{channel:'copy'});const i=$('#wl-link');try{await navigator.clipboard.writeText(i.value);}catch(e){i.select();document.execCommand&&document.execCommand('copy');}$('#wl-copy').textContent='Copied';setTimeout(()=>$('#wl-copy').textContent='Copy link',1800);};
  }

  async function showJoined(){
    $('#wl-form').hidden=true;$('#wl-howto').hidden=true;$('.nav-r .btn').hidden=true;$('#wl-status').hidden=false;$('#wl-share').hidden=false;share();
    if(qp.get('welcome')){$('#wl-title').textContent='You’re in. Now climb.';$('#wl-lead').textContent='Your spot is saved. Share your link below. The more friends who join, the sooner you get Bodi.';}
    if(qp.get('back')){$('#wl-note').hidden=false;$('#wl-note').textContent='That email is already on the waitlist, so we’ve brought you back to your spot.';}
    if(JOINED&&JOINED.plan&&JOINED.plan!=='free'){$('#wl-note').hidden=false;$('#wl-note').textContent=({founding:'Founding spot held: Pro at '+money(3.99)+'/month for life, half the launch price. Nothing to pay today.',lifetime:'You’re down for Lifetime access. We’ll be in touch before launch. Nothing to pay today.',pro:'You’re down for Pro. Nothing to pay today.'})[JOINED.plan]+($('#wl-note').textContent&&qp.get('back')?' '+$('#wl-note').textContent:'');}
    me=await status(MYCODE);
    if(!me){
      // New signups can take a moment to land in the sheet.
      $('#wl-pos').textContent='…';$('#wl-sub').textContent='Saving your spot. This takes a few seconds.';
      setTimeout(async()=>{me=await status(MYCODE);if(me)paint();else{$('#wl-pos').textContent='—';$('#wl-sub').textContent='Your rank shows here shortly. Share your link in the meantime.';}board();},3500);
    }else paint();
    board();
  }
  function paint(){
    $('#wl-pos').textContent='#'+me.position.toLocaleString();
    $('#wl-of').textContent='of '+me.total.toLocaleString();
    $('#wl-refs').textContent=me.referrals;
    $('#wl-next').textContent=me.position===1?'—':me.toNext;
    $('#wl-h').textContent=me.position===1?'You’re top of the board.':(me.name&&me.name!=='Someone'?`Nice, ${me.name}. You’re on the board.`:'You’re on the board.');
    $('#wl-sub').textContent=me.position===1?'Keep sharing to hold the top spot.':`Get ${plural(me.toNext,'more friend')} to join and you pass #${me.position-1}.`;
    const pct=me.total>1?Math.max(4,Math.round((1-(me.position-1)/(me.total-1))*100)):100;
    requestAnimationFrame(()=>$('#wl-bar').style.width=pct+'%');
    
  }

  $('#wl-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const e=$('#wl-email'),err=$('#wl-err'),v=e.value.trim(),go=$('#wl-go');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){err.textContent='Enter a valid email so we can send your invite.';err.hidden=false;e.focus();return;}
    const label=go.innerHTML;go.classList.add('is-busy');go.innerHTML='<i class="ob-spin"></i>Joining';
    const r=await send({stage:'email',plan:PLAN,email:v,name:$('#wl-name').value.trim(),at:new Date().toISOString()});
    if(r&&r.error==='rate'){go.classList.remove('is-busy');go.innerHTML=label;err.textContent='Too many attempts. Wait a few minutes and try again.';err.hidden=false;return;}
    if(r&&r.ok===false){go.classList.remove('is-busy');go.innerHTML=label;err.textContent='Something went wrong. Check your connection and try again.';err.hidden=false;return;}
    markJoined(PLAN,v);track('waitlist_join',{via:'waitlist_page',existing:!!(r&&r.existing)});
    history.replaceState(null,'','?'+(r&&r.existing?'back=1':'welcome=1'));
    location.reload();
  });

  if(PLAN!=='free')$('#wl-form .sub').textContent=PLAN==='founding'?'This holds a founding spot: Pro at '+money(3.99)+' a month for life. Nothing to pay today.':'This puts you down for Lifetime at '+money(69.99)+'. Nothing to pay today.';
  if(JOINED||qc)showJoined();else board();
})();
