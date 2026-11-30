(function(){
  const $=s=>document.querySelector(s);
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /*@SAVE@*/
  const code=(qp.get('code')||'').toLowerCase()||MYCODE;
  let joined=null;try{joined=JSON.parse(localStorage.getItem('bodi-joined')||'null');}catch(e){}
  let me=null;

  async function board(){
    const j=await getJSON('action=leaderboard');
    const lb=$('#lb');
    if(!j){lb.innerHTML='<li class="lb-empty">The leaderboard will show here once people start joining.</li>';return;}
    $('#wl-count').textContent=j.total.toLocaleString()+(j.total===1?' person':' people')+' on the waitlist';
    if(!j.top.length){lb.innerHTML='<li class="lb-empty">No one yet. Be first.</li>';return;}
    lb.innerHTML=j.top.map(r=>`<li${me&&me.position===r.rank?' class="me"':''}><span class="rk">${r.rank}</span><span class="nm">${esc(r.name)}${me&&me.position===r.rank?' (you)':''}</span><span class="ct">${r.referrals} ${r.referrals===1?'invite':'invites'}</span></li>`).join('')
      +(me&&me.position>j.top.length?`<li class="gap" aria-hidden="true">…</li><li class="me"><span class="rk">${me.position}</span><span class="nm">You</span><span class="ct">${me.referrals} ${me.referrals===1?'invite':'invites'}</span></li>`:'');
  }

  async function show(fresh){
    $('#wl-form').hidden=true;$('#wl-status').hidden=false;
    $('#wl-link').value=inviteLink();
    me=await status(code);
    if(!me){$('#wl-pos').textContent=fresh?'Saved':'–';if(fresh)$('#wl-sub').textContent='Your rank shows here in a moment. Share your link. Each friend who joins moves you up.';}
    else{
      $('#wl-pos').textContent='#'+me.position.toLocaleString();
      $('#wl-refs').textContent=me.referrals;
      $('#wl-sub').textContent=me.position===1?'You’re top of the board. Keep inviting to stay there.':`Invite ${me.toNext} more ${me.toNext===1?'friend':'friends'} to move up a place.`;
    }
    board();
  }

  $('#wl-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const v=$('#wl-email').value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){$('#wl-err').hidden=false;$('#wl-email').focus();return;}
    const at=new Date().toISOString();
    await send({stage:'email',plan:'free',email:v,name:$('#wl-name').value.trim(),at});
    try{localStorage.setItem('bodi-joined',JSON.stringify({plan:'free',at}));localStorage.setItem('bodi-email',v);}catch(e){}
    setTimeout(()=>show(true),1200);
  });

  $('#wl-copy').onclick=async()=>{const i=$('#wl-link');try{await navigator.clipboard.writeText(i.value);$('#wl-copy').textContent='Copied';}catch(e){i.select();$('#wl-copy').textContent='Select + copy';}};

  if(joined||qp.get('code'))show(false);else board();
})();
