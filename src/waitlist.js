(function(){
  const $=s=>document.querySelector(s);
  /*@SAVE@*/
  initCurrency();
  const code=(qp.get('code')||'').toLowerCase()||MYCODE;
  let joined=null;try{joined=JSON.parse(localStorage.getItem('bodi-joined')||'null');}catch(e){}
  let email='';try{email=localStorage.getItem('bodi-email')||'';}catch(e){}

  async function show(fresh){
    $('#wl-form').hidden=true;$('#wl-status').hidden=false;
    $('#wl-link').value=inviteLink();
    if(qp.get('preorder')==='success'){$('#wl-h').textContent='Pre-order confirmed. Thank you.';$('#wl-sub').textContent='You’re at the front of the line. We’ll email your invite when the pilot opens.';}
    const s=await status(code);
    if(!s){$('#wl-pos').textContent=fresh?'Saved':'–';if(fresh)$('#wl-sub').textContent='Your place in line shows here in a minute. Each friend who joins with your link moves you up 10 places.';return;}
    $('#wl-pos').textContent='#'+s.position.toLocaleString();
    $('#wl-refs').textContent=s.referrals;
    $('#wl-count').textContent=s.total.toLocaleString()+' people on the waitlist';
    if(s.preorder==='paid'){$('#wl-h').textContent='You own Bodi for life.';$('#wl-sub').textContent='Lifetime pre-orders get in first. We’ll email your invite when the pilot opens.';$('#lifetime').hidden=true;}
  }

  $('#wl-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const v=$('#wl-email').value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){$('#wl-err').hidden=false;$('#wl-email').focus();return;}
    email=v;
    const at=new Date().toISOString();
    await send({stage:'email',plan:'free',email:v,name:$('#wl-name').value.trim(),at});
    try{localStorage.setItem('bodi-joined',JSON.stringify({plan:'free',at}));localStorage.setItem('bodi-email',v);}catch(e){}
    show(true);
  });

  $('#wl-copy').onclick=async()=>{const i=$('#wl-link');try{await navigator.clipboard.writeText(i.value);$('#wl-copy').textContent='Copied';}catch(e){i.select();$('#wl-copy').textContent='Select + copy';}};

  $('#wl-pre').onclick=()=>{
    const u=preorderURL(email);
    if(u){location.href=u;return;}
    $('#wl-pre').textContent='Pre-orders open soon';$('#wl-pre').disabled=true;
  };

  if(joined||qp.get('code')||qp.get('preorder'))show(false);
  else if(CONFIG.ENDPOINT)fetch(CONFIG.ENDPOINT+'?action=count').then(r=>r.json()).then(j=>{if(j.ok&&j.total>=50)$('#wl-count').textContent=j.total.toLocaleString()+' people already waiting';}).catch(()=>{});
})();
