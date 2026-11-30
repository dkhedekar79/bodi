/* Bodi, the 3D character. Needs THREE (r128 UMD). Falls back to the CSS blob when WebGL is unavailable.
   API: window.bodi.setState('watch'|'setup'|'nudge'|'lock'|'proud'), window.bodi.ready */
(function(){
  const stage=document.getElementById('bodi-stage');
  const canvas=document.getElementById('bodi-canvas');
  const shadow=document.getElementById('bodi-shadow');
  const api={ready:false,setState(){}};
  window.bodi=api;
  if(!stage||!canvas)return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let gl=null;
  try{gl=canvas.getContext('webgl2')||canvas.getContext('webgl');}catch(e){}
  if(!window.THREE||!gl){stage.classList.add('no3d');return;}
  const T=window.THREE;

  const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  renderer.outputEncoding=T.sRGBEncoding;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.95;
  const scene=new T.Scene();
  const cam=new T.PerspectiveCamera(30,1,.1,50);
  cam.position.set(0,.1,6.1);

  // lights
  scene.add(new T.HemisphereLight(0xE4ECFF,0xFFB48A,.45));
  const key=new T.DirectionalLight(0xFFF4EC,1.35);key.position.set(-2.5,3.2,4.5);scene.add(key);
  const rim=new T.DirectionalLight(0xB9CCFF,1.6);rim.position.set(3.5,1.5,-3);scene.add(rim);
  const warm=new T.PointLight(0xFF9A5C,.7,10);warm.position.set(0,-2.2,2);scene.add(warm);

  const root=new T.Group();scene.add(root);
  const body=new T.Group();root.add(body);

  // body: soft gumdrop shape with a gentle live wobble
  const geo=new T.SphereGeometry(1,112,112);
  const pos=geo.attributes.position;const base=new Float32Array(pos.array.length);
  for(let i=0;i<pos.count;i++){
    let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    y*=.93; if(y<-.55){y=-.55+(y+.55)*.45;}           // flatter base
    const k=1+.06*Math.max(0,-y);x*=k;z*=k;            // wider bottom
    base[i*3]=x;base[i*3+1]=y;base[i*3+2]=z;
  }
  const mat=new T.MeshPhysicalMaterial({color:new T.Color(0xFF5A1F).convertSRGBToLinear(),roughness:.42,metalness:0,clearcoat:.5,clearcoatRoughness:.3,emissive:new T.Color(0xB33A0C).convertSRGBToLinear(),emissiveIntensity:.18});
  const mesh=new T.Mesh(geo,mat);body.add(mesh);

  // face
  const face=new T.Group();body.add(face);
  const dark=new T.MeshPhysicalMaterial({color:0x0A0604,roughness:.18,clearcoat:1,clearcoatRoughness:.08});
  const white=new T.MeshBasicMaterial({color:0xFFFFFF});
  function eye(x){
    const g=new T.Group();
    const e=new T.Mesh(new T.SphereGeometry(.125,32,32),dark);e.scale.set(1,1.42,.7);g.add(e);
    const h=new T.Mesh(new T.SphereGeometry(.036,16,16),white);h.position.set(.035,.075,.08);g.add(h);
    const h2=new T.Mesh(new T.SphereGeometry(.016,12,12),white);h2.position.set(-.03,-.05,.085);g.add(h2);
    g.position.set(x,.14,.9);face.add(g);return g;
  }
  const eL=eye(-.3),eR=eye(.3);
  function brow(x,s){
    const m=new T.Mesh(new T.CylinderGeometry(.026,.026,.2,12),new T.MeshPhysicalMaterial({color:0x1A0F0A,roughness:.3,transparent:true}));
    m.rotation.z=Math.PI/2;m.position.set(x,.43,.86);m.userData.side=s;face.add(m);return m;
  }
  const bL=brow(-.3,-1),bR=brow(.3,1);
  const mouthMat=dark;
  const mouth=new T.Mesh(new T.TorusGeometry(.085,.02,10,28,Math.PI),mouthMat);
  mouth.rotation.z=Math.PI;mouth.position.set(0,-.07,.97);face.add(mouth);
  // cheeks: soft painted blush
  const cv=document.createElement('canvas');cv.width=cv.height=64;const cx=cv.getContext('2d');
  const gr=cx.createRadialGradient(32,32,2,32,32,32);gr.addColorStop(0,'rgba(255,120,150,.75)');gr.addColorStop(1,'rgba(255,120,150,0)');
  cx.fillStyle=gr;cx.fillRect(0,0,64,64);
  const blush=new T.MeshBasicMaterial({map:new T.CanvasTexture(cv),transparent:true,depthWrite:false});
  [-1,1].forEach(s=>{const c=new T.Mesh(new T.PlaneGeometry(.34,.22),blush);c.position.set(.52*s,-.06,.83);c.rotation.y=.5*s;face.add(c);});

  // state targets
  const S={
    watch:{lean:0,eyeY:1,eyeLift:0,brow:0,browOn:0,smile:1,mouthW:1},
    setup:{lean:-.05,eyeY:1,eyeLift:.01,brow:.1,browOn:0,smile:1.1,mouthW:1},
    nudge:{lean:.16,eyeY:.82,eyeLift:0,brow:-.28,browOn:1,smile:.15,mouthW:.8},
    lock:{lean:.08,eyeY:.62,eyeLift:-.01,brow:.42,browOn:1,smile:-.25,mouthW:.9},
    proud:{lean:-.08,eyeY:.32,eyeLift:.05,brow:.12,browOn:0,smile:1.6,mouthW:1.25}
  };
  let cur={...S.watch},tgt=S.watch,state='watch';
  let hop=0,hopV=0,spin=0,spinT=0,squash=0,squashV=0;
  api.setState=function(n){if(!S[n])return;state=n;tgt=S[n];
    if(n==='proud'){hopV=.11;squashV=-.06;}
    if(n==='setup'){spinT+=Math.PI*2;}
    if(n==='nudge'){squashV=.05;}
    if(n==='lock'){squashV=.08;}};
  canvas.addEventListener('pointerdown',()=>{hopV=.13;squashV=-.07;const prev=state;api.setState('proud');clearTimeout(api._t);api._t=setTimeout(()=>api.setState(prev==='proud'?'watch':prev),1400);});

  // pointer look
  let mx=0,my=0,lx=0,ly=0;
  addEventListener('pointermove',e=>{mx=(e.clientX/innerWidth)*2-1;my=(e.clientY/innerHeight)*2-1;},{passive:true});

  // blink
  let blink=0,nextBlink=performance.now()+2200;

  function size(){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();}
  size();if('ResizeObserver' in window)new ResizeObserver(size).observe(stage);else addEventListener('resize',size);

  let visible=true;
  if('IntersectionObserver' in window)new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible)requestAnimationFrame(tick);}).observe(stage);

  const L=(a,b,k)=>a+(b-a)*k;
  let last=performance.now();
  function tick(now){
    if(!visible)return;
    const dt=Math.min(.05,(now-last)/1000);last=now;const t=now/1000;
    for(const k in cur)cur[k]=L(cur[k],tgt[k],1-Math.pow(.001,dt));
    // wobble
    const amp=reduce?0:.022;
    for(let i=0;i<pos.count;i++){
      const x=base[i*3],y=base[i*3+1],z=base[i*3+2];
      const w=1+amp*Math.sin(x*3.1+t*1.7)*Math.sin(y*2.7+t*1.3)+amp*.6*Math.sin(z*3.3-t*1.1);
      pos.setXYZ(i,x*w,y*w,z*w);
    }
    pos.needsUpdate=true;geo.computeVertexNormals();
    // springs
    hopV-=dt*.55;hop+=hopV;if(hop<0){hop=0;hopV=Math.abs(hopV)>.02?-hopV*.35:0;if(Math.abs(hopV)>.02)squashV+=.05;}
    squashV+=(-squash*120-squashV*14)*dt;squash+=squashV*dt*6;
    spin=L(spin,spinT,1-Math.pow(.02,dt));
    const bob=reduce?0:Math.sin(t*1.6)*.06;const breathe=reduce?0:Math.sin(t*1.6+1)*.012;
    root.position.y=bob+hop*2.2-.05;
    root.scale.set(1+breathe+squash*.5,1-squash-breathe*.5,1+breathe+squash*.5);
    lx=L(lx,mx,1-Math.pow(.02,dt));ly=L(ly,my,1-Math.pow(.02,dt));
    body.rotation.y=lx*.42+spin;body.rotation.x=ly*.22+cur.lean;body.rotation.z=-lx*.05;
    face.position.x=lx*.03;face.position.y=-ly*.02;
    // blink
    if(now>nextBlink){blink=1;nextBlink=now+2400+Math.random()*3200;}
    blink=Math.max(0,blink-dt*7);const bl=blink>0?Math.abs(Math.cos(blink*Math.PI)):1;
    const ey=Math.max(.06,cur.eyeY*(blink>0?Math.max(.08,1-Math.sin(blink*Math.PI)):1));
    [eL,eR].forEach(e=>{e.scale.y=ey;e.position.y=.14+cur.eyeLift;});
    [bL,bR].forEach(b=>{b.visible=cur.browOn>.05;b.material.opacity=cur.browOn;b.rotation.x=0;b.rotation.y=0;b.rotation.z=Math.PI/2+b.userData.side*cur.brow;b.position.y=.42+(cur.brow>0?-.03:.02);});
    mouth.scale.set(cur.mouthW,Math.max(.12,Math.abs(cur.smile))*.9,1);
    mouth.rotation.z=cur.smile>=0?Math.PI:0;mouth.position.y=cur.smile>=0?-.06:-.13;
    if(shadow){const s=1-Math.min(.35,hop*2.5)+bob*.6;shadow.style.transform=`translateX(-50%) scale(${s.toFixed(3)})`;shadow.style.opacity=(.55-hop*2).toFixed(2);}
    renderer.render(scene,cam);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  stage.classList.add('has3d');api.ready=true;
})();
