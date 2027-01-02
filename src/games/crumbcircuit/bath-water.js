import * as T from "three";
import { grid, steps } from "./toys-shape.js";
import { turn } from "./craft.js";
import { randomSequence } from "./surfaces.js";

// The tub is a rounded rectangle. Every ring of the porcelain, the waterline
// and the shelf for the bottles is the same outline pushed outward.
export const TUB = { x: 47, z: 5, halfX: 73, halfZ: 71, level: -0.36, rim: 17.9 };
export function shore(a, out = 0) {
  const c = Math.cos(a),
    s = Math.sin(a),
    m = 0.36;
  return {
    x: TUB.x + (TUB.halfX + out) * Math.sign(c) * Math.abs(c) ** m,
    z: TUB.z + (TUB.halfZ + out) * Math.sign(s) * Math.abs(s) ** m,
  };
}

// Light bent by the surface gathers into a moving net. One function draws it
// on the tub floor, up the porcelain and under the toys.
const NET = /* glsl */ `
float strand(vec2 p,float t){
  p+=vec2(sin(p.y*1.27+t),cos(p.x*1.13-t*.83))*.58;
  p+=vec2(sin(p.y*2.41-t*1.21+1.7),cos(p.x*2.13+t*.94))*.27;
  float a=abs(sin(p.x*1.7+cos(p.y*1.1+t*.57)));
  float b=abs(sin(p.y*1.63-cos(p.x*1.31-t*.49)));
  return exp(-min(a,b)*6.5)+.55*exp(-(a+b)*3.4);
}
float net(vec2 p,float t){
  return strand(p*.46,t*.92)*.72+strand(p*.81+vec2(4.7,1.3),-t*.71)*.42;
}
`;

// How close each point of the water is to something floating in it. Painted
// once from the real track and the real props, so foam never misses an edge.
const CELLS = 512;
function shoreline(track, floats) {
  const w = TUB.halfX * 2 + 8,
    h = TUB.halfZ * 2 + 8;
  const x0 = TUB.x - w / 2,
    z0 = TUB.z - h / 2;
  const close = new Uint8Array(CELLS * CELLS * 2);
  function stamp(x, z, r, reach, channel, power = 1) {
    const far = r + reach;
    const i0 = Math.max(0, Math.floor(((x - far - x0) / w) * CELLS)),
      i1 = Math.min(CELLS - 1, Math.ceil(((x + far - x0) / w) * CELLS));
    const j0 = Math.max(0, Math.floor(((z - far - z0) / h) * CELLS)),
      j1 = Math.min(CELLS - 1, Math.ceil(((z + far - z0) / h) * CELLS));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const gap = Math.hypot(x0 + ((i + 0.5) / CELLS) * w - x, z0 + ((j + 0.5) / CELLS) * h - z) - r;
        const v = Math.round(255 * power * Math.max(0, Math.min(1, 1 - gap / reach)));
        const n = (j * CELLS + i) * 2 + channel;
        if (v > close[n]) close[n] = v;
      }
  }
  for (let d = 0; d < track.length; d += 0.9) {
    const p = track.sample(d);
    stamp(p.x, p.z, 5.55, 5.2, 0);
  }
  for (const { x, z, r, suds = 0 } of floats) {
    stamp(x, z, r * 0.94, 3.2, 0);
    if (suds) stamp(x, z, r * 0.5, suds, 1);
  }
  for (let i = 0; i < 260; i++) {
    const p = shore((i * turn) / 260);
    stamp(p.x, p.z, 0.2, 3.4, 0);
  }
  const map = new T.DataTexture(close, CELLS, CELLS, T.RGFormat);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return { map, box: new T.Vector4(x0, z0, 1 / w, 1 / h) };
}

export function bathwater(scene, track, floats, high) {
  const clock = { value: 0 };
  const edge = shoreline(track, floats);
  const uniforms = {
    bathTime: clock,
    shores: { value: edge.map },
    tubBox: { value: edge.box },
    pour: { value: new T.Vector3(0, 0, -1) },
  };
  const water = new T.MeshStandardMaterial({ color: "#ffffff", roughness: 0.1, metalness: 0 });
  water.name = "Bathwater";
  water.customProgramCacheKey = () => "crumb-bathwater-" + high;
  water.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      "varying vec3 wet;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nwet=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader =
      /* glsl */ `
      varying vec3 wet;
      uniform float bathTime;uniform sampler2D shores;uniform vec4 tubBox;uniform vec3 pour;
      ${NET}
      vec2 jitter(vec2 v){
        vec3 q=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);
      }
      // Distance to the nearest two bubbles and a direction to shade them by.
      vec4 raft(vec2 p){
        vec2 cell=floor(p);float a=9.,b=9.;vec2 lean=vec2(0.);
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 o=vec2(float(i),float(j));
          vec2 d=p-cell-o-.5-.36*sin(6.283*jitter(cell+o)+bathTime*.16);
          float l=dot(d,d);
          if(l<a){b=a;a=l;lean=d;}else if(l<b)b=l;
        }
        return vec4(sqrt(a),sqrt(b),lean);
      }
      // Anti-slip daisies stuck to the floor of the tub.
      vec3 daisies(vec2 p,vec3 base){
        vec2 cell=floor(p/9.3),h=jitter(cell+7.);
        vec2 q=p-(cell+.5)*9.3-(h-.5)*3.;
        float a=atan(q.y,q.x)+h.x*6.,r=length(q);
        float petal=2.05*(.66+.34*abs(cos(a*3.)));
        vec3 ink=h.y<.33?vec3(1.,.5,.63):h.y<.66?vec3(1.,.83,.36):vec3(.62,.55,.95);
        base=mix(base,ink,.82*(1.-smoothstep(petal-.12,petal+.12,r)));
        return mix(base,vec3(1.,.98,.9),1.-smoothstep(.56,.7,r));
      }
      vec3 swell(vec2 p,float t,float fine){
        vec2 g=vec2(0.);
        vec2 d;float w;
        d=vec2(.82,.57);w=dot(p,d)*.55+t*1.1;g+=d*cos(w)*.032;
        d=vec2(-.46,.89);w=dot(p,d)*.93-t*1.37;g+=d*cos(w)*.036;
        d=vec2(.31,-.95);w=dot(p,d)*1.9+t*1.9+sin(p.x*.4);g+=d*cos(w)*.041*fine;
        d=vec2(-.97,-.23);w=dot(p,d)*3.1-t*2.3+cos(p.y*.7);g+=d*cos(w)*.039*fine;
        d=vec2(.66,.75);w=dot(p,d)*5.7+t*3.1+sin(p.x*1.4+p.y);g+=d*cos(w)*.03*fine*fine;
        return vec3(-g.x,1.,-g.y);
      }
      float suds=0.;vec4 cells=vec4(0.);vec3 ripple=vec3(0.,1.,0.);
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
          float away=length(vViewPosition);
          float fine=1.-smoothstep(14.,58.,away);
          ripple=swell(wet.xz,bathTime,fine);
          // Rings spreading from the foot of the running tap.
          vec2 fall=wet.xz-pour.xy;
          float ringR=length(fall);
          if(pour.z>0.&&ringR<26.){
            float w=ringR*2.3-bathTime*8.5;
            ripple.xz-=normalize(fall+.001)*cos(w)*.24*exp(-ringR*.13);
          }
          vec3 look=normalize(wet-cameraPosition);
          vec2 under=look.xz/max(.2,-look.y)*5.4;
          vec2 floorAt=wet.xz+under*.74+ripple.xz*3.6;
          vec3 porcelain=daisies(floorAt,vec3(.9,1.,.98));
          float light=net(floorAt,bathTime);
          porcelain*=.5+.94*light*mix(.5,1.,fine);
          // Warm shallows turn teal as the view skims further through the water.
          float murk=1.-exp(-(.34+1.02*length(under)*.1));
          vec3 body=mix(vec3(.13,.66,.72),vec3(.03,.43,.56),smoothstep(.45,.95,murk));
          diffuseColor.rgb=mix(porcelain*vec3(.42,.93,.93),body,clamp(murk,0.,.94));
          diffuseColor.rgb+=vec3(.16,.3,.27)*light*light*.3*fine;
          vec2 near=texture2D(shores,(wet.xz-tubBox.xy)*tubBox.zw).rg;
          float lap=.5+.5*sin(bathTime*.9+wet.x*.31+sin(wet.z*.23+bathTime*.4)*2.);
          float drift=sin(wet.x*.17+bathTime*.07+2.*sin(wet.z*.11))*sin(wet.z*.19-bathTime*.05+1.6*sin(wet.x*.13));
          float cover=near.r*near.r*(.95+.12*lap)+near.g*.86+max(0.,drift-.84)*.9;
          // Open water skips the bubbles.
          vec4 tiny=vec4(0.,1.,0.,0.);
          if(cover>.3){
            cells=raft(wet.xz*1.55+ripple.xz*1.4);
            tiny=raft(wet.xz*4.3+3.);
          }
          float lacing=.3*(1.-smoothstep(.0,.5,cells.y-cells.x))+.16*tiny.x;
          suds=smoothstep(.7,.79,cover-lacing*.6+.1*cells.x);
          float veil=smoothstep(.34,.74,cover)*(1.-smoothstep(.02,.13,cells.y-cells.x))*fine;
          suds=max(suds,veil*.6);
          vec3 froth=mix(vec3(.55,.78,.88),vec3(.9,.95,.97),smoothstep(.0,.3,cells.y-cells.x));
          froth=mix(froth*.94,froth,smoothstep(.0,.25,tiny.y-tiny.x));
          diffuseColor.rgb=mix(diffuseColor.rgb,froth,suds);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.55,suds);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `#include <normal_fragment_maps>
          vec3 dome=vec3(cells.z*1.25,1.,cells.w*1.25);
          normal=normalize((viewMatrix*vec4(mix(ripple,dome,suds*fine),0.)).xyz);`,
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `#include <lights_fragment_end>
          float glance=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),4.);
          reflectedLight.indirectSpecular*=mix(.75+.9*glance,.3,suds);
          // Roll off the reflected window panes before they hide the floor.
          reflectedLight.indirectSpecular/=1.+1.9*reflectedLight.indirectSpecular;
          // Keep the sun as separate sparks instead of one white sheet.
          float spark=smoothstep(.55,1.9,dot(reflectedLight.directSpecular,vec3(.33)));
          reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(2.4))*(.05+.5*spark*fine);
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*mix(vec3(.2,.27,.27),vec3(.2,.25,.3),suds);`,
        );
  };
  const surface = new T.Mesh(
    new T.PlaneGeometry(TUB.halfX * 2 + 4, TUB.halfZ * 2 + 4).rotateX(-Math.PI / 2),
    water,
  );
  surface.name = "Bathwater";
  surface.position.set(TUB.x, TUB.level, TUB.z);
  surface.receiveShadow = true;
  scene.add(surface);

  const profile = [
    [-3, -6],
    [0, -0.7],
    [0.9, 3.4],
    [2, 7.6],
    [3.4, 11.6],
    [5.1, 15],
    [6.5, 16.9],
    [8, 17.75],
    [9.9, 17.9],
    [12.6, 17.9],
    [14.2, 17.5],
    [15, 16.2],
    [15.1, 12],
  ];
  const around = high ? 168 : 112;
  const wall = grid(
    steps(0, turn, around),
    profile.map((_, i) => i),
    (a, i) => {
      const [out, y] = profile[i],
        p = shore(a, out);
      return [p.x, y, p.z];
    },
    { out: (x, y, z) => (y > 17 ? [0, 1, 0] : [TUB.x - x, 3, TUB.z - z]) },
  );
  // Shade straight across the seam of the outline.
  const normals = wall.attributes.normal,
    from = new T.Vector3(),
    to = new T.Vector3();
  for (let j = 0; j < profile.length; j++) {
    const k = around * profile.length + j;
    from.fromBufferAttribute(normals, j).add(to.fromBufferAttribute(normals, k)).normalize();
    for (const i of [j, k]) normals.setXYZ(i, from.x, from.y, from.z);
  }
  const porcelain = new T.MeshStandardMaterial({ color: "#dfe8ea", roughness: 0.16, side: T.DoubleSide });
  porcelain.name = "Porcelain";
  porcelain.customProgramCacheKey = () => "crumb-porcelain";
  porcelain.onBeforeCompile = (shader) => {
    shader.uniforms.bathTime = clock;
    shader.vertexShader =
      "varying vec3 wet;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nwet=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader =
      "varying vec3 wet;uniform float bathTime;" +
      NET +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
          float tide=exp(-max(0.,wet.y)*.3);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.86,.9),.8*tide);
          diffuseColor.rgb*=mix(vec3(.8,.94,.98),vec3(1.),smoothstep(0.,16.,wet.y));`,
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `#include <lights_fragment_end>
          float glow=net(vec2(wet.x+wet.z,wet.y*1.5)*.62,bathTime);
          reflectedLight.indirectDiffuse+=vec3(.62,1.,.96)*glow*.5*exp(-max(0.,wet.y)*.15);`,
        );
  };
  const tub = new T.Mesh(wall, porcelain);
  tub.name = "Bathtub";
  tub.receiveShadow = true;
  scene.add(tub);
  return {
    clock,
    pourAt(x, z) {
      uniforms.pour.value.set(x, z, 1);
    },
  };
}

// A curtain of water with bright threads that stretch as it falls.
export function waterfall(path, radius, clock) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)));
  const geometry = new T.TubeGeometry(curve, 30, radius, 26, false);
  const material = new T.ShaderMaterial({
    uniforms: { time: clock },
    vertexShader: /* glsl */ `
    uniform float time;varying vec2 at;varying vec3 vEye,vSide;varying float vFar;
    void main(){at=uv;
      float swell=.9+.16*sin(uv.y*18.849+uv.x*17.-time*17.)+.1*sin(uv.y*31.4-uv.x*31.+time*23.);
      float thin=mix(1.,.74,smoothstep(.05,.5,uv.x))+.5*smoothstep(.86,1.,uv.x);
      vec3 q=position+normal*(${radius.toFixed(2)})*(swell*thin-1.);
      vec4 p=modelViewMatrix*vec4(q,1.);vEye=normalize(-p.xyz);vFar=-p.z;
      vSide=normalize(normalMatrix*normal);gl_Position=projectionMatrix*p;}`,
    fragmentShader: /* glsl */ `
    uniform float time;varying vec2 at;varying vec3 vEye,vSide;varying float vFar;
    void main(){
      float fall=at.x*(3.4+at.x*2.2)-time*2.6;
      float a=at.y*6.283;
      float thread=.5+.5*sin(a*7.+sin(fall*2.1+a*2.)*1.7);
      float beads=.5+.5*sin(fall*9.+a*3.+sin(a*5.+fall*3.)*2.);
      float rim=1.-abs(dot(normalize(vEye),normalize(vSide)));
      float white=smoothstep(.55,1.,thread*.62+beads*.5)+.9*smoothstep(.84,1.,at.x);
      vec3 colour=mix(vec3(.28,.78,.86),vec3(.96,1.04,1.06),clamp(white*.8+rim*.55,0.,1.));
      colour+=vec3(1.1)*pow(max(0.,sin(a*2.+fall*.4)),22.)*beads;
      float alpha=clamp(.44+.5*rim+.42*white,0.,.97);
      colour=mix(colour,vec3(.8,.92,.94),smoothstep(30.,120.,vFar)*.5);
      gl_FragColor=vec4(colour,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    transparent: true,
    side: T.FrontSide,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Running tap";
  mesh.renderOrder = 2;
  return mesh;
}

// Bathroom tiles with a bevel, a slightly uneven glaze and a painted border.
export function tiles(paintSurface, tone, size = 4) {
  const map = paintSurface(512, 512, (ctx, w, h) => {
    const rng = randomSequence(611),
      s = w / size;
    ctx.fillStyle = tone.grout;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++) {
        const x = i * s + 3,
          y = j * s + 3,
          e = s - 6;
        const face = ctx.createLinearGradient(x, y, x + e, y + e);
        const glaze = tone.glaze[Math.floor(rng() * tone.glaze.length)];
        face.addColorStop(0, glaze[0]);
        face.addColorStop(1, glaze[1]);
        ctx.fillStyle = face;
        ctx.beginPath();
        ctx.roundRect(x, y, e, e, 9);
        ctx.fill();
        ctx.fillStyle = "#ffffff9c";
        ctx.fillRect(x + 7, y + 4, e - 16, 3);
        ctx.fillRect(x + 4, y + 8, 3, e - 18);
        ctx.fillStyle = "#3b8c9a26";
        ctx.fillRect(x + 7, y + e - 6, e - 14, 4);
        ctx.fillRect(x + e - 6, y + 8, 4, e - 16);
      }
  });
  if (map) map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}
