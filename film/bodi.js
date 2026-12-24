// Bodi himself: loads the sculpt from film/blender/bodi.py, grows a coat of down on it, and bends him at the neck and shoulders.
import { Group, Mesh, Color, Vector3, Vector4, Data3DTexture, RGFormat, UnsignedByteType, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, InstancedBufferGeometry, InstancedBufferAttribute, BufferGeometry, BufferAttribute, MeshPhysicalMaterial, MeshStandardMaterial, MeshDepthMaterial, MeshBasicMaterial } from 'three';

const WING0 = .95, REST = .16;      // flipper angle in the sculpt (see bodi.py), and how far it hangs from straight down at rest
const PARTS = ['Torso', 'Head', 'EyeL', 'EyeR', 'HappyL', 'HappyR', 'FootL', 'FootR'], mix = (a, b, k) => a + (b - a) * k;

// A small tiling block of down: r = how close to the middle of a strand, g = a random number per strand.
function strands(n = 96, cell = 4) {
  const m = n / cell, d = new Uint8Array(n ** 3 * 2); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < m ** 3; c++) {
    const x = ((c % m) + rnd()) * cell, y = ((Math.floor(c / m) % m) + rnd()) * cell, z = (Math.floor(c / m / m) + rnd()) * cell, id = 40 + rnd() * 215, R = 3.3, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    for (let k = -3; k <= 3; k++) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const v = 1 - Math.hypot(X + i + .5 - x, Y + j + .5 - y, Z + k + .5 - z) / R; if (v <= 0) continue; const o = (((Z + k + n) % n) * n * n + ((Y + j + n) % n) * n + ((X + i + n) % n)) * 2; if (v * 255 > d[o]) { d[o] = v * 255; d[o + 1] = id; } }
  }
  const t = new Data3DTexture(d, n, n, n); t.format = RGFormat; t.type = UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const BEND = `
uniform vec3 uHead; uniform vec4 uWing;
mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);} mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);} mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
void bend(inout vec3 p,inout vec3 n,vec4 k){
  float s=p.x<0.?-1.:1.;vec3 o=vec3(.40*s,1.,0.);mat3 W=rx((s>0.?uWing.z:uWing.w)*k.a)*rz((s>0.?uWing.x:uWing.y)*k.a);p=W*(p-o)+o;n=W*n;
  vec3 h=uHead*k.b;mat3 H=rx(h.x)*ry(h.y)*rz(h.z);o=vec3(0.,1.05,0.);p=H*(p-o)+o;n=H*n;}`;

export function bodiKit(gltf, { shells = 22, low = false, crowd = 8 } = {}) {
  const src = gltf.scene, fur = strands(); src.updateMatrixWorld(true);
  // the packed meshes store positions as small integers; the bend needs real units
  const unpack = (name) => { const o = src.getObjectByName(name), a = o.geometry.attributes, g = new BufferGeometry(), v = new Vector3(), P = new Float32Array(a.position.count * 3), N = new Float32Array(P.length), K = new Float32Array(a.position.count * 4);
    for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(a.normal, i).toArray(N, i * 3); K.set([a.color.getX(i), a.color.getY(i), a.color.getZ(i), a.color.getW(i)], i * 4); }
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); g.setAttribute('kin', new BufferAttribute(K, 4)); g.setIndex(o.geometry.index); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.25; o.removeFromParent(); return g; };
  const hi = unpack('Skin'), lo = unpack('SkinLow');
  const coat = (g, n) => { const c = new InstancedBufferGeometry(); c.index = g.index; for (const k in g.attributes) c.setAttribute(k, g.attributes[k]); c.boundingSphere = g.boundingSphere; c.instanceCount = n; c.setAttribute('shell', new InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i / (n - 1)), 1)); return c; };
  const coats = { hi: coat(low ? lo : hi, shells), lo: coat(lo, crowd) };

  const skin = (u) => { const m = new MeshPhysicalMaterial({ color: '#fff', roughness: .82, sheen: .75, sheenRoughness: .42, sheenColor: new Color('#5E86D6'), envMapIntensity: .9 }); m.alphaToCoverage = true; m.alphaTest = .02;
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u, { uFur: { value: fur } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 kin;attribute float shell;varying vec3 vRest;varying vec4 vKin;varying float vShell;' + BEND)
        .replace('#include <beginnormal_vertex>', `vec3 bp=position,bn=normal;vRest=position;vKin=kin;vShell=shell;
          float len=.074*kin.g;vec3 lean=vec3(0.,-1.,-.12)-normal*dot(vec3(0.,-1.,-.12),normal);bp+=normal*len*shell*(1.-.25*shell)+lean*len*shell*shell*.75;bend(bp,bn,kin);vec3 objectNormal=bn;`)
        .replace('#include <begin_vertex>', 'vec3 transformed=bp;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler3D uFur;varying vec3 vRest;varying vec4 vKin;varying float vShell;')
        .replace('#include <color_fragment>', `
          float px=min(length(dFdx(vRest)),length(dFdy(vRest)))*2.5;vec2 f=textureGrad(uFur,vRest*2.5,vec3(px,0.,0.),vec3(0.,px,0.)).rg;float tuft=texture(uFur,vRest*.42+.3).r,wide=texture(uFur,vRest*.17).r;
          float tall=(.5+.5*f.g)*(.72+.5*tuft),near=smoothstep(.35,1.1,px*24.);
          float a=1.;if(vShell>.0){float th=mix(.1,.86,pow(vShell/max(tall,.05),1.25));a=smoothstep(th-.09,th+.09,f.r)*step(vShell,tall*1.05);a=mix(a,(1.-vShell)*.8,near*.7);if(a<.03)discard;}
          float belly=smoothstep(.485,.515,vKin.r+(f.g-.5)*.035*vKin.g+(f.r-.5)*.02);
          float tip=smoothstep(0.,1.,vShell);tip=mix(.62,tip,clamp(vKin.g*2.2,0.,1.));
          vec3 navy=mix(vec3(.0042,.0065,.0165),vec3(.0165,.026,.072),tip)*(.78+.5*f.g)*(.85+.3*wide);
          vec3 cream=mix(vec3(.60,.42,.285),vec3(.955,.80,.63),tip)*(.93+.1*f.g);cream=mix(cream,cream*vec3(1.,.9,.8),smoothstep(.62,.5,vKin.r)*.5);
          diffuseColor.rgb=mix(navy,cream,belly);diffuseColor.a=a;`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor*=mix(1.,.12,belly)*mix(.35,1.,tip);');
    }; m.customProgramCacheKey = () => 'bodi-down'; return m; };
  const shade = (u) => { const m = new MeshDepthMaterial(); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 kin;' + BEND).replace('#include <begin_vertex>', 'vec3 transformed=position,bn=normal;bend(transformed,bn,kin);'); }; m.customProgramCacheKey = () => 'bodi-shade'; return m; };

  // everything that isn't down. The bumpy ones get their grain from the same block of noise.
  const bump = (m, scale, amt) => { m.onBeforeCompile = (sh) => { sh.uniforms.uFur = { value: fur }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=(modelMatrix*vec4(position,0.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler3D uFur;varying vec3 vRest;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{vec3 q=vRest*${scale.toFixed(2)};float e=.012,h=texture(uFur,q).r;vec3 g=vec3(texture(uFur,q+vec3(e,0.,0.)).r-h,texture(uFur,q+vec3(0.,e,0.)).r-h,texture(uFur,q+vec3(0.,0.,e)).r-h);g=(viewMatrix*vec4(g,0.)).xyz;normal=normalize(normal-(g-dot(g,normal)*normal)*${amt.toFixed(2)});}`); }; m.customProgramCacheKey = () => 'bump' + scale + '_' + amt; return m; };
  const M = {
    eye: new MeshPhysicalMaterial({ color: '#FFE6C8', roughness: .16, clearcoat: 1, clearcoatRoughness: .03, emissive: '#FFE2C0', emissiveIntensity: .2 }),
    beak: bump(new MeshPhysicalMaterial({ color: '#F0902F', roughness: .42, clearcoat: .5, clearcoatRoughness: .3 }), 1.3, .12),
    foot: bump(new MeshPhysicalMaterial({ color: '#EE9238', roughness: .55, clearcoat: .22, clearcoatRoughness: .45 }), 1.6, .5),
    claw: new MeshPhysicalMaterial({ color: '#3A2A26', roughness: .35, clearcoat: .6 }),
    shell: new MeshPhysicalMaterial({ color: '#24407F', roughness: .38, clearcoat: .7, clearcoatRoughness: .16 }),
    cap: new MeshPhysicalMaterial({ color: '#4C8BE0', roughness: .32, clearcoat: .8, clearcoatRoughness: .12 }),
    metal: new MeshStandardMaterial({ color: '#C9D6E8', roughness: .24, metalness: 1 }),
    leather: bump(new MeshPhysicalMaterial({ color: '#1B2547', roughness: .55, clearcoat: .2, clearcoatRoughness: .5 }), 3.4, .5),
  };
  src.traverse((o) => { if (!o.isMesh) return; o.material = M[o.material.name]; o.castShadow = o.receiveShadow = true; });

  // tint: [shell, cap] colours for a friend's headphones
  function make(main, tint) {
    const own = tint && { shell: M.shell.clone(), cap: M.cap.clone() }; if (own) { own.shell.color.set(tint[0]); own.cap.color.set(tint[1]); }
    const wrap = new Group(), mid = new Group(), root = src.clone(true), p = {}, u = { uHead: { value: new Vector3() }, uWing: { value: new Vector4() } }; wrap.add(mid); mid.add(root); mid.position.y = 1; root.position.y = -1;
    root.traverse((o) => { if (PARTS.includes(o.name)) p[o.name] = o; if (!main) o.castShadow = o.receiveShadow = false; if (own && o.isMesh) o.material = o.material === M.shell ? own.shell : o.material === M.cap ? own.cap : o.material; });
    const body = new Mesh(main ? coats.hi : coats.lo, skin(u)); body.position.y = -p.Torso.position.y; body.receiveShadow = !!main; p.Torso.add(body);
    if (main) { const s = new Mesh(lo, new MeshBasicMaterial({ colorWrite: false, depthWrite: false })); s.customDepthMaterial = shade(u); s.castShadow = true; s.position.copy(body.position); p.Torso.add(s); }
    return { wrap, mid, root, p, u, fz: p.FootL.position.z, s: Math.random() * 9 };
  }
  // o: w flippers out (0 down, 1 straight out), f feet back, h head pitch, y head yaw, j joy; optional wave, look, tilt, fw
  function pose(b, o, now, amp = 1) {
    const { p, u } = b, tt = now * .001 + b.s, fly = o.f > .5, flap = Math.sin(tt * (fly ? 7 : 2.1)) * (fly ? .13 : .025) * amp, br = Math.sin(tt * 2.1) * .008 * amp, wv = o.wave || 0;
    const L = mix(o.w * 1.5 + flap, Math.sin(tt * 9) * .26 + 2.3, wv), R = o.w * 1.5 + flap; u.uWing.value.set(REST + L - WING0, -(REST + R - WING0), o.fw || 0, o.fw || 0);
    p.FootL.rotation.x = o.f * 1.15 + (fly ? Math.sin(tt * 7) * .16 : 0); p.FootR.rotation.x = o.f * 1.15 - (fly ? Math.sin(tt * 7) * .16 : 0);
    p.FootL.position.z = p.FootR.position.z = b.fz + Math.max(0, -o.f) * .28;
    p.Head.rotation.set(o.h + Math.sin(tt * 1.3) * .02 * amp, o.y + (o.look || 0), (o.tilt || 0) + Math.sin(tt * .9) * .025 * amp); u.uHead.value.set(p.Head.rotation.x, p.Head.rotation.y, p.Head.rotation.z); p.Torso.scale.set(1 - br * .5, 1 + br, 1 - br * .5);
    const joy = o.j > .5, bl = (tt % 3.7) < .13 ? .1 : 1; p.EyeL.visible = p.EyeR.visible = !joy; p.HappyL.visible = p.HappyR.visible = joy; p.EyeL.scale.y = p.EyeR.scale.y = bl;
  }
  return { make, pose };
}
