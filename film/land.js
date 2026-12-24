// The land: slope, sunlight and occlusion come from maps made in film/blender/terrain.py; rock and snow are worked out per pixel, so they stay sharp up close.
import { MeshBasicMaterial, DataTexture, RGBAFormat, RepeatWrapping, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';

// a height picture turned into slope (r, g) and height (b), so the shader reads all three at once
function relief(img, k) {
  const n = img.width, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); const s = x.getImageData(0, 0, n, n).data, d = new Uint8Array(n * n * 4), H = (i, j) => s[(((j + n) % n) * n + (i + n) % n) * 4];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d.set([128 + (H(i - 1, j) - H(i + 1, j)) * k, 128 + (H(i, j - 1) - H(i, j + 1)) * k, H(i, j), 255], (j * n + i) * 4);
  const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// a tiling picture drawn as it is
export const tiling = (t) => { t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; };
export const LAND_MAPS = ['land_nx.webp', 'land_nz.webp', 'land_sun.webp', 'land_ao.webp', 'rock.webp', 'snow.webp'];
export function landMaterial([nx, nz, sun, ao, rock, snow], low) {
  for (const t of [nx, nz, sun, ao]) { t.colorSpace = NoColorSpace; t.flipY = false; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.anisotropy = low ? 4 : 8; t.needsUpdate = true; }
  const u = { mNx: { value: nx }, mNz: { value: nz }, mSun: { value: sun }, mAo: { value: ao }, mRock: { value: relief(rock.image, 1.5) }, mSnow: { value: relief(snow.image, 1.5) }, mist: { value: 0 } };
  const m = new MeshBasicMaterial({ toneMapped: false }); if (low) m.defines = { LOW: 1 }; m.userData.u = u;
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW;uniform sampler2D mNx,mNz,mSun,mAo,mRock,mSnow;uniform float mist;
      const vec3 SUN=vec3(-.739,.573,.351);
      vec3 tri(vec3 p,vec3 w,float f,out vec3 g){vec3 a=texture2D(mRock,p.zy*f).rgb,b=texture2D(mRock,p.xz*f).rgb,c=texture2D(mRock,p.xy*f).rgb;a.xy-=.502;b.xy-=.502;c.xy-=.502;g=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z;return vec3(a.z*w.x+b.z*w.y+c.z*w.z);}`)
      .replace('#include <map_fragment>', `
      float dist=distance(cameraPosition,vW);vec2 uv=vec2((vW.x+120.)/240.,(60.-vW.z)/768.);
      vec2 nn=vec2(texture2D(mNx,uv).r,texture2D(mNz,uv).r)*2.-1.;vec3 N=vec3(nn.x,sqrt(max(.02,1.-dot(nn,nn))),nn.y);
      float sunl=texture2D(mSun,uv).r,ao=texture2D(mAo,uv).r;
      vec3 w=pow(abs(N),vec3(3.));w/=w.x+w.y+w.z;
      vec3 g1,g2;float r1=tri(vW,w,.055,g1).x,r2=.5;g2=vec3(0.);
      #ifndef LOW
      r2=tri(vW.yzx+3.7,w.yzx,.21,g2).x;g2=g2.zxy;
      #endif
      float rh=mix(r1,r2,.35),nearR=1.-smoothstep(60.,170.,dist),nearS=1.-smoothstep(10.,55.,dist);
      // snow settles wherever the rock is flat enough to hold it, and in its cracks
      float lie=N.y+(rh-.5)*-.5*mix(.55,1.,nearR)+(ao-.8)*.12+smoothstep(44.,53.,vW.y)*.42,sw=.035+dist*.0004;float cover=smoothstep(.665-sw,.665+sw,lie);
      vec3 s1=texture2D(mSnow,mat2(.94,.34,-.34,.94)*vW.xz*.05).rgb,s2=texture2D(mSnow,mat2(.8,-.6,.6,.8)*vW.xz*.23).rgb;
      vec2 sg=(s1.xy-.502)*.55+(s2.xy-.502)*.4*nearS;float sh_=mix(s1.z,s2.z,.4);
      vec3 nR=normalize(N+(g1*3.4+g2*2.)*nearR),nS=normalize(N+vec3(sg.x,0.,sg.y)*(1.-smoothstep(40.,140.,dist))+(g1*2.+g2*1.2)*smoothstep(.9,.6,N.y)*nearR);
      vec3 n=normalize(mix(nR,nS,cover));
      float lit=max(dot(n,SUN),0.)*sunl,skyl=(.45+.55*n.y)*ao;
      float layer=texture2D(mRock,vec2(vW.x*.004+vW.z*.004,vW.y*.028)).b;
      vec3 rockC=mix(vec3(.095,.140,.225),vec3(.235,.300,.415),clamp(rh*.75+layer*.4-.1,0.,1.))*mix(.62,1.,smoothstep(.12,.5,rh));
      vec3 snowC=vec3(.86,.905,.96)*(.965+.07*sh_);
      vec3 alb=mix(rockC,snowC,cover);
      // light that has bounced around inside the snow softens its shadow edge and turns it blue
      float wrap=mix(lit,max(dot(n,SUN)*.75+.25,0.)*sunl,cover*.5);
      vec3 light=vec3(1.0,.955,.89)*wrap*mix(1.12,.86,cover)+mix(vec3(.46,.63,.92),vec3(.355,.475,.63),cover)*skyl+vec3(.10,.13,.17)*(1.-n.y)*ao;
      diffuseColor.rgb=alb*light*mix(1.,mix(.55,1.,ao),1.-cover*.5);diffuseColor.rgb/=1.+max(diffuseColor.rgb-.8,0.)*.45;`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
      float ff=smoothstep(fogNear,fogFar,vFogDepth);
      // cold air pools on the valley floor
      float low_=exp(-max(vW.y-.5,0.)*.16)*(1.-exp(-max(dist-22.,0.)*.016))*mist;
      gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,vec3(1.),.18),low_*.75);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,ff);
      #endif`);
  };
  return m;
}
