import { chromium } from 'playwright'; import fs from 'node:fs';
const R='/home/claude/bodi/bodi-site', out=process.argv[2]; fs.mkdirSync(out,{recursive:true});
const posts=JSON.parse(fs.readFileSync('/tmp/social/posts.json','utf8'));
const f=n=>'data:font/woff2;base64,'+fs.readFileSync(`${R}/fonts/${n}.woff2`).toString('base64');
const im=n=>'data:image/webp;base64,'+fs.readFileSync(`${R}/bodi/${n.split('-')[0]}/${n}.webp`).toString('base64');
const night='data:image/webp;base64,'+fs.readFileSync(`${R}/hero-night.webp`).toString('base64');
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1350}});
for(const post of posts){ post.slides.forEach(async()=>{}); 
 for(const [i,s] of post.slides.entries()){
  const n=post.slides.length;
  await p.setContent(`<html><head><style>
  @font-face{font-family:YS;src:url(${f('YoungSerif-Regular')})}@font-face{font-family:MS;src:url(${f('MonaSans-Regular')})}@font-face{font-family:MSB;src:url(${f('MonaSans-SemiBold')})}@font-face{font-family:CP;src:url(${f('Compagnon-Medium')})}
  body{margin:0;width:1080px;height:1350px;overflow:hidden;background:#12161F;color:#F4EFE6;font-family:MS}
  .bg{position:absolute;inset:0;background:url(${night}) center/cover;opacity:${i===0?.55:.18}}
  .sh{position:absolute;inset:0;background:linear-gradient(180deg,rgba(18,22,31,.2),rgba(18,22,31,.85) 70%)}
  .w{position:absolute;inset:0;padding:96px 88px;display:flex;flex-direction:column}
  .k{font-family:CP;letter-spacing:.14em;text-transform:uppercase;color:#F2B544;font-size:30px}
  h1{font-family:YS;font-weight:400;font-size:${s.h.length>48?78:92}px;line-height:1.06;margin:28px 0 0;letter-spacing:-.01em}
  p{font-size:38px;line-height:1.35;color:#C9CDD6;margin:28px 0 0;max-width:860px}
  img{position:absolute;right:70px;bottom:120px;width:${s.cta?380:420}px;filter:drop-shadow(0 30px 40px rgba(0,0,0,.45))}
  .ft{position:absolute;left:88px;right:88px;bottom:64px;display:flex;justify-content:space-between;align-items:center;font-size:28px;color:#9AA1AE}
  .lg{font-family:YS;color:#F4EFE6;font-size:36px}
  .cta{display:inline-block;margin-top:48px;background:#F2B544;color:#12161F;font-family:MSB;font-size:36px;padding:26px 40px;border-radius:999px}
  .dots i{display:inline-block;width:12px;height:12px;border-radius:9px;background:#3A4150;margin-left:8px}.dots i.on{background:#F2B544}
  </style></head><body><div class="bg"></div><div class="sh"></div><div class="w">
  <span class="k">${s.k}</span><h1>${s.h}</h1>${s.sub?`<p>${s.sub}</p>`:''}${s.cta?'<span class="cta" style="align-self:flex-start">Join the waitlist · link in bio</span>':''}
  </div><img src="${im(s.img)}"><div class="ft"><span class="lg">Bodi</span><span class="dots">${post.slides.map((_,j)=>`<i class="${j===i?'on':''}"></i>`).join('')}</span></div></body></html>`);
  await p.waitForTimeout(150);
  await p.screenshot({path:`${out}/${post.id}-${i+1}.png`, type:'png'});
 }}
await b.close();
