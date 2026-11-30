"""Build both versions of the Bodi page from src/.

  bodi.html             -> published Claude artifact (saves signups to the artifact database)
  bodi-site/index.html  -> standalone site for Vercel/Netlify (posts signups to CONFIG.ENDPOINT)

Run from the project folder:  python3 src/build.py
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'
css = (SRC / 'style.css').read_text(encoding='utf-8') + (SRC / 'extra.css').read_text(encoding='utf-8') + (SRC / 'v6.css').read_text(encoding='utf-8') + (SRC / 'v7.css').read_text(encoding='utf-8') + (SRC / 'v8.css').read_text(encoding='utf-8') + (SRC / 'v9.css').read_text(encoding='utf-8') + (SRC / 'v10.css').read_text(encoding='utf-8') + (SRC / 'v11.css').read_text(encoding='utf-8')
body = (SRC / 'body.html').read_text(encoding='utf-8')
js = (SRC / 'main.js').read_text(encoding='utf-8')
b3d = (SRC / 'bodi3d.js').read_text(encoding='utf-8')
THREE = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>'

# Keep the standalone site's endpoint if one was already pasted in.
site_path = ROOT / 'bodi-site' / 'index.html'
endpoint = ''
if site_path.exists():
    m = re.search(r"ENDPOINT:'([^']*)'", site_path.read_text(encoding='utf-8'))
    if m:
        endpoint = m.group(1)

COMMON = """const qp=new URLSearchParams(location.search);
  const SRC={ref:qp.get('ref')||'',utm_source:qp.get('utm_source')||'',utm_medium:qp.get('utm_medium')||'',utm_campaign:qp.get('utm_campaign')||'',referrer:document.referrer||''};
  let MYCODE='';try{MYCODE=localStorage.getItem('bodi-code')||'';}catch(e){}
  if(!MYCODE){MYCODE=Math.random().toString(36).slice(2,8);try{localStorage.setItem('bodi-code',MYCODE);}catch(e){}}
  const inviteLink=()=>location.origin+location.pathname+'?ref='+MYCODE;"""

SAVE_ARTIFACT = COMMON + """
  async function send(data){
    if(data.stage!=='complete')return false;
    try{const [db,user]=await Promise.all([window.claude?.use?.('db'),window.claude?.use?.('user')]);
      if(db&&user){const id=await user.id();if(id){await db.collection('waitlist').doc(id).set({...SRC,code:MYCODE,...data});return true;}}}catch(e){}
    return false;
  }"""

SAVE_SITE = """// ===== CONFIG: paste your Google Apps Script web app URL (or a Formspree URL) here =====
  const CONFIG={ENDPOINT:'%s', FOUNDING_SPOTS:500};
  // ======================================================================================
  """ % endpoint + COMMON + """
  async function send(data){
    if(!CONFIG.ENDPOINT){console.warn('[Bodi] CONFIG.ENDPOINT is empty, so this signup was not sent:',data);return false;}
    const flat={};Object.entries({...SRC,code:MYCODE,...data}).forEach(([k,v])=>flat[k]=Array.isArray(v)?v.join(', '):(v??''));
    try{await fetch(CONFIG.ENDPOINT,{method:'POST',mode:'no-cors',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(flat)});return true;}
    catch(e){console.error('[Bodi] signup failed',e);return false;}
  }"""

FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..750&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap">'

artifact = f"""<title>Bodi</title>
<meta name="claude:viewport-fit-sides" content="cover">
{FONTS}
<style>{css}</style>
{body}
<script>
{js.replace('/*@SAVE@*/', SAVE_ARTIFACT)}
</script>
"""
(ROOT / 'bodi.html').write_text(artifact, encoding='utf-8')

FAV = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23FF8A4C'/%3E%3Cstop offset='1' stop-color='%23EC5A1E'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M32 4C50 4 60 16 60 33S49 60 31 60 4 50 4 33 14 4 32 4Z' fill='url(%23g)'/%3E%3Cellipse cx='24' cy='29' rx='4' ry='7' fill='%2324160E'/%3E%3Cellipse cx='40' cy='29' rx='4' ry='7' fill='%2324160E'/%3E%3C/svg%3E")

site = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Bodi · The AI that keeps you locked in</title>
<meta name="description" content="Bodi is a Chrome extension that keeps you on task. He sets up your work, times your focus and pulls you back when you drift.">
<meta property="og:title" content="Bodi · The AI that keeps you locked in">
<meta property="og:description" content="Times your focus. Closes the noise. Learns how you work. Talks like your big brother.">
<meta property="og:type" content="website">
<meta property="og:image" content="og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FBFBFA">
<link rel="icon" href="{FAV}">
{FONTS}
<style>{css}
body{{margin:0}} img{{max-width:100%}} :root{{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}}</style>
</head>
<body>
{body}
<script>
{js.replace('/*@SAVE@*/', SAVE_SITE)}
</script>
</body>
</html>
"""
site_path.write_text(site, encoding='utf-8')
print('built', len(artifact), len(site), 'endpoint kept' if endpoint else 'no endpoint set')
