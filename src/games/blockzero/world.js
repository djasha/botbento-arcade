// Map renderer. Sky light, lamps and bounced sun are baked into one lightmap;
// the sun itself is a realtime light so weapons, operators and walls share one
// crisp shadow. Without art the same map is drawn from its colliders.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAT } from "./collision.js";

const lum = "dot(%,vec3(.2126,.7152,.0722))";
const TILED = new Set(["print", "props", "foliage", "far", "paint", "glow", "glass"]);
const WEAR = new Set(["sand", "asphalt", "grass", "paving", "concrete", "stucco", "siding", "roof"]);

/** Shared uniforms so mode changes and flashes reach every map material. */
export function lightRig() { return { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashColor: { value: new THREE.Color(1, .72, .38) } }; }
const flashPars = "uniform vec4 uFlash;uniform vec3 uFlashColor;";
// One cheap point light for muzzle flashes and blasts, shared by all surfaces.
const flashLight = /* glsl */`
  if(uFlash.w>0.){vec3 fl=(viewMatrix*vec4(uFlash.xyz,1.)).xyz+vViewPosition;float fd=length(fl);
    reflectedLight.directDiffuse+=diffuseColor.rgb*uFlashColor*uFlash.w*max(dot(normal,fl/max(fd,.01))*.75+.25,0.)/(1.+fd*fd*.55);}`;

export function patchMaterial(m, rig, { key = "", baked = false, paint = false, glow = false, tint = false, team = false, wear = false, far = false, detail = false, atmosphere = false } = {}) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, rig, m.userData.uniforms ?? {});
    let f = shader.fragmentShader, v = shader.vertexShader;
    f = f.replace("#include <common>", "#include <common>\n" + flashPars + "uniform float uAmbient;" + (m.userData.pars ?? ""));
    if (atmosphere || wear) {
      f = f.replace("#include <common>", "#include <common>\nuniform vec3 uSunDir;\n#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0\nuniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];\n#endif\n")
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec3 ray = -vViewPosition * mat3(viewMatrix);
          vec3 place = cameraPosition + ray;
          float alignment = max(0.,dot(normalize(ray),uSunDir));`)
        .replace("#include <fog_fragment>", far ? "" : `#ifdef USE_FOG
          float forwardGlow = pow(alignment, 10.);
          // Jittered samples along the view ray reuse the orthographic sun map.
          #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
            if(alignment>.53 && vFogDepth<48.){
              vec3 start=(directionalShadowMatrix[0]*vec4(cameraPosition,1.)).xyz;
              vec3 stepRay=(vDirectionalShadowCoord[0].xyz-start)*.25;
              vec3 pos=start+stepRay*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
              float lit=0.;
              for(int i=0;i<4;i++){lit+=texture(directionalShadowMap[0],pos);pos+=stepRay;}
              gl_FragColor.rgb+=vec3(1.,.52,.18)*lit*min(.039,vFogDepth*.002)*(.13+forwardGlow);
            }
          #endif
          float veil = (1.-exp(-max(0.,vFogDepth-5.)*fogDensity*.56)) * (1.-.64*smoothstep(0.,9.,place.y));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.62,.43,.31)+vec3(1.3,.66,.21)*forwardGlow,veil);
        #endif`);
    }
    if (wear) {
      const road = key === "asphalt";
      f = f.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec2 q=abs(normalize(cross(dFdx(place),dFdy(place))).y)>.6?place.xz:vec2(place.x+place.z,place.y);
        float grain=texture2D(map,q*.063).g;
        float broad=texture2D(map,q*.017+.37).g;
        float avg=max(.025,texture2D(map,vec2(.5),7.).g);
        float mottling=clamp((grain+broad)*.5/avg,0.,2.);
        diffuseColor.rgb*=.72+.28*mottling;
        ${road ? `
          float height=texture2D(map,vMapUv).g/avg;
          float drift=smoothstep(6.6,9.9,abs(q.x)+mottling*.78-height*.33);
          float hollow=sin(q.x*1.18+q.y*.32)*cos(q.y*.93)+.34*sin(q.y*2.4-q.x);
          float damp=mottling*.81+.12*height-.26*hollow;
          float wet=(1.-smoothstep(.265,.513,damp))*(1.-drift);
          float rim=1.-smoothstep(.415,.61,damp);
          vec2 repair=abs(q-vec2(4.6,-5.1));
          diffuseColor.rgb*=1.-.26*(1.-smoothstep(1.08,1.15,max(repair.x,repair.y*.61)+grain));
          float oil=1.-smoothstep(.23,.56,length((q-vec2(-1.,2.5))*vec2(.66,1.1))+grain);
          diffuseColor.rgb*=1.-.53*oil-.22*rim;
          vec2 tracks=abs(vec2(q.x+.14*q.y+2.5,q.x-.17*q.y-2.6));
          float tread=1.-smoothstep(.095,.21,min(abs(tracks.x-1.12),abs(tracks.y-1.12)));
          diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wet*.42-tread*.36),vec3(.38,.23,.12)*height,drift*.65);
          roughnessFactor=mix(.87,.26,wet);
          float stripe=1.-smoothstep(.29,.31,abs(fract(q.x*.93)-.5));
          stripe*=1.-smoothstep(1.,1.04,abs(q.y+11.68));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.56,.4)*height,stripe*smoothstep(.22,.98,height)*.78);
          vec2 cover=q-vec2(-5.6,4.1);
          float rad=length(cover);
          vec2 drain=abs(vec2(abs(q.x)-8.83,mod(q.y+3.,8.)-4.));
          if(rad<.52 || max(drain.x*2.,drain.y)<.54){
            float ribs=step(.48,fract(q.y*10.));
            float raised=rad<.52?max(step(.46,rad),ribs*step(.42,fract(q.x*10.))):max(ribs,step(.22,drain.x));
            diffuseColor.rgb=vec3(.025,.023,.021)+raised*vec3(.074,.069,.061);
            roughnessFactor=.55;
          }` : ""}
        `);
      if (detail && m.normalMap) f = f.replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", `
        mapN.xy += (texture2D(normalMap,vNormalMapUv*3.71).xy-.5)*.73*(1.-smoothstep(2.,11.,vFogDepth));
        mapN.xy *= normalScale${road ? "*(1.-wet*.87)" : ""};`));
    }
    if (key === "asphalt" && detail && wear) f = f.replace("#include <opaque_fragment>", `
      // Contact falloff under the parked vehicles follows their rotated footprints.
      vec2 bus=mat2(.990,.139,-.139,.990)*(place.xz-vec2(-1.9,-4.));
      vec2 truck=mat2(.985,.174,-.174,.985)*(place.xz-vec2(3.5,5.4));
      float gap=min(length(max(abs(bus)-vec2(1.14,4.85),0.)),length(max(abs(truck)-vec2(1.16,4.),0.)));
      outgoingLight*=.52+.48*smoothstep(0.,.79,gap);
      float glance=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
      outgoingLight=max(vec3(0.),outgoingLight-reflectedLight.indirectSpecular*wet*(.82-.49*glance));
      float pool=length(vec2(fract(place.x+.5)-.5,abs(place.z-.065*place.x)-3.8));
      outgoingLight+=vec3(.067,.026,.006)*exp(-pool*1.39);
      #include <opaque_fragment>`);
    if (key === "paint" && detail) f = f.replace("#include <common>", "#include <common>\nuniform sampler2D uStone;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if(vColor.r>.86 && vColor.g>.3 && vColor.b<.06){
          vec3 wp=cameraPosition-vViewPosition*mat3(viewMatrix);
          float wear=texture2D(uStone,vec2(wp.x+wp.z,wp.y)*1.7).r;
          float dirt=1.-smoothstep(.4,1.2,wp.y);
          diffuseColor.rgb*=1.-dirt*(.19+.46*wear);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.09,.067),smoothstep(.62,.77,wear)*(.27+dirt));
        }`);
    if (key === "glass") f = f.replace("#include <opaque_fragment>", `
      float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      diffuseColor.a=.22+.54*fresnel;
      outgoingLight+=vec3(.07,.17,.22)*(.4+fresnel);
      #include <opaque_fragment>`);
    if (paint) {
      f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(mod(vColor.a,.5)*2.,.04,1.);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=step(.5,vColor.a);");
    }
    if (glow) f = f.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance=vColor.rgb*vColor.a*uGlow;if(vColor.a>.63)totalEmissiveRadiance+=vec3(2.4,1.1,.64)*pow(abs(dot(normal,normalize(vViewPosition))),4.);diffuseColor.rgb=vec3(.02);").replace("#include <common>", "#include <common>\nuniform float uGlow;");
    if (team) f = f.replace("#include <map_fragment>", team);
    if (tint) f = f.replace("#include <map_fragment>", tint);
    if (baked) f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "")
      .replace("irradiance += lightMapIrradiance;", "irradiance+=lightMapIrradiance+vec3(.294,.345,.445)*(1.-smoothstep(0.,1.2,lightMapIrradiance.g));").replace("radiance += iblRadiance;", `radiance+=iblRadiance*clamp(${lum.replace("%", "lightMapTexel.rgb")}*lightMapIntensity*.42,0.,1.);`));
    else f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("getIBLIrradiance( geometryNormal );", "getIBLIrradiance( geometryNormal )*uAmbient;").replace("radiance += iblRadiance;", "radiance+=iblRadiance*uAmbient;"));
    f = f.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + flashLight);
    if (key === "props") f = f.replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb+=vec3(.043,.038,.032)*(1.-smoothstep(.0,.16,diffuseColor.g));`);
    if (key === "print" && detail) f = f.replace("#include <common>", "#include <common>\nuniform sampler2D uStone;")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec2 surface=vec2(place.x+place.z,place.y+place.z*.3);
        float scuff=texture2D(uStone,surface*1.85).r;
        diffuseColor.rgb*=.79+scuff*.72;`);
    if (far && atmosphere) f = f.replace("#include <common>", `#include <common>
      float rockHash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
      }
      float rockNoise(vec2 p){
        vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(rockHash(i),rockHash(i+vec2(1,0)),u.x),
          mix(rockHash(i+vec2(0,1)),rockHash(i+1.),u.x),u.y);
      }`)
      .replace("#include <opaque_fragment>", `
        // Wind-cut flutes run down through the horizontally deposited strata.
        float az=atan(place.z,place.x)*96., y=place.y;
        vec2 p=mix(place.xz*.23,vec2(az,y),smoothstep(-.1,4.,y));
        float coarse=rockNoise(p*vec2(.23,.049)), flutes=rockNoise(p*vec2(1.4,.11)+coarse);
        float grit=rockNoise(p*vec2(5.,1.9)), strata=rockNoise(p*vec2(.13,.94));
        float level=y+.94*coarse+1.31*sin(az*.109)+.12*grit;
        float clay=rockNoise(vec2(az*.036,level*.165));
        vec3 rock=mix(vec3(.37,.096,.054),vec3(.72,.315,.131),clay);
        float lime=smoothstep(.72,.93,rockNoise(vec2(az*.022,level*.43)));
        rock=mix(rock,vec3(.87,.54,.28),lime*.84);
        float sunFace=dot(normal,mat3(viewMatrix)*uSunDir)+.34*(flutes-.5)+.18*(grit-.5);
        float erosion=.4+.34*coarse+.32*flutes+.23*grit+.29*strata;
        vec3 shade=vec3(.096,.057,.093)+rock*.12;
        vec3 cliff=mix(shade,rock*(.51+max(0.,sunFace)*.88),smoothstep(-.3,.36,sunFace))*erosion;
        cliff=mix(vec3(.51,.27,.136)*(.79+.32*coarse+.11*grit),cliff,smoothstep(.1,4.,y));
        float horizon=smoothstep(90.,350.,length(ray));
        outgoingLight=mix(cliff,mix(vec3(.51,.278,.199),vec3(.381,.237,.264),horizon),
          .07+.53*horizon+.16*(1.-smoothstep(0.,23.,y)));
        #include <opaque_fragment>`);
    else if (far) f = f.replace("#include <fog_fragment>", "gl_FragColor.rgb=mix(gl_FragColor.rgb*vec3(.56,.28,.23),vec3(.36,.19,.2),smoothstep(60.,375.,vFogDepth)*.65);");
    shader.fragmentShader = f; shader.vertexShader = v; m.userData.after?.(shader);
  };
  m.customProgramCacheKey = () => "bz" + key + [baked, paint, glow, Boolean(tint), Boolean(team), wear, far, detail, atmosphere].map(Number).join("");
  return m;
}

function skyDome(map, sunDir, manifest) {
  const u = { map: { value: map }, sun: { value: sunDir }, haze: { value: new THREE.Color(...manifest.haze.color) }, on: { value: map ? 1 : 0 }, top: { value: new THREE.Color(...(manifest.sky?.top ?? [.14, .30, .62])) }, disc: { value: 1 } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u,
    vertexShader: "varying vec3 d;void main(){d=normalize((modelMatrix*vec4(position,0.)).xyz);vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*10.,1.);gl_Position=p.xyww;}",
    fragmentShader: /* glsl */`uniform sampler2D map;uniform vec3 sun,haze,top;uniform float on,disc;varying vec3 d;
      void main(){vec3 n=normalize(d);float h=n.y;vec3 c;
        if(on>.5){float v=(asin(clamp(n.y,-1.,1.))/3.14159265+.5-.44)/.56;vec2 uv=vec2(atan(n.z,n.x)/6.2831853+.5,clamp(v,.004,.998));
          c=textureGrad(map,uv,vec2(.0004,0.),vec2(0.,.0008)).rgb;float m=dot(c,vec3(.333));c=c/(1.27-.34*m)*1.08;c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.18);}
        else{c=mix(vec3(.95,.72,.50),top*1.5,pow(clamp(h*1.5+.05,0.,1.),.55));}
        float s=max(dot(n,sun),0.);
        c*=mix(vec3(.82,.93,1.06),vec3(1.05,.62,.32),pow(s,4.));
        c+=vec3(1.,.47,.12)*(pow(s,1450.)*1.12+pow(s,62.)*.25+pow(s,7.)*.17)*disc+vec3(8.,5.,2.)*smoothstep(.99977,.999825,s)*disc;
        c=mix(c,haze*vec3(1.24,.91,.73),(1.-smoothstep(-.03,.17,h))*.72);
        if(h<0.)c=mix(c,vec3(.50,.36,.23),smoothstep(0.,.12,-h));
        gl_FragColor=vec4(c,1.);}` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.name = "sky"; return mesh;
}

const PALETTE = { [MAT.concrete]: 0xb8ad9c, [MAT.wood]: 0x9a6a42, [MAT.metal]: 0xd99a2b, [MAT.plaster]: 0xc65a42, [MAT.glass]: 0x9fd6dc, [MAT.dirt]: 0xb98c5e, [MAT.fabric]: 0x4f6a72 };
/** Clean block version of any map, straight from its colliders. */
export function blockGeometry(manifest) {
  const parts = [], c = new THREE.Color(), teal = new THREE.Color(0x2f9a96), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [cx, cy, cz, hx, hy, hz, yaw, kind, mat] of manifest.colliders) {
    if (mat === MAT.clip) continue;
    let g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
    if (kind === 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < 0 && p.getY(i) > 0) p.setY(i, -hy); g.computeVertexNormals(); }
    g.applyMatrix4(m4.compose(new THREE.Vector3(cx, cy, cz), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)));
    c.setHex(PALETTE[mat] ?? 0xaaaaaa); if (mat === MAT.plaster && cx > 0) c.copy(teal);
    const p = g.attributes.position, n = g.attributes.normal, color = new Float32Array(p.count * 3), grain = .94 + Math.abs(Math.sin(cx * 12.9 + cz * 7.7)) * .1;
    for (let i = 0; i < p.count; i++) { const k = grain * (.72 + .28 * Math.min(1, Math.max(0, p.getY(i)) / 2.2)) * (n.getY(i) > .5 ? 1.05 : 1); color.set([c.r * k, c.g * k, c.b * k], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3)); g.deleteAttribute("uv"); parts.push(g);
  }
  const ground = new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2).translate(0, -.03, 0); ground.deleteAttribute("uv");
  ground.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ground.attributes.position.count * 3).map((_, i) => [.52, .37, .23][i % 3]), 3)); parts.push(ground);
  const out = mergeGeometries(parts); parts.forEach(p => p.dispose()); return out;
}

/** Position-only copy of every solid surface: one draw call in the shadow pass. */
function shadowProxy(meshes) {
  const parts = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(out, 3)); g.setIndex(m.geometry.index.clone()); parts.push(g);
  }
  const merged = mergeGeometries(parts), mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  mesh.material.shadowSide = THREE.DoubleSide; mesh.castShadow = true; mesh.name = "shadow"; mesh.frustumCulled = false; // Keep the merged proxy out of the color pass. Shadow draws use onBeforeShadow.
  mesh.onBeforeRender = () => merged.setDrawRange(0, 0);
  mesh.onAfterRender = () => merged.setDrawRange(0, Infinity);
  return mesh;
}

// Soft details are instanced separately from the collision-backed architecture.
function testSiteDecor(group, owned, high) {
  const wind = { value: 0 }, matrix = new THREE.Matrix4(), color = new THREE.Color();
  function batch(g, m, n) {
    const mesh = new THREE.InstancedMesh(g, m, n);
    group.add(mesh); owned.push(mesh); return mesh;
  }
  const cloth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { time: wind },
    vertexShader: /* glsl */`uniform float time; varying vec2 tex; varying float light;
      void main(){
        tex=uv;vec3 p=position;
        float phase=uv.x*9.-time*3.4+uv.y*1.1+instanceMatrix[3].x;
        p.z+=uv.x*(.17*sin(phase)+.07*sin(2.1*phase));
        p.y-=uv.x*(.19+.08*cos(phase));
        light=.87+.19*sin(phase+.4)+.11*sin(phase*2.);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */`varying vec2 tex; varying float light;
      void main(){
        vec3 c=tex.y>.66667?vec3(.013,.017,.022):tex.y>.33333?vec3(1.24,1.15,.98):vec3(.008,.34,.115);
        if(tex.x<(1.-abs(tex.y*2.-1.))*.34)c=vec3(.95,.02,.042);
        gl_FragColor=vec4(c*light,1.);
      }`,
  });
  const flags = batch(new THREE.PlaneGeometry(2.4, 1.2, high ? 24 : 10, 4).translate(1.2, 0, 0), cloth, 4);
  for (const [i, [x, y, z, a]] of [[-11.33, 6.06, .4, 1.22], [11.33, 6.06, -.4, 1.87], [-4.6, 5.89, -18.25, Math.PI], [4.6, 5.89, -18.25, 0]].entries())
    flags.setMatrixAt(i, matrix.makeRotationY(a).setPosition(x, y, z));
  let seed = 13;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // Each card carries a whole spray of lanceolate leaves. The normal follows
  // the crown instead of the orientation of the individual transparent cards.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    for (let j = 0; j < 6; j++) {
      const dx = rand() * 206 - 103, dy = 90 + rand() * 125;
      ctx.strokeStyle = "#776845"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(128, 245); ctx.lineTo(128 + dx, 245 - dy); ctx.stroke();
      for (let l = 0; l < 14; l++) {
        const t = .1 + l * .064, angle = Math.atan2(-dy, dx) + (l % 2 ? .73 : -.73);
        ctx.fillStyle = ["#b0b783", "#717c42", "#889753", "#b8be99"][Math.floor(rand() * 4)];
        ctx.beginPath(); ctx.ellipse(128 + dx * t + 14 * Math.cos(angle), 245 - dy * t + 14 * Math.sin(angle), 17, 3.3, angle, 0, 6.284); ctx.fill();
      }
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const leaf = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: .34, map });
    const count = high ? 254 : 110, crown = new THREE.InstancedBufferAttribute(new Float32Array(count * 8 * 3), 3);
    leaf.onBeforeCompile = shader => {
      shader.uniforms.wind = wind;
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
      shader.vertexShader = "uniform float wind; attribute vec3 crown;\n" + shader.vertexShader
        .replace("#include <normal_vertex>", "#include <normal_vertex>\n vNormal=normalize(vNormal*.24+normalMatrix*crown);")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed.x+=uv.y*.048*sin(wind*1.7+instanceMatrix[3].x*3.+instanceMatrix[3].y);`);
    };
    const leaves = batch(new THREE.PlaneGeometry(), leaf, count * 8);
    leaves.geometry.setAttribute("crown", crown);
    const scale = new THREE.Vector3(), rotation = new THREE.Euler();
    let i = 0;
    for (const sign of [-1, 1]) for (const [x, z] of [[30, 14], [18, -19.5], [7, 20], [10.9, -18.88]]) {
      for (let j = 0; j < count; j++) {
        const a = (j % 6) * 2.4, r = .67 + rand() * 1.06, dx = Math.cos(a) * r + rand() * .74 - .37, dz = Math.sin(a) * r + rand() * .74 - .37;
        const h = 4.25 + .38 * Math.cos(a) + rand() * 1.16 - .47 * r;
        const k = (high ? 1.19 : 1.52) * (.65 + rand() * .55);
        matrix.makeRotationFromEuler(rotation.set(-.68 + rand() * .48, -a + rand() * 2, rand() * 3)).scale(scale.set(k,k,k));
        crown.setXYZ(i, dx*.45, h-3.15, dz*.45);
        leaves.setMatrixAt(i, matrix.setPosition(sign*x+dx,h,sign*z+dz));
        leaves.setColorAt(i++, color.setScalar(.21 + Math.max(0,h-3.)*.20 + rand()*.16));
      }
    }
  }
  if (high) {
    const grass = batch(new THREE.ConeGeometry(.018, 1, 3), new THREE.MeshLambertMaterial(), 1900);
    for (let j = 0; j < grass.count; j++) {
      const s = j % 2 ? -1 : 1, z = (j % 70) * .46 - 16 + Math.sin(j % 70) * .31;
      grass.setMatrixAt(j, matrix.makeRotationZ(rand()*1.7-.85).scale(new THREE.Vector3(1,.05+rand()*.15,1)).setPosition(s*(11.08+rand()*.27),.081,z+rand()*.21));
      grass.setColorAt(j,color.setHex(0x928553).multiplyScalar(.27+rand()*.63));
    }
    const chips = batch(new THREE.OctahedronGeometry(1), new THREE.MeshLambertMaterial(), 480);
    for (let j = 0; j < chips.count; j++) {
      const x = (j % 2 ? -1 : 1) * (9.1 - rand() ** 3 * 2.8), z = rand() * 35 - 17.5, r = .02 + rand() * .064;
      chips.setMatrixAt(j, matrix.makeRotationY(rand() * 6.28).scale(new THREE.Vector3(r, j % 3 ? .009 : .028, r * .41)).setPosition(x, .004, z));
      chips.setColorAt(j, color.setHex([0x8b7766, 0xa5943c, 0x97522c][j % 3]).multiplyScalar(.34 + .6 * rand()));
    }
  }
  return wind;
}

export function createWorldView({ scene, renderer, manifest, art, dummy, rig, high, shadows = true }) {
  const group = new THREE.Group(); group.name = "map"; scene.add(group);
  const live = Boolean(renderer?.getContext), sunDir = new THREE.Vector3(...manifest.sun.dir).normalize(), owned = [];
  const [[x0, , z0], [x1, y1, z1]] = manifest.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, reach = Math.hypot(x1 - x0, z1 - z0) / 2 + 2;
  const sun = new THREE.DirectionalLight(new THREE.Color(...manifest.sun.color), manifest.sun.intensity);
  sun.position.set(cx, 0, cz).addScaledVector(sunDir, 70); sun.target.position.set(cx, 0, cz); group.add(sun, sun.target);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach * .72, bottom: -reach * .72, near: 8, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
  sun.castShadow = shadows; sun.shadow.mapSize.setScalar(high ? 4096 : 2048); sun.shadow.bias = -.00035; sun.shadow.normalBias = .022; sun.shadow.radius = 1.6;
  scene.fog = new THREE.FogExp2(new THREE.Color(...manifest.haze.color), manifest.haze.density);
  const dome = skyDome(art?.sky ?? null, sunDir, manifest); group.add(dome);

  const glow = { value: 9 };
  if (art) {
    const root = art.scene; root.updateMatrixWorld(true); const solid = [], leaf = [];
    const sunUniforms = { uSunDir: { value: sunDir }, uStone: { value: null } };
    root.traverse(o => { if (o.material?.name === "sand") sunUniforms.uStone.value = o.material.map; });
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, name = m.name, baked = Boolean(art.light) && o.geometry.attributes.uv1 !== undefined;
      o.frustumCulled = false; o.matrixAutoUpdate = false; if (name === "far") o.renderOrder = 9; o.receiveShadow = name !== "far" && name !== "glow";
      if (m.userData.ready !== glow) {
        m.userData.ready = glow; m.needsUpdate = true; m.userData.uniforms = sunUniforms;
        if (manifest.uvScale === 32 && !TILED.has(name)) for (const t of [m.map, m.normalMap]) if (t) { t.repeat.set(32, 32); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = high ? 8 : 2; t.needsUpdate = true; }
        if (m.map && TILED.has(name)) m.map.anisotropy = 4;
        if (m.normalMap) m.normalScale.setScalar(name === "sand" || name === "asphalt" ? 1.1 : .8);
        if (name === "print") Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1 });
        if (name === "glass") { Object.assign(m, { transparent: true, opacity: .16, depthWrite: false, roughness: .04, metalness: .1, envMapIntensity: 1.6 }); m.color.setHex(0x9fd0d6); }
        if (name === "foliage") { m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; }
        if (name === "glow") m.userData.uniforms = { ...sunUniforms, uGlow: glow };
        if (baked) { m.lightMap = art.light; m.lightMapIntensity = Math.PI * manifest.light.scale; m.aoMapIntensity = .82; }
        patchMaterial(m, rig, { key: name, baked, paint: name === "paint", glow: name === "glow", wear: high && WEAR.has(name) && Boolean(m.map), far: name === "far", detail: high, atmosphere: high });
      }
      if (name === "foliage") { o.castShadow = false; leaf.push(o); } else if (!["far", "glass", "glow"].includes(name)) solid.push(o);
    });
    group.add(root);
    if (shadows) { const proxy = shadowProxy(solid); group.add(proxy); owned.push(proxy); if (high) leaf.forEach(o => { o.castShadow = true; }); }
  } else {
    const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), rig, { key: "block" }), mesh = new THREE.Mesh(blockGeometry(manifest), m);
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); owned.push(mesh);
    const mesa = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, 1, 1, 9).translate(0, .5, 0), patchMaterial(new THREE.MeshStandardMaterial({ color: 0xb5714a, roughness: 1, flatShading: true }), rig, { key: "mesa" }), 18), m4 = new THREE.Matrix4();
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, d = 210 + Math.abs(Math.sin(i * 7.3)) * 170, s = 26 + Math.abs(Math.sin(i * 3.1)) * 46; mesa.setMatrixAt(i, m4.makeScale(s, 14 + Math.abs(Math.cos(i * 5.7)) * 40, s).setPosition(Math.cos(a) * d, -3, Math.sin(a) * d)); }
    mesa.frustumCulled = false; group.add(mesa); owned.push(mesa);
  }

  // Image-based light from the same sky.
  let environment = null;
  if (live) {
    const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), d = dome.clone(); d.material = dome.material.clone(); d.material.uniforms.disc.value = .35; d.material.uniforms.map.value = art?.sky ?? null; s.add(d);
    environment = pm.fromScene(s, .02, .1, 20); d.material.dispose(); pm.dispose(); scene.environment = environment.texture; scene.environmentIntensity = 1;
  } else scene.add(new THREE.HemisphereLight(0xbfd6ff, 0xb08a60, 2));

  // Population counter on the neon sign.
  let sign = null, shown = -1;
  if (manifest.sign && typeof document !== "undefined") {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const ctx = c.getContext("2d"), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const { p, yaw = 0, size: [w, h] } = manifest.sign, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, color: new THREE.Color(5, 5, 5) }));
    const fallback = !art && manifest.id === "testsite";
    if (fallback) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(10.2,3.5,.18),new THREE.MeshStandardMaterial({ color: 0x182132 }));
      board.position.set(0,4.75,-18.25); group.add(board); owned.push(board);
      c.width = 1024; c.height = 352; mesh.scale.set(10.2/w,3.5/h,1);
    }
    mesh.position.set(p[0], p[1], p[2] + .02); mesh.rotation.y = yaw; group.add(mesh); owned.push(mesh);
    if (fallback) mesh.position.set(0,4.75,-18.14);
    sign = n => {
      if (n === shown) return;
      shown = n;
      ctx.clearRect(0, 0, c.width, c.height);
      if (fallback) {
        ctx.textAlign = "center"; ctx.fillStyle = "#ff7c36"; ctx.font = "bold 126px sans-serif"; ctx.fillText("BLOCK ZERO",512,156);
        ctx.fillStyle = "#39b4c9"; ctx.font = "bold 76px sans-serif"; ctx.fillText("POPULATION: " + String(n).padStart(2,"0"),512,278);
        t.needsUpdate = true; return;
      }
      ctx.font = "700 112px 'Arial Narrow', Impact, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const text = (manifest.id === "testsite" ? ": " : "") + String(n).padStart(2, "0"); ctx.shadowColor = "#ff8a1e"; ctx.shadowBlur = 22; ctx.fillStyle = "#ffb545"; ctx.fillText(text, 128, 68); ctx.shadowBlur = 0; ctx.fillStyle = "#fff0cf"; ctx.globalAlpha = .55; ctx.fillText(text, 128, 68); ctx.globalAlpha = 1; t.needsUpdate = true; };
  }

  // Test mannequins.
  const spots = manifest.mannequins, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), gone = new THREE.Matrix4().makeScale(0, 0, 0), at = new THREE.Vector3();
  const bodies = [], coats = [0xd9593f, 0x2f9d98, 0xe3a43a, 0xdad3c4, 0x4d6b8a, 0xb8463f];
  if (spots.length) {
    const find = name => { const m = dummy?.getObjectByName(name); if (!m) return null; const g = m.geometry.clone(); if (g.attributes.position.normalized) { const p = g.attributes.position, o = new Float32Array(p.count * 3), v = new THREE.Vector3(); m.updateWorldMatrix(true, false); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(o, i * 3); g.setAttribute("position", new THREE.BufferAttribute(o, 3)); } return g; };
    const headY = 1.55, bodyG = find("dummy_body") ?? new THREE.CapsuleGeometry(.19, 1.1, 4, 10).translate(0, .78, 0), headG = find("dummy_head") ?? new THREE.SphereGeometry(.13, 12, 10).translate(0, .11, 0), painted = Boolean(dummy);
    if (painted) headG.computeBoundingBox();
    const lift = painted && headG.boundingBox.min.y > .8 ? 0 : headY;
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: painted, roughness: .5 }), rig, { key: "dummy", paint: painted });
    for (const g of [bodyG, headG]) { const mesh = new THREE.InstancedMesh(g, mat, spots.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); bodies.push(mesh); owned.push(mesh); }
    spots.forEach(([x, y, z, yaw], i) => { q.setFromAxisAngle(up, yaw * Math.PI / 180 + Math.PI); bodies[0].setMatrixAt(i, m4.compose(at.set(x, y, z), q, one)); bodies[1].setMatrixAt(i, m4.compose(at.set(x, y + lift, z), q, one)); bodies[0].setColorAt(i, new THREE.Color(coats[i % coats.length]).lerp(new THREE.Color(0xffffff), .25)); bodies[1].setColorAt(i, new THREE.Color(0xffffff)); });
  }
  const headState = spots.map(() => true);

  // Drifting dust near the viewer.
  let dust = null;
  if (live) {
    const n = high ? 260 : 90, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random() * 14 - 7;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    dust = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, px: { value: 1 } },
      vertexShader: "uniform float time,px;uniform vec3 eye;varying float a;void main(){vec3 p=position+vec3(time*.32,sin(time*.4+position.x*3.)*.3,time*.11);p=mod(p-eye+7.,14.)-7.;float r=length(p);vec4 v=viewMatrix*vec4(p+eye,1.);gl_Position=projectionMatrix*v;a=smoothstep(7.,3.,r)*smoothstep(.3,1.2,r);gl_PointSize=px*(1.2+fract(position.y*9.)*1.6)*3.2/max(.5,-v.z);}",
      fragmentShader: "varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.5,1.12,.74),a*.34*smoothstep(.5,.12,d));}" }));
    dust.frustumCulled = false; group.add(dust); owned.push(dust);
  }
  const wind = art && manifest.id === "testsite" ? testSiteDecor(group, owned, high) : null;
  let time = 0;
  return {
    group, sun, sunDir, environment: environment?.texture ?? null, glow, bodies,
    heads(list) { list.forEach((m, i) => { if (m.head === headState[i] || !bodies[1]) return; headState[i] = m.head; bodies[1].setMatrixAt(i, m.head ? m4.compose(at.set(m.x, m.y + 1.55, m.z), q.setFromAxisAngle(up, m.yaw + Math.PI), one) : gone); bodies[1].instanceMatrix.needsUpdate = true; }); },
    population(n) { sign?.(n); },
    /** 0 in the open, up to 1 deep inside a building. */
    indoor(x, y, z) { let k = 0; for (const [a, b, c, d, e, f] of manifest.indoor) if (x > a && x < d && y > b && y < e && z > c && z < f) k = Math.max(k, Math.min(1, Math.min(x - a, d - x, z - c, f - z) / 1.6)); return k; },
    zone(x, z) { return manifest.zones.find(([, a, b, c, d]) => x >= a && x <= b && z >= c && z <= d)?.[0] ?? ""; },
    update(dt, camera, height) { time += dt; if (wind) wind.value = time; if (dust) { const u = dust.material.uniforms; u.time.value = time; u.eye.value.copy(camera.position); u.px.value = (height ?? 900) / 900 * 2.2; } glow.value = 9 * (1 + (Math.sin(time * 41) > .985 ? -.3 : 0) + Math.sin(time * 7) * .015); },
    setShadows(on, size = 4096) { sun.castShadow = on; if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.setScalar(size); sun.shadow.map?.dispose(); sun.shadow.map = null; } },
    dispose() { environment?.dispose(); for (const o of owned) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose?.(); o.dispose?.(); } dome.geometry.dispose(); dome.material.dispose(); sun.shadow.dispose(); group.removeFromParent(); if (scene.environment === environment?.texture) scene.environment = null; },
  };
}
