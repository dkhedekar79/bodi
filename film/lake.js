// Frozen lakes on the valley floor. One mirror is shared by all of them: it moves to whichever lake the camera is near.
import { CircleGeometry, Vector3 } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const shader = { name: 'Lake',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, mIce: { value: null }, mSnow: { value: null }, mid: { value: new Vector3() }, R: { value: 10 }, fogC: { value: null }, fogR: { value: null }, clear: { value: 0 }, fade: { value: 1 } },
  vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vW;varying float vD;void main(){vUv=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 m=viewMatrix*w;vD=-m.z;gl_Position=projectionMatrix*m;}',
  fragmentShader: `uniform sampler2D tDiffuse,mIce,mSnow;uniform vec3 mid,fogC;uniform vec2 fogR;uniform float R,clear,fade;varying vec4 vUv;varying vec3 vW;varying float vD;
    void main(){
      vec2 p=vW.xz;vec3 V=normalize(cameraPosition-vW);float dist=distance(cameraPosition,vW);
      vec3 s1=texture2D(mSnow,p*.037).rgb,s2=texture2D(mSnow,p.yx*.19).rgb;float wide=texture2D(mSnow,p*.0113+.4).b;
      // the shore wanders, and wind leaves streaks of snow on the ice
      float r=length(p-mid.xz)/R+(wide-.5)*.34+(s1.b-.5)*.10;float shore=1.-smoothstep(.74,.84,r);shore*=fade;if(shore<.01)discard;
      float dust=smoothstep(.60,.80,s1.b*.62+wide*.5+smoothstep(.6,.85,r)*.35-clear*.2);
      float ci=texture2D(mIce,p*.105).r,cd=texture2D(mIce,p*.105+V.xz/max(V.y,.25)*-.022+.37).r;     // cracks on top, and deeper ones that slide under them
      vec4 u=vUv;u.xy+=((s2.xy-.5)*.030+(s1.xy-.5)*.018)*u.w;vec2 q=u.xy/u.w;float bl=.0014+.0010*s2.b;
      vec3 m=texture2D(tDiffuse,q).rgb*.36+(texture2D(tDiffuse,q+vec2(bl,bl*2.)).rgb+texture2D(tDiffuse,q-vec2(bl,bl*2.)).rgb+texture2D(tDiffuse,q+vec2(-bl,bl*3.)).rgb+texture2D(tDiffuse,q-vec2(-bl,bl*3.)).rgb)*.16;
      float F=mix(.30,.92,pow(1.-clamp(V.y,0.,1.),2.6));
      vec3 deep=mix(vec3(.050,.165,.315),vec3(.20,.42,.62),clamp(cd*.7+ci*.25,0.,1.));
      vec3 c=mix(deep,m,F);float line=smoothstep(.45,.95,ci)*(1.-smoothstep(18.,70.,dist));c=mix(c,vec3(.80,.89,.97),line*.5);
      c=mix(c,vec3(.72,.82,.95)*(.92+.16*s2.b),dust*.88);
      gl_FragColor=vec4(mix(c,fogC,smoothstep(fogR.x,fogR.y,vD)),shore);
      #include <colorspace_fragment>
    }` };

export function makeLake({ ice, snow, sky, w, h }) {
  const g = new Reflector(new CircleGeometry(1, 64), { shader, textureWidth: w, textureHeight: h, clipBias: .002, multisample: 4 }), u = g.material.uniforms;
  g.rotation.x = -Math.PI / 2; g.material.transparent = true; g.renderOrder = -5; u.mIce.value = ice; u.mSnow.value = snow; u.fogC.value = sky; u.fogR.value = { x: 14, y: 200 };
  return { mesh: g, u, at(l) { g.visible = !!l; if (!l) return; g.position.set(l.x, l.y, l.z); g.scale.set(l.r * 1.3, l.r * 1.3, 1); u.mid.value.set(l.x, l.y, l.z); u.R.value = l.r; u.clear.value = l.clear || 0; g.updateMatrixWorld(); } };
}
