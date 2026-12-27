"""Build both versions of the Bodi page from src/.

  bodi.html             -> published Claude artifact (saves signups to the artifact database)
  bodi-site/index.html  -> standalone site for Vercel/Netlify (posts signups to CONFIG.ENDPOINT)

Run from the project folder:  python3 src/build.py
"""
import os, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'
css = (SRC / 'style.css').read_text(encoding='utf-8') + (SRC / 'extra.css').read_text(encoding='utf-8') + (SRC / 'v6.css').read_text(encoding='utf-8') + (SRC / 'v7.css').read_text(encoding='utf-8') + (SRC / 'v8.css').read_text(encoding='utf-8') + (SRC / 'v9.css').read_text(encoding='utf-8') + (SRC / 'v10.css').read_text(encoding='utf-8') + (SRC / 'v11.css').read_text(encoding='utf-8') + (SRC / 'v12.css').read_text(encoding='utf-8') + (SRC / 'v13.css').read_text(encoding='utf-8') + (SRC / 'v14.css').read_text(encoding='utf-8') + (SRC / 'v15.css').read_text(encoding='utf-8') + (SRC / 'night.css').read_text(encoding='utf-8')
body = (SRC / 'body.html').read_text(encoding='utf-8')
funnel = (SRC / 'funnel.js').read_text(encoding='utf-8')
js = (SRC / 'main.js').read_text(encoding='utf-8').replace('/*@FUNNEL@*/', funnel)
# The home page has its own html, css and js. body.html, main.js and the css files above are an older design:
# they still make bodi.html, and the css still styles the other pages. The leaderboard page shares home.css.
home_body = (SRC / 'home.html').read_text(encoding='utf-8')
home_css = (SRC / 'home.css').read_text(encoding='utf-8')
home_js = (SRC / 'home.js').read_text(encoding='utf-8').replace('/*@FUNNEL@*/', funnel)
# The old 3D character (bodi3d.js + Three.js) is kept in src/legacy/ and no longer built in.
# Bodi is now 2D sprites: assets/bodi/ -> bodi-site/bodi/ (and extension/bodi/) via scripts/sync-bodi.mjs.
import subprocess
subprocess.run(['node', str(ROOT / 'scripts' / 'sync-bodi.mjs')], check=True)
BODI_HEAD = '''<script type="module" src="bodi/bodi.js"></script>
<link rel="modulepreload" href="bodi/bodi.js">
<link rel="preload" href="bodi/manifest.json" as="fetch" crossorigin>'''
HERO_PRELOAD = '<link rel="preload" href="bodi/scene/scene-hero.webp" as="image" type="image/webp">'

# Keep the standalone site's endpoint if one was already pasted in.
site_path = ROOT / 'bodi-site' / 'index.html'
endpoint = 'https://script.google.com/macros/s/AKfycbwPrFU-gwo7piQWs_K08kSrqtbb0zqKcqWs45ldQdD8IlKnKe7UmNFAsyTx_SWUKKAC/exec'
if site_path.exists():
    old = site_path.read_text(encoding='utf-8')
    m = re.search(r"ENDPOINT:'([^']*)'", old)
    if m and m.group(1):
        endpoint = m.group(1)

# PostHog (free tier). One project for the site and the extension. Steps: docs/tracking.md.
# While the key is the placeholder, nothing is sent anywhere. EU cloud host shown; use https://us.i.posthog.com for the US cloud.
POSTHOG_KEY = os.environ.get('POSTHOG_KEY') or 'YOUR_POSTHOG_PROJECT_KEY'
POSTHOG_HOST = 'https://eu.i.posthog.com'

TRACK = (SRC / 'track.js').read_text(encoding='utf-8').replace('__PH_KEY__', POSTHOG_KEY).replace('__PH_HOST__', POSTHOG_HOST)

COMMON = """const qp=new URLSearchParams(location.search);
  // Where this person came from. Saved in the browser so a signup later, or on the waitlist page, still has it.
  const SRC=(()=>{let o={};try{o=JSON.parse(localStorage.getItem('bodi-src')||'{}')||{};}catch(e){}
    ['ref','utm_source','utm_medium','utm_campaign'].forEach(k=>{const v=(qp.get(k)||'').slice(0,100);if(v)o[k]=v;});
    try{const r=document.referrer;if(r&&!o.referrer&&new URL(r).origin!==location.origin)o.referrer=r.slice(0,200);}catch(e){}
    try{localStorage.setItem('bodi-src',JSON.stringify(o));}catch(e){}
    return {ref:o.ref||'',utm_source:o.utm_source||'',utm_medium:o.utm_medium||'',utm_campaign:o.utm_campaign||'',referrer:o.referrer||''};})();
  let MYCODE='';try{MYCODE=localStorage.getItem('bodi-code')||'';}catch(e){}
  if(!MYCODE){MYCODE=Math.random().toString(36).slice(2,8);try{localStorage.setItem('bodi-code',MYCODE);}catch(e){}}
  const setCode=c=>{if(/^[a-z0-9]{4,12}$/.test(c||'')){MYCODE=c;try{localStorage.setItem('bodi-code',c);}catch(e){}}};
  let JOINED=null;try{JOINED=JSON.parse(localStorage.getItem('bodi-joined')||'null');}catch(e){}
  const markJoined=(plan,email)=>{JOINED={plan,at:new Date().toISOString()};try{localStorage.setItem('bodi-joined',JSON.stringify(JOINED));if(email)localStorage.setItem('bodi-email',email);}catch(e){}};
  const inviteLink=()=>location.origin+location.pathname.replace(/[^/]*$/,'')+'?ref='+MYCODE;
  // Prices are set in GBP, with set USD prices for each plan (USD_PRICE). Anything else converts at CONFIG.GBP_USD.
  let CUR='GBP';try{CUR=localStorage.getItem('bodi-cur')||((navigator.language||'').startsWith('en-US')?'USD':'GBP');}catch(e){}
  const USD_PRICE={3.99:4.99,7.99:9.99,49.99:59.99,69.99:89};
  const money=gbp=>{if(CUR!=='USD')return '£'+(gbp%1===0?gbp:gbp.toFixed(2));
    const v=USD_PRICE[gbp]!=null?USD_PRICE[gbp]:gbp*CONFIG.GBP_USD;return '$'+(v%1===0?v:(USD_PRICE[gbp]!=null?v.toFixed(2):Math.round(v)));};
  function initCurrency(){
    const paint=()=>{document.querySelectorAll('[data-gbp]').forEach(el=>el.textContent=money(+el.dataset.gbp));
      document.querySelectorAll('[data-cur]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cur===CUR)));
      document.querySelectorAll('[data-curname]').forEach(n=>n.textContent=CUR==='USD'?'USD':'GBP');};
    document.querySelectorAll('[data-cur]').forEach(b=>b.addEventListener('click',()=>{CUR=b.dataset.cur;try{localStorage.setItem('bodi-cur',CUR);}catch(e){}paint();}));
    paint();}
  async function getJSON(q){
    if(!CONFIG.ENDPOINT)return null;
    try{const r=await fetch(CONFIG.ENDPOINT+'?'+q);const j=await r.json();return j.ok?j:null;}catch(e){return null;}
  }
  async function status(code){
    if(!CONFIG.ENDPOINT)return null;
    try{const r=await fetch(CONFIG.ENDPOINT+'?action=status&code='+encodeURIComponent(code));const j=await r.json();return j.ok?j:null;}catch(e){return null;}
  }"""

SAVE_ARTIFACT = "const CONFIG={ENDPOINT:'', GBP_USD:1.27};\n  const track=()=>{};\n  " + COMMON + """
  async function send(data){
    if(data.stage!=='complete')return {ok:true};
    try{const [db,user]=await Promise.all([window.claude?.use?.('db'),window.claude?.use?.('user')]);
      if(db&&user){const id=await user.id();if(id){await db.collection('waitlist').doc(id).set({...SRC,code:MYCODE,...data});return {ok:true};}}}catch(e){}
    return {ok:true};
  }"""

SAVE_SITE = """// ===== CONFIG: paste your Google Apps Script web app URL (or a Formspree URL) here =====
  // GBP_USD: rate used to show USD prices. Update it now and then.
  const CONFIG={ENDPOINT:'%s', GBP_USD:1.27};
  // ======================================================================================
  """ % endpoint + COMMON + "\n" + TRACK + """
  async function send(data){
    if(!CONFIG.ENDPOINT){console.warn('[Bodi] CONFIG.ENDPOINT is empty, so this signup was not sent:',data);return false;}
    const flat={};Object.entries({...SRC,code:MYCODE,...data}).forEach(([k,v])=>flat[k]=Array.isArray(v)?v.join(', '):(v??''));
    flat.website=(document.querySelector('#hp')||{}).value||'';
    const body=new URLSearchParams(flat);
    // Readable reply first (tells us if the email already joined, or if we're rate-limited).
    try{const r=await fetch(CONFIG.ENDPOINT,{method:'POST',body});const j=await r.json();if(j&&j.code)setCode(j.code);return j;}
    catch(e){}
    try{await fetch(CONFIG.ENDPOINT,{method:'POST',mode:'no-cors',body});return {ok:true,opaque:true};}
    catch(e){console.error('[Bodi] signup failed',e);return {ok:false,error:'network'};}
  }"""

FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..750&family=Figtree:wght@400..800&family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..700,0..100,0..1;1,9..144,300..700,0..100,0..1&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap">'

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

# Cloudflare Web Analytics (free, no cookies). Paste your token from the Cloudflare dashboard, then rebuild.
# Steps are in docs/analytics.md. While this is still the placeholder, no analytics script is added to the pages.
CF_ANALYTICS_TOKEN = os.environ.get('CF_ANALYTICS_TOKEN') or 'YOUR_CLOUDFLARE_ANALYTICS_TOKEN'
if CF_ANALYTICS_TOKEN.startswith('YOUR_'):
    ANALYTICS = '<!-- Cloudflare Web Analytics goes here once CF_ANALYTICS_TOKEN is set in src/build.py (see docs/analytics.md) -->'
else:
    ANALYTICS = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "%s"}\'></script>' % CF_ANALYTICS_TOKEN

# Shown on the privacy page. Replace with your real address, then rebuild.
CONTACT_EMAIL = os.environ.get('CONTACT_EMAIL') or '[daiwik@pythe.app]'
OWNER_NAME = os.environ.get('OWNER_NAME') or '[Daiwik Khedekar]'

FAV = '''<link rel="icon" href="favicon.ico" sizes="16x16 32x32">
<link rel="icon" href="favicon.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="apple-touch-icon.png">'''

# Public address of the site. Vercel serves it from web/public/; usebodi.com and usebodi.vercel.app redirect here. The GitHub Pages copy at
# daiwikkhedekar.me/bodi/ stays up, and its canonical links point here.
# Public address of the site. Used for canonical links, share previews, structured data and the sitemap.
SITE_URL = os.environ.get('SITE_URL') or 'https://www.usebodi.com/'
import json as _json, html as _html
sys.path.insert(0, str(ROOT / 'scripts'))
import guides as _guides
# Shown in search results and share previews. The other pages swap these for their own.
HOME_TITLE = 'Bodi: the AI focus app and focus buddy for Chrome'
HOME_DESC = 'Tell Bodi the task. He sets up your work in Chrome, runs the timer and brings you back when you drift. Planning and focus groups too. Free to join.'
HOME_UPDATED = '2026-12-26'  # change this when the home page text changes
OG_ALT = 'Bodi, a penguin in headphones, working on a laptop at night, under the words: The AI buddy that keeps you locked in'
def head_for(h, file, title, desc):
    """The shared <head>, with this page's own title, description and address."""
    return (h.replace(HERO_PRELOAD, '').replace(HOME_TITLE, title).replace(HOME_DESC, desc)
            .replace('href="' + SITE_URL + '"', 'href="' + SITE_URL + file + '"').replace('content="' + SITE_URL + '"', 'content="' + SITE_URL + file + '"'))
_faq = re.findall(r'<details[^>]*><summary>(.*?)</summary><p>(.*?)</p></details>', home_body, re.S)
_strip = lambda t: _html.unescape(re.sub(r'<[^>]+>', '', t)).strip()
ORG_LD = {"@type": "Organization", "@id": SITE_URL + "#org", "name": "Bodi", "alternateName": ["Bodi AI", "Bodi focus buddy"], "url": SITE_URL,
  "logo": SITE_URL + "apple-touch-icon.png", "slogan": "Got your back.", "description": "Bodi makes an AI focus buddy for Chrome.", "sameAs": ["https://github.com/dkhedekar79/bodi"],
  "disambiguatingDescription": "The AI focus app for Chrome. Not connected to BODi, the fitness service formerly called Beachbody."}
APP_LD = {"@type": "SoftwareApplication", "@id": SITE_URL + "#app", "name": "Bodi", "alternateName": "Bodi AI focus buddy", "applicationCategory": "ProductivityApplication",
  "applicationSubCategory": "AI focus app", "operatingSystem": "Windows, macOS, Linux, ChromeOS", "browserRequirements": "Requires Google Chrome",
  "description": "Bodi is an AI focus app for Chrome. He sets up your work, times your focus and brings you back when you drift. Made for founders, builders and anyone who runs their own day, including people with ADHD.",
  "featureList": ["Sets up documents, outlines and tabs for a task", "Timed focus blocks", "Notices drift by comparing the page with your task", "Nudge, redirect or lock distracting sites", "Focus time and distraction stats", "Plans your day around Google Calendar and Notion", "Focus groups with a shared score and rooms", "Undo for closed tabs"],
  "url": SITE_URL, "image": SITE_URL + "og.png", "publisher": {"@id": SITE_URL + "#org"},
  "offers": [{"@type": "Offer", "name": n, "price": pr, "priceCurrency": "GBP", "availability": "https://schema.org/PreOrder", "url": SITE_URL + "#pricing"}
             for n, pr in [("Free", "0"), ("Pro, founding price, per month", "3.99"), ("Lifetime", "69.99")]]}
LD_HOME = '<script type="application/ld+json">' + _json.dumps({
  "@context": "https://schema.org",
  "@graph": [
    ORG_LD,
    # Google picks the site name it shows from this. The alternates are in order of preference, with the domain last, as its site name guide asks.
    {"@type": "WebSite", "@id": SITE_URL + "#site", "name": "Bodi", "alternateName": ["Bodi AI", "Bodi focus buddy", "usebodi.com"], "url": SITE_URL, "publisher": {"@id": SITE_URL + "#org"}},
    APP_LD,
    {"@type": "VideoObject", "name": "Bodi in 49 seconds: the AI focus app for Chrome", "description": _strip(re.search(r'id="film-d">(.*?)</p>', home_body, re.S)[1]),
     "thumbnailUrl": SITE_URL + "film/overview-3.webp", "contentUrl": SITE_URL + "film/overview-3.mp4", "uploadDate": "2026-12-26T20:46:00+00:00", "duration": "PT49S", "publisher": {"@id": SITE_URL + "#org"}},
    {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": _strip(q), "acceptedAnswer": {"@type": "Answer", "text": _strip(a)}} for q, a in _faq]}
  ]}, ensure_ascii=False).replace('</', '<\\/') + '</script>'

site = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{HOME_TITLE}</title>
<meta name="description" content="{HOME_DESC}">
<link rel="canonical" href="{SITE_URL}">
<meta property="og:site_name" content="Bodi">
<meta property="og:url" content="{SITE_URL}">
<meta property="og:title" content="{HOME_TITLE}">
<meta property="og:description" content="{HOME_DESC}">
<meta property="og:type" content="website">
<meta property="og:image" content="{SITE_URL}og.png">
<meta property="og:image:alt" content="{OG_ALT}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{HOME_TITLE}">
<meta name="twitter:description" content="{HOME_DESC}">
<meta name="twitter:image" content="{SITE_URL}og.png">
<!--@LDJSON@-->
<meta name="theme-color" content="#12161F">
{FAV}
{BODI_HEAD}
{FONTS}
<link rel="preload" href="fonts/YoungSerif-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/MonaSans-Regular.woff2" as="font" type="font/woff2" crossorigin>
{ANALYTICS}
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
site = site.replace('<!--@LDJSON@-->\n', '')
# Home keeps the shared titles and share previews, then goes its own way: own css, no Google fonts.
# Proves to Google Search Console that the site is ours. Keep it on the home page: removing it un-verifies the site.
# Search Console tags: the first is for daiwikkhedekar.me/bodi/, the second for usebodi.vercel.app. Google re-checks them, so keep both.
# The next two verify www.usebodi.com with Google Search Console and Bing Webmaster Tools. Keep them too.
GOOGLE_VERIFY = '\n'.join(f'<meta name="google-site-verification" content="{t}">' for t in (
    'hdMzvTaiYtzyAptfRScsQdtL2Jdc1qqmf1xi43bmigk', 'LyiJaoZD-z6D1MtEKGRLA7IDfeWZBODe8-n38yxAHn0'))
USEBODI_VERIFY = '''<meta name="google-site-verification" content="zW9UIKtWfQG5sxg9INAejMbG7X2Ky-CrHS83FHJAaPQ" />
<meta name="msvalidate.01" content="E74530ADDA2444EE4E3409F5FBEA0A17" />'''
site_home = site[:site.index('<meta name="theme-color"')] + f"""{GOOGLE_VERIFY}
{USEBODI_VERIFY}
{LD_HOME}
<meta name="theme-color" content="#0B111B">
{FAV}
{BODI_HEAD.split(chr(10))[0]}
<link rel="preload" href="scenes/aurora.webp" as="image" type="image/webp" media="not all and (max-aspect-ratio: 4/5)" fetchpriority="high">
<link rel="preload" href="scenes/aurora-s.webp" as="image" type="image/webp" media="(max-aspect-ratio: 4/5)" fetchpriority="high">
<link rel="preload" href="fonts/YoungSerif-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossorigin>
{ANALYTICS}
<style>{home_css}</style>
</head>
<body>
{home_body}
<script>
{home_js.replace('/*@SAVE@*/', SAVE_SITE)}
</script>
</body>
</html>
"""
site_path.write_text(site_home, encoding='utf-8')

# ---- the home page on phones: bodi-site/mobile.html. web/proxy.ts shows it at the same address, "/", so the title, canonical and share preview are the home page's ----
# Its only script notes where a visitor came from (?ref=, utm_), counts sections and shows dollars to US visitors. Nothing on the page waits for it.
mob_body = (SRC / 'mobile.html').read_text(encoding='utf-8')
_mob_faq = re.findall(r'<dt>(.*?)</dt><dd>(.*?)</dd>', mob_body, re.S)
LD_MOB = '<script type="application/ld+json">' + _json.dumps({"@context": "https://schema.org", "@graph": [g for g in _json.loads(LD_HOME[LD_HOME.index('{'):LD_HOME.rindex('}') + 1])['@graph'] if g['@type'] not in ('VideoObject', 'FAQPage')]
  + [{"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": _strip(q), "acceptedAnswer": {"@type": "Answer", "text": _strip(a)}} for q, a in _mob_faq]}]}, ensure_ascii=False).replace('</', '<\\/') + '</script>'
site_mob = site[:site.index('<meta name="theme-color"')] + f"""{GOOGLE_VERIFY}
{USEBODI_VERIFY}
{LD_MOB}
<meta name="theme-color" content="#000E29">
{FAV}
<link rel="preload" href="scenes/village-s.webp" as="image" type="image/webp" fetchpriority="high">
<link rel="preload" href="fonts/YoungSerif-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossorigin>
{ANALYTICS}
<style>{(SRC / 'mobile.css').read_text(encoding='utf-8')}</style>
</head>
<body>
{mob_body}
<script>
(function(){{
  {SAVE_SITE}
  initCurrency();
}})();
</script>
</body>
</html>
"""
(ROOT / 'bodi-site' / 'mobile.html').write_text(site_mob, encoding='utf-8')

# ---- waitlist page: bodi-site/waitlist.html ----
wl_body = (SRC / 'waitlist.html').read_text(encoding='utf-8')
wl_js = (SRC / 'waitlist.js').read_text(encoding='utf-8')
head_end = site.index('</head>')
wl_css = (SRC / 'waitlist.css').read_text(encoding='utf-8')
wl_head = site[:site.index('<meta name="theme-color"')] + f'<meta name="theme-color" content="#0B111B">\n{FAV}\n{ANALYTICS}\n<style>{home_css}{wl_css}</style>\n'
wl = head_for(wl_head, 'waitlist.html', 'Join the Bodi waitlist: early access to the AI focus buddy', 'Join the free waitlist for Bodi, the AI focus buddy for Chrome. Share your link to move up the leaderboard and get early access first.') + '</head>\n<body>\n' + wl_body + '\n<script>\n' + wl_js.replace('/*@SAVE@*/', SAVE_SITE) + '\n</script>\n</body>\n</html>\n'
(ROOT / 'bodi-site' / 'waitlist.html').write_text(wl, encoding='utf-8')
print('built', len(artifact), len(site), 'endpoint kept' if endpoint else 'no endpoint set')

# ---- privacy page: bodi-site/privacy.html ----
pv_body = (SRC / 'privacy.html').read_text(encoding='utf-8')
contact = CONTACT_EMAIL if CONTACT_EMAIL.startswith('[') else '<a href="mailto:%s">%s</a>' % (CONTACT_EMAIL, CONTACT_EMAIL)
pv_body = pv_body.replace('{{CONTACT_EMAIL}}', contact).replace('{{OWNER_NAME}}', OWNER_NAME)
pv = head_for(site[:head_end], 'privacy.html', 'Bodi privacy: what we collect and what we never see', 'What Bodi and the Bodi waitlist collect, where it is stored, what the Chrome extension can see, and how to have your data deleted.') + '</head>\n<body>\n' + pv_body + '\n</body>\n</html>\n'
(ROOT / 'bodi-site' / 'privacy.html').write_text(pv, encoding='utf-8')
print('built privacy.html')

# ---- welcome page (opened by the extension on install): bodi-site/welcome.html ----
wc_body = (SRC / 'welcome.html').read_text(encoding='utf-8')
wc_js = """(function(){
  /*@SAVE@*/
  // Link this browser's site visitor to the extension's anonymous install ID. No personal data involved.
  const x=qp.get('x')||'';
  if(/^[0-9a-f-]{36}$/i.test(x)){track('$create_alias',{distinct_id:MYCODE,alias:x});track('install_landing');}
})();"""
wc = site[:head_end].replace(HERO_PRELOAD, '').replace('<title>' + HOME_TITLE + '</title>', '<title>You are in · Bodi</title><meta name="robots" content="noindex">') + '</head>\n<body>\n' + wc_body + '\n<script>\n' + wc_js.replace('/*@SAVE@*/', SAVE_SITE) + '\n</script>\n</body>\n</html>\n'
(ROOT / 'bodi-site' / 'welcome.html').write_text(wc, encoding='utf-8')
print('built welcome.html')

# ---- guides, sitemap.xml and llms.txt ----
_guides.build({'src': SRC, 'out': ROOT / 'bodi-site', 'site_url': SITE_URL, 'org_ld': ORG_LD, 'app_ld': APP_LD, 'og_alt': OG_ALT,
               'fav': FAV, 'analytics': ANALYTICS, 'save': SAVE_SITE, 'home_updated': HOME_UPDATED})

# ---- the same pages on the app's own address: web/public/ ----
subprocess.run(['node', str(ROOT / 'scripts' / 'sync-landing.mjs')], check=True)
