// Materials and shaders for Porto Vela: wet asphalt, sea, facades, haze and sky.
import * as THREE from "three";
import { caustics } from "../ionwake/surfaces.js";
import { dataTexture, fbm, SKY_TURN } from "./assets.js";

export const SUN = new THREE.Vector3(-1, .16, -.25).normalize();
export const TUNNEL = [4128, 4612];

const NOISE = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
// Haze picks up the sunset on one side and blue dusk on the other.
const HAZE = /* glsl */`
uniform vec3 uSunDir;uniform float uDark;
vec3 hazeColor(vec3 d){float s=max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uSunDir.x,0.,uSunDir.z))),0.);
 return mix(vec3(.135,.140,.250),vec3(.86,.36,.17),pow(s,4.)*.80)+vec3(.08,.03,.05)*s;}
vec3 haze(vec3 c,vec3 wp){vec3 d=wp-cameraPosition;float l=length(d);float f=1.-exp(-l*.00025*exp(-max(0.,.5*(wp.y+cameraPosition.y))*.006));
 // Salt mist hangs below the viaduct, leaving the upper skyline clear.
 float bank=exp(-max(0.,wp.y-2.)*.095);
 f=1.-(1.-f)*exp(-.00068*l*bank);
 return mix(c,hazeColor(d/l),clamp(f,0.,.92)*(1.-uDark*.7));}
`;
// Ceiling light bars, evaluated in track space so walls, road and paint agree.
const BARS = /* glsl */`
float barGlow(float x,float h,float d){float q=mod(d,9.)-4.5;float a=max(abs(q)-2.6,0.);
 float l=x-3.1,r=x+3.1,k=h*h+a*a;return h*(1./(l*l+k)+1./(r*r+k))*2.4;}
`;

export function createLook({ assets, stand, high }) {
  const tex = assets?.tex ?? stand.tex, sky = assets?.sky ?? stand.sky;
  const shared = { uTime: { value: 0 }, uSunDir: { value: SUN.clone() }, uDark: { value: 0 } };
  const mirror = { uMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 } };

  for (const n of ["diff", "nor", "rough"]) { const t = tex["masonry_" + n]; if (t) { t.repeat.set(1.5, 1.5); t.rotation = Math.PI / 2; } }
  // Adds world position and haze to any built-in material, then runs local edits.
  function dress(material, edit, extra = {}, key = "") {
    material.fog = false;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, shared, extra);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", `#include <project_vertex>
          vec4 wp4=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wp4=instanceMatrix*wp4;
          #endif
          vWP=(modelMatrix*wp4).xyz;`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;uniform float uTime;" + NOISE + HAZE)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);");
      edit?.(shader);
    };
    material.customProgramCacheKey = () => "apexgt-" + key;
    return material;
  }
  const swap = (shader, stage, at, code) => { shader[stage] = shader[stage].replace(at, code); };
  const maps = name => ({ map: tex[name + "_diff"], normalMap: tex[name + "_nor"] ?? null, roughnessMap: tex[name + "_rough"] ?? null });
  const lit = (name, options = {}) => dress(new THREE.MeshStandardMaterial({ ...(name ? maps(name) : {}), ...options }), null, {}, "lit");
  const glow = (color, power, options = {}) => dress(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), ...options }), null, {}, "glow");

  // --- Wet racetrack -------------------------------------------------------
  const road = dress(new THREE.MeshStandardMaterial({ ...maps("road"), roughness: 1, metalness: 0, envMapIntensity: high ? .55 : 1.25, normalScale: new THREE.Vector2(.9, .9) }), shader => {
    swap(shader, "vertexShader", "#include <common>", `#include <common>
      attribute vec4 aZone;attribute vec3 aTrack;varying vec4 vZone;varying vec3 vTrack;varying vec4 vMirror;uniform mat4 uMirrorMatrix;`);
    swap(shader, "vertexShader", "vWP=(modelMatrix*wp4).xyz;", "vWP=(modelMatrix*wp4).xyz;vZone=aZone;vTrack=aTrack;vMirror=uMirrorMatrix*vec4(vWP,1.);");
    swap(shader, "fragmentShader", "#include <common>", `#include <common>
      varying vec4 vZone;varying vec3 vTrack;varying vec4 vMirror;uniform sampler2D uMacro,uMirror;uniform float uMirrorOn;float gWet,gPaint;` + BARS);
    swap(shader, "fragmentShader", "#include <map_fragment>", `
      float X=vTrack.x,D=vTrack.y,ax=abs(X);
      vec3 near=texture2D(map,vMapUv).rgb,far=texture2D(map,vMapUv.yx*.173+.37).rgb,macro=texture2D(uMacro,vec2(X,D)*.031).rgb;
      vec3 base=mix(near,far,.38)*(.55+.9*macro.g);
      float line=(X-vTrack.z)/2.5,rubber=exp(-line*line)*(1.-smoothstep(7.,7.6,ax));
      float n=vnoise(vec2(X*.33,D*.085))*.62+vnoise(vec2(X*.9+7.,D*.23))*.38;
      float pool=smoothstep(.50,.72,n+.16*smoothstep(4.8,7.4,ax)-.16*rubber);
      // Standing water drains from the racing line and under the tunnel roof.
      float dry=clamp(rubber*.69+vZone.z*.52,0.,1.);
      gWet=mix(.59-.42*dry,1.,pool*(1.-dry*.72));
      base*=mix(1.,.56,rubber*.8);
      base=mix(base,base*base*1.15,.45)*mix(.98,.60,pool);
      float aa=fwidth(X)+.004;
      #define BAND(v,a,b) (smoothstep(a-aa,a+aa,v)*(1.-smoothstep(b-aa,b+aa,v)))
      float wear=.70+.42*near.g+.2*(n-.5);
      gPaint=BAND(ax,7.02,7.24);
      // Grid boxes and the chequered line on the main straight.
      float box=mod(D-14.,8.);float row=mod(floor((D-14.)/8.),2.)*2.-1.;
      if(D>14.&&D<142.){float gx=X*row-3.4;float fd=fwidth(D)+.004;
        gPaint=max(gPaint,BAND(abs(gx),0.,1.35)*smoothstep(-fd,fd,box-.0)*(1.-smoothstep(.22-fd,.22+fd,box)));
        gPaint=max(gPaint,BAND(abs(gx),1.22,1.35)*(1.-smoothstep(1.5,1.56,box)));}
      vec3 paint=vec3(.74,.75,.74)*wear;
      if(D<1.8||D>5399.){float ck=mod(floor(X/.6)+floor(D/.6),2.);gPaint=max(gPaint,step(ax,7.2));paint=mix(vec3(.03),paint,ck);}
      base=mix(base,paint,gPaint*.86);
      // Serrated kerb.
      float kerb=vZone.w*smoothstep(7.38,7.42,ax)*(1.-smoothstep(8.86,8.92,ax));
      float saw=fract(D/2.4),fs=fwidth(D/2.4);float red=smoothstep(.5-fs,.5+fs,saw)*(1.-smoothstep(1.-fs,1.,saw));
      vec3 kc=mix(vec3(.72,.72,.70),vec3(.56,.018,.022),red)*(.62+.55*near.g)*(1.-.25*step(.9,fract(D*2.5)));
      base=mix(base,kc,kerb);gPaint=max(gPaint,kerb);
      // Run-off beyond the kerb carries a painted band.
      float off=smoothstep(8.9,8.95,ax)*vZone.x;
      base=mix(base,mix(vec3(.018,.10,.19),vec3(.42,.44,.46),step(.5,fract((D+ax*2.)/14.)))*(.4+.8*near.g)*.75,off*.7);
      diffuseColor.rgb=base;`);
    swap(shader, "fragmentShader", "#include <roughnessmap_fragment>", `
      float roughnessFactor=mix(texture2D(roughnessMap,vRoughnessMapUv).g*.62+.10,.045,smoothstep(.66,.98,gWet));
      roughnessFactor+=.24*(1.-smoothstep(.16,.61,gWet));
      roughnessFactor=mix(roughnessFactor,.20,gPaint*.6);`);
    swap(shader, "fragmentShader", "#include <normal_fragment_maps>", `
      vec3 flatN=normal;
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,flatN,mix(.30,.94,smoothstep(.70,1.,gWet))));`);
    // Overhead light: warm street lamps outside, cool bars in the tunnel.
    swap(shader, "fragmentShader", "#include <lights_fragment_end>", `#include <lights_fragment_end>
      reflectedLight.directDiffuse*=1.-vZone.z;reflectedLight.directSpecular*=1.-vZone.z;reflectedLight.indirectDiffuse*=1.-.9*vZone.z;reflectedLight.indirectSpecular*=1.-.85*vZone.z;
      float q=mod(D,36.)-18.;vec2 l1=vec2(X+8.2,q),l2=vec2(X-8.2,q);
      float pool1=pow(60./(60.+dot(l1,l1)),1.7)*vZone.y,pool2=pow(60./(60.+dot(l2,l2)),1.7)*step(1.5,vZone.y);
      reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.62,.33)*1.15*(pool1+pool2);
      reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.80,.92,1.)*barGlow(X,6.2,D)*4.6*vZone.z;`);
    swap(shader, "fragmentShader", "#include <opaque_fragment>", `
      #ifdef WET_MIRROR
      if(uMirrorOn>.5){
        vec3 V=normalize(cameraPosition-vWP);vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);
        float cosV=clamp(dot(wn,V),0.,1.);float F=.045+.955*pow(1.-cosV,4.3);
        vec2 uv=vMirror.xy/vMirror.w;float dist=length(cameraPosition-vWP);
        vec2 bend=wn.xz*vec2(.055,.075);uv+=bend*clamp(12./dist,.12,1.);
        float lod=mix(4.2,.6,smoothstep(.66,1.,gWet)),stretch=mix(.075,.018,smoothstep(.66,1.,gWet));
        vec3 r=textureLod(uMirror,uv,lod).rgb*.34;
        r+=textureLod(uMirror,uv+vec2(0.,stretch*.35),lod+.3).rgb*.26;r+=textureLod(uMirror,uv-vec2(0.,stretch*.35),lod+.3).rgb*.16;
        r+=textureLod(uMirror,uv+vec2(0.,stretch),lod+.8).rgb*.15;r+=textureLod(uMirror,uv+vec2(0.,stretch*1.9),lod+1.3).rgb*.09;
        F=max(F,.13*vZone.z);
        float k=F*mix(.19,1.,smoothstep(.23,.93,gWet))*(1.-.35*gPaint);
        outgoingLight=outgoingLight*(1.-k)+r*k;
      }
      #endif
      #include <opaque_fragment>`);
  }, { uMacro: { value: tex.macro_diff }, ...mirror }, "road" + high);
  if (high) road.defines = { ...road.defines, WET_MIRROR: 1 };

  // --- Tunnel shell --------------------------------------------------------
  const tunnel = dress(new THREE.MeshStandardMaterial({ ...maps("tunnel"), envMapIntensity: .10, side: THREE.DoubleSide }), shader => {
    swap(shader, "vertexShader", "#include <common>", "#include <common>\nattribute vec3 aTrack;varying vec3 vTrack;");
    swap(shader, "vertexShader", "vWP=(modelMatrix*wp4).xyz;", "vWP=(modelMatrix*wp4).xyz;vTrack=aTrack;");
    swap(shader, "fragmentShader", "#include <common>", "#include <common>\nvarying vec3 vTrack;" + BARS);
    swap(shader, "fragmentShader", "#include <map_fragment>", `#include <map_fragment>
      float H=vTrack.z,streak=vnoise(vec2(vTrack.y*.9,H*.12));
      diffuseColor.rgb*=.62+.5*streak;diffuseColor.rgb*=mix(.45,1.,smoothstep(0.,1.6,H));
      float band=smoothstep(1.05,1.07,H)*(1.-smoothstep(1.72,1.74,H));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.21,.34),band*.8);
      band=smoothstep(1.78,1.80,H)*(1.-smoothstep(1.88,1.90,H));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7),band*.85);`);
    swap(shader, "fragmentShader", "#include <lights_fragment_end>", `#include <lights_fragment_end>
      reflectedLight.directDiffuse*=.2;reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.80,.92,1.)*(.10+barGlow(vTrack.x,max(.8,6.5-H),vTrack.y)*1.9);`);
  }, {}, "tunnel");

  // --- Terrain -------------------------------------------------------------
  const land = dress(new THREE.MeshStandardMaterial({ roughness: .9, envMapIntensity: 1.7 }), shader => {
    swap(shader, "vertexShader", "#include <common>", "#include <common>\nvarying vec3 vWN;");
    swap(shader, "vertexShader", "vWP=(modelMatrix*wp4).xyz;", "vWP=(modelMatrix*wp4).xyz;vWN=normal;");
    swap(shader, "fragmentShader", "#include <common>", "#include <common>\nvarying vec3 vWN;uniform sampler2D uCliff,uCliffN,uScrub;");
    swap(shader, "fragmentShader", "#include <map_fragment>", `
      vec3 N0=normalize(vWN),w=pow(abs(N0),vec3(4.));w/=w.x+w.y+w.z;
      vec3 p=vWP*.055;vec3 rock=texture2D(uCliff,p.zy).rgb*w.x+texture2D(uCliff,p.xy).rgb*w.z+texture2D(uCliff,p.xz).rgb*w.y;
      vec3 p2=vWP*.0113;vec3 big=texture2D(uCliff,p2.zy).rgb*w.x+texture2D(uCliff,p2.xy).rgb*w.z+texture2D(uCliff,p2.xz).rgb*w.y;
      rock*=.45+big*1.5;
      vec3 bush=texture2D(uScrub,vWP.xz*.062).rgb*(.5+texture2D(uScrub,vWP.xz*.0093).rgb*1.9);
      float g=smoothstep(.60,.82,N0.y+.30*(vnoise(vWP.xz*.045)-.5)+.12*(big.g-.4));
      diffuseColor.rgb=mix(rock,bush,g);
      diffuseColor.rgb*=mix(.34,1.,smoothstep(-.5,2.6,vWP.y+vnoise(vWP.xz*.3)));`);
    swap(shader, "fragmentShader", "#include <normal_fragment_maps>", `
      {vec3 tx=texture2D(uCliffN,p.zy).xyz*2.-1.,ty=texture2D(uCliffN,p.xz).xyz*2.-1.,tz=texture2D(uCliffN,p.xy).xyz*2.-1.;
      vec3 wn=normalize(vec3(0.,tx.y,tx.x)*w.x+vec3(ty.x,0.,ty.y)*w.y+vec3(tz.x,tz.y,0.)*w.z+N0*mix(.9,1.6,g));
      normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}`);
  }, { uCliff: { value: tex.cliff_diff }, uCliffN: { value: tex.cliff_nor }, uScrub: { value: tex.scrub_diff } }, "land");

  // --- City ----------------------------------------------------------------
  // Style 0 is a shuttered plaster palazzo. Style 1 is a balconied glass tower.
  const city = dress(new THREE.MeshStandardMaterial({ roughness: .8, envMapIntensity: .9 }), shader => {
    swap(shader, "vertexShader", "#include <common>", "#include <common>\nattribute vec3 aSize;attribute vec4 aLook;varying vec3 vP,vN0;flat varying vec3 vS;flat varying vec4 vLook;");
    swap(shader, "vertexShader", "vWP=(modelMatrix*wp4).xyz;", "vWP=(modelMatrix*wp4).xyz;vS=aSize;vP=(position+vec3(.5,0.,.5))*aSize;vN0=normal;vLook=aLook;");
    swap(shader, "fragmentShader", "#include <common>", "#include <common>\nvarying vec3 vP,vN0;flat varying vec3 vS;flat varying vec4 vLook;uniform sampler2D uPlaster;vec3 gGlow;float gGlass;");
    swap(shader, "fragmentShader", "#include <map_fragment>", `
      gGlow=vec3(0.);gGlass=0.;
      vec3 hue=mix(mix(vec3(.80,.60,.42),vec3(.84,.74,.58),vLook.y),vec3(.72,.44,.33),step(.78,vLook.y));
      float side=step(.5,abs(vN0.x));vec2 f=vec2(mix(vP.x,vP.z,side),vP.y);float wide=mix(vS.x,vS.z,side);
      vec3 stain=texture2D(uPlaster,f*.09+vLook.y).rgb;
      if(vN0.y>.5){diffuseColor.rgb=mix(vec3(.30,.15,.10),vec3(.17),vLook.x)*(.5+.8*texture2D(uPlaster,vP.xz*.11).g);}
      else{
        float modern=vLook.x;float cw=mix(3.1,2.5,modern),ch=mix(3.5,3.25,modern);
        float cols=max(1.,floor(wide/cw));vec2 g=vec2(f.x/wide*cols,f.y/ch);vec2 id=floor(g),c=fract(g);
        float px=max(fwidth(g.x),fwidth(g.y));float r=h21(id+vLook.z*vec2(37.,91.)+side*13.);
        float top=step(vS.y-1.1,f.y);
        vec2 half2=mix(vec2(.19,.30),vec2(.46,.36),modern);vec2 q=abs(c-vec2(.5,.52))-half2;
        float win=1.-smoothstep(-px,px,max(q.x,q.y));win*=1.-top;
        float fr=(1.-smoothstep(-px,px,abs(max(q.x,q.y))-.022))*(1.-top);
        float sh=(1.-modern)*(1.-smoothstep(-px,px,max(abs(abs(c.x-.5)-.285)-.088,q.y)))*(1.-top);
        float slab=1.-smoothstep(.0,px+.012,abs(c.y-.06)-.055);
        diffuseColor.rgb=mix(hue,vec3(.62,.63,.65),modern)*(.42+.75*stain.g)*.85;
        diffuseColor.rgb*=mix(1.,.80+.2*smoothstep(0.,3.,f.y),1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.19,.17)*(.7+.6*fract(c.y*14.)),sh);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.72,.66),max(fr*(1.-modern),slab*mix(.55,.9,modern)));
        // Soft shade under every slab gives the flat face some depth.
        diffuseColor.rgb*=1.-.45*smoothstep(.80,1.,c.y)*mix(.5,1.,modern);
        // Towers light up in runs of rooms, never as an even chequer.
        float run=vnoise(id*vec2(.34,.9)+vLook.z*57.);float chance=mix(vLook.w,vLook.w*smoothstep(.30,.72,run)*1.25,modern);
        float lit=step(1.-chance,r);float warm=h21(id*1.7+vLook.z*11.);
        vec3 lamp=mix(vec3(1.,.55,.22),vec3(1.,.80,.55),warm);lamp=mix(lamp,vec3(.62,.80,1.),step(.93,warm));
        float room=.55+.6*vnoise(vec2(g.x*7.,g.y*5.)+r*40.);float curtain=mix(1.,.45,step(.5,fract(r*7.))*step(.0,c.x-.5));
        gGlow=lamp*win*lit*(.35+1.35*r*r)*room*curtain*mix(1.25,.95,modern);
        gGlow=mix(gGlow,vec3(1.,.66,.38)*.16*chance*(1.-top),smoothstep(.45,1.3,px));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.024,.034),win);gGlass=win*(1.-lit*.6);
        // Shops and arcades glow at street level.
        float shop=(1.-smoothstep(3.6,3.7,f.y))*smoothstep(.4,.5,f.y);float bay=1.-smoothstep(.40,.42,abs(fract(f.x/wide*max(1.,floor(wide/5.)))-.5));
        gGlow+=vec3(1.,.66,.36)*shop*bay*(.35+.9*h21(vec2(floor(f.x/5.),vLook.z*9.)))*(1.-win)*.9;
      }`);
    swap(shader, "fragmentShader", "#include <roughnessmap_fragment>", "float roughnessFactor=mix(.82,.07,gGlass);");
    swap(shader, "fragmentShader", "#include <emissivemap_fragment>", "totalEmissiveRadiance=gGlow;");
  }, { uPlaster: { value: tex.plaster_diff } }, "city");

  // --- Sky -----------------------------------------------------------------
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...shared, uSky: { value: sky } },
    vertexShader: "varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}",
    fragmentShader: `varying vec3 vD;uniform sampler2D uSky;uniform float uTime;${NOISE}${HAZE}
      void main(){vec3 d=normalize(vD);float el=degrees(asin(clamp(d.y,-1.,1.)));
        float u=atan(d.z,d.x)*.15915494+.5+${SKY_TURN};float v=pow(max(el,.0)/90.,1./1.35);
        vec2 uv=vec2(u,v);vec2 dx=dFdx(uv),dy=dFdy(uv);
        vec3 e=pow(texture2D(uSky,uv).rgb,vec3(2.2));vec3 c=e/max(1.-e,vec3(.15))/1.6;
        c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,1.14)*vec3(.98,.88,.94);
        c*=mix(.52,.84,smoothstep(38.,2.,el));
        vec3 g=floor(d*230.);float st=step(.9988,h21(g.xy+g.z*1.7));c+=vec3(.8,.85,1.)*st*smoothstep(22.,60.,el)*.55;
        c=mix(c,hazeColor(d),exp(-max(el,0.)*.62)*.72);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // --- Sea -----------------------------------------------------------------
  const waveSet = [];
  for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 1 + i * .62; waveSet.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), 1 / (1 + r * .8), i * 1.7]); }
  const waves = dataTexture(high ? 256 : 128, high ? 256 : 128, (x, y) => {
    const n = high ? 256 : 128;
    let a = 0, b = 0;
    for (const [i, j, s, p] of waveSet) { const c = Math.cos((x * i + y * j) / n * 2 * Math.PI + p) * s; a += c * i; b += c * j; }
    return [a * .035 + .5, b * .035 + .5, 1];
  });
  const sea = new THREE.ShaderMaterial({
    uniforms: { ...shared, uWaves: { value: waves }, uCube: { value: null }, uCubeOn: { value: 0 }, uSky: { value: sky } },
    vertexShader: "varying vec3 vWP;void main(){vec4 w=modelMatrix*vec4(position,1.);vWP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: `varying vec3 vWP;uniform sampler2D uWaves,uSky;uniform samplerCube uCube;uniform float uTime,uCubeOn;${NOISE}${HAZE}${caustics}
      vec3 skyAt(vec3 d){float el=degrees(asin(clamp(d.y,.004,1.)));vec3 e=pow(texture2D(uSky,vec2(atan(d.z,d.x)*.15915494+.5+${SKY_TURN},pow(el/90.,.7407))).rgb,vec3(2.2));
        return mix(e/max(1.-e,vec3(.06))/1.6*vec3(.98,.88,.94),hazeColor(d),exp(-el*.62)*.72);}
      void main(){vec3 d=vWP-cameraPosition;float l=length(d);vec3 V=-d/l;float t=uTime;
        vec2 a=texture2D(uWaves,vWP.xz*.011+vec2(t*.008,t*.005)).xy-.5,b=texture2D(uWaves,vWP.zx*.037+vec2(-t*.014,t*.011)).xy-.5,c=texture2D(uWaves,vWP.xz*.13+vec2(t*.03,-t*.024)).xy-.5;
        vec2 s=a*.42+b*.30*exp(-l*.0012)+c*.20*exp(-l*.008);s*=mix(1.,.5,smoothstep(100.,1500.,l));
        vec3 n=normalize(vec3(s.x,1.,s.y));float ndv=max(dot(n,V),.02);float F=.02+.98*pow(1.-ndv,5.);
        vec3 r=reflect(-V,n);r.y=abs(r.y)+.004;r=normalize(r);
        vec3 refl=uCubeOn>.5?textureCube(uCube,r).rgb:skyAt(r);
        float gl=pow(max(dot(r,normalize(uSunDir+vec3(0.,.02,0.))),0.),260.);
        vec3 deep=vec3(.006,.024,.036)+vec3(.012,.035,.040)*max(dot(n,normalize(vec3(-.5,.5,.2))),0.);
        float shoal=smoothstep(.53,.76,vnoise(vWP.xz*.026));
        deep+=vec3(.013,.11,.095)*shoal*causticLight(vWP.xz*.42+s*.5,t*.61);
        refl*=.62;refl=mix(refl,refl*refl/(refl+.35),.5);
        vec3 o=mix(deep,refl,F*.86)+vec3(1.,.50,.22)*gl*3.2;
        gl_FragColor=vec4(haze(o,vWP),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // --- Foliage, fence, crowd ----------------------------------------------
  const foliage = assets ? dress(new THREE.MeshStandardMaterial({ map: assets.trees, alphaTest: .42, side: THREE.DoubleSide, roughness: .95, envMapIntensity: 1.7, color: new THREE.Color(1.05, 1.5, .62) }), shader => {
    swap(shader, "vertexShader", "#include <common>", "#include <common>\nattribute vec2 aCell;");
    swap(shader, "vertexShader", "#include <uv_vertex>", "#include <uv_vertex>\nvMapUv=uv*.5+aCell;");
    // Round normals light a flat card like a canopy.
    swap(shader, "vertexShader", "#include <beginnormal_vertex>", "vec3 objectNormal=normalize(vec3(position.x*.45,.55+position.y*.5,position.z*.45));");
    swap(shader, "fragmentShader", "#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;");
    swap(shader, "fragmentShader", "#include <opaque_fragment>", `
      float backlit=pow(saturate(dot(normalize(vWP-cameraPosition),uSunDir)),4.);
      outgoingLight+=diffuseColor.rgb*vec3(.88,.52,.18)*backlit;
      #include <opaque_fragment>`);
  }, {}, "tree") : null;
  const fenceMap = dataTexture(64, 64, (x, y) => {
    const u = (x + y) % 16, v = (x - y + 64) % 16, k = Math.min(u, 16 - u, v, 16 - v) < 1.1 ? 1 : 0;
    return [.62, .66, .70, k * .85];
  }, { srgb: true });
  const fence = dress(new THREE.MeshStandardMaterial({ map: fenceMap, transparent: true, depthWrite: false, side: THREE.DoubleSide, metalness: .6, roughness: .5, opacity: .55 }), null, {}, "lit");
  const crowd = dress(new THREE.MeshStandardMaterial({ roughness: .9, envMapIntensity: .7 }), shader => {
    swap(shader, "fragmentShader", "#include <map_fragment>", `
      vec2 g=vec2(dot(vWP.xz,normalize(vec2(1.,.02)))*1.65,vWP.y*1.72);
      #ifdef USE_UV
      g=vUv*vec2(1.8,2.35);
      #endif
      vec2 id=floor(g),c=fract(g)-.5;float r=h21(id),k=h21(id+31.7);
      c.y+=.08*sin(uTime*(2.+3.*k)+r*30.)*step(.55,k);
      float body=1.-smoothstep(.30,.36,length(c*vec2(1.15,.85)+vec2(0.,.22)));float head=1.-smoothstep(.13,.17,length(c-vec2((r-.5)*.1,.22)));
      vec3 wear=.5+.5*cos(6.2831*(k*3.+vec3(0.,.33,.67)));wear=mix(vec3(dot(wear,vec3(.33))),wear,.6)*(.10+.42*r);
      vec3 seat=vec3(.02,.05,.09);
      diffuseColor.rgb=mix(seat,wear,body*step(.14,k));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.55,.36,.27),vec3(.22,.13,.09),step(.6,r)),head*step(.14,k));`);
    swap(shader, "fragmentShader", "#include <emissivemap_fragment>", `
      totalEmissiveRadiance=diffuseColor.rgb*.42;float spark=step(.9975,h21(id+floor(uTime*7.)))*head;totalEmissiveRadiance+=vec3(5.)*spark;`);
  }, {}, "crowd");
  crowd.defines = { ...crowd.defines, USE_UV: 1 };

  return { shared, mirror, tex, dress, swap, maps, lit, glow, road, tunnel, land, city, sky: skyMaterial, sea, waves, foliage, fence, crowd };
}

// Metallic flake, woven carbon and rain beads for cars seen up close.
export function detailCar(look, materials, { rain = 1 } = {}) {
  const paintBars = { uInTunnel: { value: 0 }, uCarD: { value: new THREE.Vector2() }, uAlong: { value: new THREE.Vector3(-1, 0, 0) } };
  const edit = kind => shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOP,vON;")
      .replace("vWP=(modelMatrix*wp4).xyz;", "vWP=(modelMatrix*wp4).xyz;vOP=position;vON=normal;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vOP,vON;uniform float uInTunnel;uniform vec2 uCarD;uniform vec3 uAlong;
      float hb(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float beads(vec2 p,out vec2 g){vec2 i=floor(p),f=fract(p)-.5;float r=hb(i);vec2 o=(vec2(hb(i+3.1),hb(i+8.7))-.5)*.5;vec2 q=f-o;float s=.10+.24*r*r;float d=length(q);g=q/s;return step(.42,r)*(1.-smoothstep(s*.8,s,d));}`);
    if (kind === "paint") shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      {float fl=h21(floor(vOP.xy*520.)+floor(vOP.z*520.)*.37);float k=1.-smoothstep(1.5,5.,length(vWP-cameraPosition));diffuseColor.rgb*=1.+k*(fl-.5)*.26;}`);
    if (kind === "carbon") shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      {vec3 a=abs(vON);vec2 p=(a.y>a.x&&a.y>a.z?vOP.xz:a.x>a.z?vOP.zy:vOP.xy)*95.;vec2 c=floor(p);float t=mod(c.x+c.y,4.);vec2 f=fract(p);
      float w=t<2.?abs(f.x-.5):abs(f.y-.5);float k=1.-smoothstep(4.,12.,length(vWP-cameraPosition));diffuseColor.rgb*=mix(1.,(t<2.?1.55:.62)*(1.25-w),k);}`);
    if (rain) shader.fragmentShader = shader.fragmentShader.replace("#include <clearcoat_normal_fragment_maps>", `#include <clearcoat_normal_fragment_maps>
      {vec3 a=abs(vON);vec2 p=a.y>.55?vOP.xz:a.x>a.z?vOP.zy:vOP.xy;vec2 g;float dist=length(vWP-cameraPosition);float k=.8*(1.-smoothstep(2.2,6.,dist));
      vec2 g2;float b=beads(p*78.,g),b2=beads(p*41.+9.,g2);vec2 s=g*b*.55+g2*b2*.7;
      clearcoatNormal=normalize(clearcoatNormal+k*(vec3(s.x,s.y,0.)));}`);
    // Ceiling bars slide across the clearcoat in the tunnel.
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      // The cool harbour sky traces the glazing and painted shoulders.
      // Use the final view-space normal so instanced rivals get the same rim.
      float edge=pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.);
      vec3 rim=mix(vec3(.26,.4,.69),vec3(.78,.91,1.),uInTunnel);
      outgoingLight+=rim*edge*${kind === "carbon" ? ".12" : ".67"};
      if(uInTunnel>.01){vec3 V=normalize(vWP-cameraPosition),N=normalize((vec4(normal,0.)*viewMatrix).xyz),R=reflect(V,N);
        if(R.y>.05){float t=(6.3-vOP.y)/R.y;float dd=uCarD.x-vOP.z+dot(R,normalize(vec3(uAlong.x,0.,uAlong.z)))*t;float xx=uCarD.y+vOP.x+dot(R,vec3(-uAlong.z,0.,uAlong.x))*t;
          float q=abs(mod(dd,9.)-4.5);float bar=(1.-smoothstep(2.3,2.9,q))*(1.-smoothstep(.22,.55,abs(abs(xx)-3.1)));
          float F=.05+.95*pow(1.-max(dot(-V,N),0.),5.);outgoingLight+=vec3(.8,.92,1.)*bar*6.*F*uInTunnel*exp(-t*.03);}}
      #include <opaque_fragment>`);
  };

  for (const kind of ["paint", "dark", "white", "carbon", "lens", "glass"]) look.dress(materials[kind], edit(kind === "dark" || kind === "white" ? "paint" : kind), paintBars, "car-" + kind + rain);
  for (const kind of ["accent", "black", "drl", "tail", "metal", "tyre", "rim", "disc"]) look.dress(materials[kind], null, {}, "lit");
  return paintBars;
}
