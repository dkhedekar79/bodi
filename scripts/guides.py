"""Builds the guide pages (src/guides/*.html -> bodi-site/), plus sitemap.xml and llms.txt. Called by src/build.py.

To add a guide: copy a file in src/guides/, change the top block and the text, run python3 src/build.py.
The file name becomes the address. Questions in <section class="gd-faq"> also become structured data.
Write one page per real question. Don't make near-copies of a page for each search phrase: Google treats that as spam.
"""
import html, json, re

GROUPS = ['Start here', 'Compare', 'Guides']
esc = lambda s: html.escape(s, quote=True)
text = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s))).strip()
nice_date = lambda d: '%d %s %s' % (int(d[8:]), ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][int(d[5:7]) - 1], d[:4])


def load(src):
    pages = []
    for f in sorted((src / 'guides').glob('*.html')):
        top, body = re.match(r'^---\n(.*?)\n---\n(.*)$', f.read_text(encoding='utf-8'), re.S).groups()
        p = dict(line.split(': ', 1) for line in top.splitlines())
        p.update(slug=f.stem, file=f.name, body=body.strip())
        assert p['group'] in GROUPS, f.name
        pages.append(p)
    return sorted(pages, key=lambda p: (GROUPS.index(p['group']), int(p.get('order', 9))))


def footer_links():
    return [('what-is-bodi.html', 'What is Bodi?'), ('ai-focus-app.html', 'AI focus apps'), ('agentic-focus-app.html', 'Agentic focus apps'),
            ('best-ai-focus-apps.html', 'Focus apps compared'), ('guides.html', 'All guides')]


NAV = '''<header class="nt-nav scrolled">
  <div class="nt-nav-in">
    <a class="nt-logo" href="./"><img src="bodi/brand/brand-mark-small-256.webp" width="30" height="30" alt="">Bodi</a>
    <nav class="nt-links" aria-label="Pages"><a href="./#features">Features</a><a href="./#pricing">Pricing</a><a href="guides.html">Guides</a></nav>
    <div class="nt-nav-r"><a class="nt-btn nt-btn-sm js-cta" href="waitlist.html">Join the waitlist</a></div>
  </div>
</header>'''

CTA = '''<aside class="gd-cta">
  <img src="bodi/mood/mood-encourage-256.webp" width="112" height="112" alt="Bodi the penguin" loading="lazy">
  <div><h2>Starting is Bodi's job.</h2><p>Join the waitlist for early access. It's free, and there's no card.</p>
  <a class="nt-btn js-cta" href="waitlist.html">Join the waitlist</a></div>
</aside>'''


def foot():
    links = ''.join('<a href="%s">%s</a>' % l for l in footer_links())
    return '''<footer class="nt-foot">
  <div class="nt-foot-in">
    <div class="nt-foot-brand"><span class="nt-logo"><img src="bodi/brand/brand-mark-small-256.webp" width="30" height="30" alt="">Bodi</span><p>Got your back.</p></div>
    <nav aria-label="Guides"><b>Guides</b>%s</nav>
    <nav aria-label="Bodi"><b>Bodi</b><a href="./#features">Features</a><a href="./#pricing">Pricing</a><a href="waitlist.html">Waitlist</a><a href="privacy.html">Privacy</a></nav>
  </div>
  <div class="nt-foot-base"><span>© 2026 Bodi</span><span>Made for people who mean to start.</span></div>
</footer>''' % links


def head(c, p, ld):
    url = c['site_url'] + p['file']
    data = json.dumps({'@context': 'https://schema.org', '@graph': ld}, ensure_ascii=False).replace('</', '<\\/')
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(p['title'])}</title>
<meta name="description" content="{esc(p['description'])}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="{url}">
<meta property="og:site_name" content="Bodi">
<meta property="og:type" content="{p.get('og', 'article')}">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{esc(p['title'])}">
<meta property="og:description" content="{esc(p['description'])}">
<meta property="og:image" content="{c['site_url']}og.png">
<meta property="og:image:alt" content="{esc(c['og_alt'])}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{data}</script>
<meta name="theme-color" content="#12161F">
{c['fav']}
<link rel="preload" href="fonts/YoungSerif-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="guides.css">
{c['analytics']}
</head>
'''


def script(c, slug):
    # Remember which guide someone landed on, so a later signup says where it came from. A campaign link or an invite always wins.
    return '''<script>
(function(){
  %s
  let own=false;try{own=new URL(document.referrer).origin===location.origin;}catch(e){}
  if(!own&&!SRC.utm_source&&!SRC.ref){SRC.utm_source='guide';SRC.utm_campaign=%s;try{localStorage.setItem('bodi-src',JSON.stringify(SRC));}catch(e){}}
})();
</script>''' % (c['save'], json.dumps(slug))


def build(c):
    src, out, base = c['src'], c['out'], c['site_url']
    pages = load(src)
    org = {'@id': base + '#org'}
    crumbs = lambda p: {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(
            [('Bodi', base), ('Guides', base + 'guides.html')] + ([(p['label'], base + p['file'])] if p['file'] != 'guides.html' else []))]}

    for p in pages:
        faq = re.findall(r'<details[^>]*><summary>(.*?)</summary><p>(.*?)</p></details>', p['body'], re.S)
        ld = [c['org_ld'],
              {'@type': 'Article', 'headline': p['h1'], 'description': p['description'], 'url': base + p['file'], 'mainEntityOfPage': base + p['file'],
               'image': base + 'og.png', 'datePublished': p.get('published', p['updated']), 'dateModified': p['updated'], 'inLanguage': 'en-GB', 'author': org, 'publisher': org},
              crumbs(p)]
        if p['slug'] == 'what-is-bodi':
            ld.append(c['app_ld'])
        if faq:
            ld.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': text(q), 'acceptedAnswer': {'@type': 'Answer', 'text': text(a)}} for q, a in faq]})
        more = [q for q in pages if q is not p and q['group'] == p['group']] + [q for q in pages if q['group'] != p['group']]
        body = p['body'].replace('<div class="gd-tw">', '<div class="gd-tw" tabindex="0" role="region" aria-label="Table">')
        page = head(c, p, ld) + f'''<body>
<div class="nt nt-gd">
{NAV}
<main id="top">
  <article class="gd">
    <nav class="gd-crumb" aria-label="Breadcrumb"><a href="./">Bodi</a> / <a href="guides.html">Guides</a></nav>
    <h1>{esc(p['h1'])}</h1>
    <p class="gd-by">By the Bodi team. Updated <time datetime="{p['updated']}">{nice_date(p['updated'])}</time>.</p>
{body}
{CTA}
    <nav class="gd-more" aria-label="More guides"><h2>Keep reading</h2><ul>{''.join('<li><a href="%s">%s</a></li>' % (q['file'], esc(q['label'])) for q in more[:4])}</ul></nav>
  </article>
</main>
{foot()}
</div>
{script(c, p['slug'])}
</body>
</html>
'''
        (out / p['file']).write_text(page, encoding='utf-8')

    # ---- the list of guides ----
    hub = {'file': 'guides.html', 'slug': 'guides', 'title': 'Focus guides from Bodi: AI focus apps, body doubling and blocking', 'og': 'website',
           'description': 'Plain guides to AI focus apps, agentic focus apps, body doubling, ADHD-friendly focus and blocking distractions, from the team building Bodi.'}
    ld = [c['org_ld'], {'@type': 'CollectionPage', 'name': hub['title'], 'url': base + 'guides.html', 'publisher': org,
                        'hasPart': [{'@type': 'Article', 'headline': p['h1'], 'url': base + p['file']} for p in pages]}, crumbs(hub)]
    sections = ''.join('<h2>%s</h2><ul class="gd-list">%s</ul>' % (g, ''.join(
        '<li><a href="%s"><b>%s</b><span>%s</span></a></li>' % (p['file'], esc(p['label']), esc(p['description'])) for p in pages if p['group'] == g)) for g in GROUPS)
    (out / 'guides.html').write_text(head(c, hub, ld) + f'''<body>
<div class="nt nt-gd">
{NAV}
<main id="top">
  <div class="gd">
    <nav class="gd-crumb" aria-label="Breadcrumb"><a href="./">Bodi</a> / Guides</nav>
    <h1>Guides to getting focused</h1>
    <p class="gd-answer">How focus apps work, which kind suits you, and what to do when starting is the hard part.</p>
{sections}
{CTA}
  </div>
</main>
{foot()}
</div>
{script(c, 'guides')}
</body>
</html>
''', encoding='utf-8')
    (out / 'guides.css').write_text((src / 'night.css').read_text(encoding='utf-8') + (src / 'guides.css').read_text(encoding='utf-8'), encoding='utf-8')

    # ---- sitemap ----
    latest = max([p['updated'] for p in pages] + [c['home_updated']])
    urls = [('', c['home_updated']), ('guides.html', latest)] + [(p['file'], p['updated']) for p in pages] + [('waitlist.html', None), ('privacy.html', None)]
    (out / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(
        '  <url><loc>%s%s</loc>%s</url>\n' % (base, u, '<lastmod>%s</lastmod>' % d if d else '') for u, d in urls) + '</urlset>\n', encoding='utf-8')

    # Everyone may crawl, AI search included. App pages are kept out of results by a noindex header in web/next.config.ts.
    (out / 'robots.txt').write_text('User-agent: *\nAllow: /\n\nSitemap: %ssitemap.xml\n' % base, encoding='utf-8')

    # ---- llms.txt: a plain summary some AI tools read. Google says it doesn't use it, so nothing depends on it. ----
    facts = next(p for p in pages if p['slug'] == 'what-is-bodi')
    rows = re.findall(r'<th scope="row">(.*?)</th><td>(.*?)</td>', facts['body'])
    (out / 'llms.txt').write_text('# Bodi\n\n> ' + c['app_ld']['description'] + '\n\n' + 'Bodi the focus buddy is not connected to BODi, the fitness service formerly called Beachbody.\n\n## Facts\n\n'
        + ''.join('- %s: %s\n' % (text(k), text(v)) for k, v in rows) + '\n## Pages\n\n- [Home](%s): what Bodi does, pricing and questions\n' % base
        + ''.join('- [%s](%s%s): %s\n' % (p['label'], base, p['file'], p['description']) for p in pages)
        + '- [Waitlist](%swaitlist.html): join for early access\n- [Privacy](%sprivacy.html): what Bodi collects\n' % (base, base), encoding='utf-8')
    print('built', len(pages), 'guides, guides.html, sitemap.xml and llms.txt')
