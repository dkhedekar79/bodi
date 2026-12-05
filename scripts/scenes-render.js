// Rasterise bodi-site/scene-*.svg to .webp (2400px wide). Run after scripts/scenes.py.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
(async()=>{const dir=path.join(__dirname,'..','bodi-site');const b=await chromium.launch();
for(const n of ['night','dusk','dawn']){const p=await b.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1.5});
 await p.setContent(`<style>html,body{margin:0}</style><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(dir,`scene-${n}.svg`)).toString('base64')}" style="display:block;width:1600px;height:900px">`);
 await p.waitForTimeout(400);await p.screenshot({path:path.join(dir,`scene-${n}.png`)});await p.close();}
await b.close();})();
