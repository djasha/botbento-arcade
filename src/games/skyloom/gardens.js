import * as T from "three";
import { COUNT, GAP, altitude, randomStream } from "./flight.js";
import { PI, TAU, Sculpt, V, sheet } from "./mesh.js";

const milk = 0xffefd2, shell = 0xe6bcba, chalk = 0xffdca1, gold = 0xf6aa43;
const shale = 0x715286, basalt = 0x453868, amethyst = 0x96659b;
const leaf = 0x167974, spruce = 0x174967, moss = 0x42b4a2;
const copper = 0xe65b35, sunlit = 0xffdd84, berry = 0xd44967;
const seasons = [
  [0x218caa, 0xff858a, 0xffba9e, 0xff673f],
  [0x525aaf, 0xff6f96, 0xffabce, 0x1cbcd0],
  [0x237f83, 0xffa752, 0xffda66, 0xd44766],
  [0xba466d, 0xe888eb, 0xffaae4, 0xff763a],
];

// Keep soft grounding on mobile without a shadow map. Each patch is placed
// just over the grass and falls to zero opacity before its island's rim.
function shadeMaterial() {
  const size = 48;
  const data = new Uint8Array(size * size * 4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=(x+.5)/size*2-1, v=(y+.5)/size*2-1;
    const edge=Math.max(0,1-Math.sqrt(u*u+v*v));
    const j=(x+y*size)*4;
    data[j]=data[j+1]=data[j+2]=255;
    data[j+3]=Math.round(195*edge*edge*(3-2*edge));
  }
  const map=new T.DataTexture(data,size,size);
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return new T.MeshBasicMaterial({map, transparent:true, depthWrite:false});
}

function fountainMaterial() {
  return new T.ShaderMaterial({
    uniforms: { uTime: {value: 0}, uFog: {value: new T.Color()} },
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying float vFog;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix*instanceMatrix*vec4(position,1.);
        vec4 mv = viewMatrix*world;
        vFog = 1. - exp(-.000121 * mv.z*mv.z);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vFog;
      uniform float uTime;
      uniform vec3 uFog;
      void main() {
        float fall = vUv.y * 20. + uTime*8.;
        float line = sin(vUv.x*82. + sin(fall*.41)*.76);
        float spray = .5 + .5*sin(vUv.x*157. + sin(fall*.8));
        float mist = sin(fall * 1.1 + line*1.65 + vUv.x*54.);
        vec3 col = mix(vec3(.041,.522,.756), vec3(.72,1.,1.),
          smoothstep(.04,.81,.21*mist + line*.27 + vUv.y*.32));
        col += vec3(.077,.117,.11)*spray;
        col = mix(col,vec3(.82,.98,1.),smoothstep(.86,.991,vUv.y));
        gl_FragColor = vec4(mix(col,uFog,vFog), (.75+.12*line+.1*spray) * smoothstep(.06,.54,vUv.y));
        #include <colorspace_fragment>
      }`,
  });
}

function makeFan() {
  const p = new Sculpt();
  for (let i = 0; i < 8; i++) {
    const theta = i * TAU / 8;
    const blade = (t, u) => {
      const phi = theta + t * .4 + (.45 - u) * t * .63;
      const r = .14 + t * .86 - .11 * u * t;
      return V(r * Math.cos(phi), r * Math.sin(phi), (u - .5) * t * .14);
    };
    p.add(sheet(6, 2, blade), i % 2 === 0 ? copper : milk);
    p.thread(gold, [blade(0, 0), blade(.5, 0), blade(1, 0)], .018, "Lacquer");
    p.add(sheet(2, 2, (u, v) => blade(.8 + .085 * u, v).add(V(0, 0, .007))), sunlit);
  }
  p.ball(gold, V(0,0,0), [.201,.201,.144]);
  p.ball(0x203965, V(0,0,.076), [.155,.155,.106]);
  p.add(new T.TorusGeometry(.131,.012,6,26), sunlit, V(0,0,.14));
  p.add(p.jewel, 0xff8355, V(0,0,.167), [.111,.111,.097]);
  p.add(p.jewel, 0xffedaf, V(0,0,.244), [.037,.037,.031]);
  for (let i=0;i<8;i++) {
    const a=i*PI*.25;
    p.ball(sunlit, V(.181*Math.cos(a),.181*Math.sin(a),.067), [.013,.013,.013]);
  }
  return p.group("Wind flower", {
    Lacquer: new T.MeshLambertMaterial({side: T.DoubleSide, vertexColors: true}),
  });
}

function gardenShapes(high) {
  const sides = high ? 14 : 10;
  const domeProfile = [[1,0],[.99,.16],[.87,.38],[.69,.54],[.34,.71],[.17,.86],[.055,1],[0,1]];
  const shapes = {
    stone: new T.IcosahedronGeometry(1, 0),
    shrub: new T.IcosahedronGeometry(1, 0),
    shade: new T.PlaneGeometry(1,1),
    tile: new T.CylinderGeometry(1,1,1,7),
    rib: new T.TubeGeometry(new T.CatmullRomCurve3(domeProfile.slice(0,-1).map(([r,y])=>V(0,y,r))),10,.014,4,false),
    tree: new T.IcosahedronGeometry(1, high ? 1 : 0),
    round: new T.CylinderGeometry(1,1,1, sides),
    block: new T.BoxGeometry(1,1,1),
    spire: new T.CylinderGeometry(.02,1,1,8),
    rock: new T.CylinderGeometry(1,.41,1,11),
    dome: new T.LatheGeometry(domeProfile.map(([r,h]) => new T.Vector2(r,h)), sides),
    arch: new T.TorusGeometry(1,.109,5,high ? 21 : 15,PI),
    relief: new T.TorusGeometry(1,.131,4,8,PI),
    gem: new T.OctahedronGeometry(1),
    waterfall: new T.CylinderGeometry(1,.75,1,12,1,true),
  };
  // Hand-painted vertex gradients are baked once, then shared by instances.
  // A little asymmetry breaks up the repetition of massed tree canopies.
  for (const [key,g] of Object.entries(shapes)) {
    if (key === "waterfall" || key === "shade") continue;
    const {position,normal}=g.attributes;
    const colors=[];
    for (let i=0;i<position.count;i++) {
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
      let shade=1;
      if (key === "tree" || key === "shrub" || key === "stone") {
        const noise=.084 * Math.sin(9*x-1.5*y+5*z) + .053 * Math.sin(12*y+2*x-7*z);
        const radius=1+noise;
        position.setXYZ(i,x*radius,y*radius,z*radius);
        if (key !== "stone") normal.setXYZ(i,x,y,z);
        shade=(key === "stone" ? .779 : .83)+.395*y+noise*.52;
      }
      if (key === "dome") shade=.53+.74*Math.sqrt(y);
      if (key === "round" || key === "tile") shade=.91+.16*y;
      if (key === "rock") shade=.61+.47*y;
      if (key === "spire") shade=.8+.495*y;
      if (key === "arch") shade=.76+.23*y+.11*normal.getY(i);
      colors.push(shade,shade,Math.min(1.17,shade*.84+.16));
    }
    g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  }
  return shapes;
}

// Only stream geometry near the player. Each shape gets one draw, one reusable
// GPU allocation and one update per six metres, even on the fastest run.
function scenery(parent, shapes, paint, water, shade) {
  const node = new T.Group();
  node.name = "Wind gardens";
  parent.add(node);
  const lists = new Map();
  const mark = new T.Object3D();
  function add(shape, color, x, y, d, sx, sy, sz, ry = 0, rz = 0, rx = 0) {
    if (!lists.has(shape)) lists.set(shape, []);
    mark.position.set(x, y, -d);
    mark.scale.set(sx, sy, sz);
    mark.rotation.set(rx, ry, rz);
    mark.updateMatrix();
    const detail = Math.max(sx,sy,sz);
    const far = shape === "shade" || shape === "rib" || detail < .5 ? 94
      : shape === "relief" || detail < 1.14 ? 133 : 193;
    lists.get(shape).push({matrix:mark.matrix.clone(), color:new T.Color(color), d, far});
  }
  function bake() {
    const batches = [];
    for (const [key, parts] of lists) {
      const material = key === "waterfall" ? water : key === "shade" ? shade : paint;
      parts.sort((a,b)=>b.d-a.d);
      let capacity=0, start=0;
      for (let i=0;i<parts.length;i++) {
        while (parts[start].d - parts[i].d > 226) start++;
        capacity=Math.max(capacity,i-start+1);
      }
      const mesh = new T.InstancedMesh(shapes[key], material, capacity);
      mesh.name = key;
      mesh.frustumCulled = false;
      mesh.setColorAt(0,parts[0].color);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);
      node.add(mesh);
      batches.push({mesh,parts});
    }
    lists.clear();
    let previous;
    return function stream(distance) {
      const position=Math.floor(distance/6)*6;
      if (position===previous) return;
      previous=position;
      for (const {mesh,parts} of batches) {
        let count=0;
        for (const item of parts) {
          const gap = item.d-position;
          if (gap < -32) break;
          if (gap > item.far) continue;
          mesh.setMatrixAt(count,item.matrix);
          mesh.setColorAt(count++,item.color);
        }
        mesh.visible = count > 0;
        mesh.count = count;
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
          attr.clearUpdateRanges();
          if (count) attr.addUpdateRange(0,count*attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    };
  }
  return { add, node, bake };
}

function buildIsland({ add, node }, fan, rotors, rand, high, x, y, d, r, style, palette) {
  const [roof, bud, bloom, flag] = palette;
  const sign = Math.sign(x);
  const round = (color, dx, dy, dz, w, h) => add("round", color, x+dx, y+dy, d+dz, w,h,w);
  const contact = (dx, dz, width, depth, color = 0x173067) => {
    add("shade",color,x+dx,y+.028,d+dz,width,depth,1,0,0,-PI/2);
  };
  // A hewn, hanging rock with a seam of gemstone and a bevelled lawn above it.
  add("rock", shale, x, y-r*.58, d, r*.96, r*1.1, r*.92, r);
  add("rock", amethyst, x, y-r*.158, d, r*1.02, r*.24, r*.972, r);
  add("gem", basalt, x, y-r*1.19, d,r*.44,r*.83,r*.46,r,.12);
  round(spruce, 0, -.28, 0, r*1.01,.32);
  round(moss, 0, -.093, 0, r,.211);
  const near = Math.abs(x) < 51;
  if (near) {
    round(gold, 0, -.53, 0, r*.98, .14);
    round(0x38527c, 0, -.68, 0, r*.919, .245);
    // Narrow hanging roots, copper channels and light-catching crystals.
    for (let j=0;j<(high ? 8 : 4);j++) {
      const t=j*2.39996+r;
      const u=r*Math.sin(t), v=r*Math.cos(t);
      const drop=.34+.14*Math.sin(2*t);
      add("gem", j%3===0 ? roof : basalt, x+.813*u,y-r*.388,d+.813*v,
        r*.099,r*drop,r*.139,t,.18*Math.cos(t));
      if (high) {
        add("block", j%2 ? gold : chalk,x+.95*u,y-r*.168,d+.95*v,.112,r*.249,.096,t);
        add("gem", sunlit,x+.95*u,y-r*.288,d+.95*v,.087,.191,.087,t);
      }
    }
    for (let i = 0; i < (high ? 9 : 6); i++) {
      const a = TAU * rand(), k = r * (.64 + rand()*.25), h = .31 + rand() * .47;
      add("stone", i%3 ? shale : basalt, x+k*Math.cos(a),y-r*(.3+h*.34),d+k*Math.sin(a),
        r*.21,r*h,r*.25,a,rand()*.33-.165);
    }
  }
  // The orange wind gardens and blue observatories trade places each season.
  const tall = style === "tower" || style === "palace";
  const z0 = y+.1, radius = r * (style === "mill" ? .198 : .313);
  const h = r * (style === "tower" ? 1.96 : style === "palace" ? 1.05 : 1.38);
  if (style !== "orchard") {
    if (near) {
      contact(r*.117,r*.084,radius*4.76,radius*4.06);
      contact(0,0,radius*3.37,radius*3.37,0x102348);
      // A pair of broad, curved steps anchors the drum to the terrace.
      round(0x9d7e93,0,.045,0,radius*1.56,.137);
      round(milk,0,.148,0,radius*1.487,.115);
    }
    round(shell,0,.218,0,radius*1.42,.361);
    round(chalk,0,h*.48,0,radius*.93,h);
    round(roof,0,h*.74,0,radius*1.04,.21);
    if (near) {
      round(0x714464,0,h*.771,0,radius*.99,.25);
      round(milk,0,h*.812,0,radius*1.095,.205);
      round(gold,0,h*.85,0,radius*1.025,.115);
      round(roof,0,.491,0,radius*1.17,.174);
      const count = high ? 12 : 9;
      for (let i = 0; i < count; i++) {
        const a = i * TAU / count;
        const dx = Math.sin(a) * radius * .935, dz = Math.cos(a) * radius * .935;
        round(milk,dx,h*.51,dz,radius*.092,h*.86);
        if (high) {
          add("tile",gold,x+dx,y+h*.696,d+dz,radius*.123,.105,radius*.123);
          add("tile",milk,x+dx,y+h*.667,d+dz,radius*.113,.15,radius*.113);
          add("tile",chalk,x+dx,y+.687,d+dz,radius*.131,.239,radius*.131);
        }
        const phi = a+PI/count;
        // Arched glazing, mullions and a warm stripe reflected in each pane.
        const px=Math.sin(phi), pz=Math.cos(phi);
        const wx=x+px*radius*.925, wz=d+pz*radius*.925;
        const k = radius * (high ? .153 : .194);
        if (pz < .71) {
          add("block",basalt,wx,z0+h*.446,wz,k*1.84,h*.347,.093,-phi);
          add("relief",chalk,wx,z0+h*.611,wz,k*1.094,k*1.14,.674,-phi);
          add("tile",basalt,wx,z0+h*.607,wz,k*.926,.072,k*.903,0,0,PI/2);
          if (high) {
            add("block",i%3===1 ? 0xf9a850 : 0xefd191,wx+.055*px,z0+h*.446,wz+.055*pz,
              k*1.29,h*.298,.037,-phi);
            add("block",basalt,wx+.094*px,z0+h*.445,wz+.094*pz,.047,h*.326,.036,-phi);
            add("block",shell,wx+.067*px,z0+h*.262,wz+.067*pz,k*2.23,.111,.159,-phi);
          }
        }
        if (high && tall) {
          add("rib",gold,x,y+h+.211,d,radius*1.17,radius*1.37,radius*1.17,a);
          add("gem",sunlit,x+px*radius*1.166,y+h+.468,d+pz*radius*1.166,
            .089,.141,.08,-phi);
        }
      }
    }
    if (!near) {
      for (let a=-1;a<=1;a++) {
        const phi=a*.73;
        add("block",basalt,x+Math.sin(phi)*radius*.915,z0+h*.572,d-Math.cos(phi)*radius*.915,
          radius*.2,h*.332,.148,phi);
      }
    }
    round(gold,0,h*.914,0,radius*1.168,.19);
    round(milk,0,h*.966,0,radius*1.237,.45);
    round(roof,0,h+.094,0,radius*1.14,.34);
    add("dome",roof,x,y+h+.21,d,radius*1.16,radius*1.36,radius*1.16);
    const top = y+h+.21+1.33*radius;
    if (near) {
      round(gold,0,h+.39,0,radius*1.17,.113);
      round(roof,0,h+.52,0,radius*1.159,.086);
      round(gold,0,top-y-.108,0,radius*.238,.115);
      add("tree",sunlit,x,top+.281,d,.238,.233,.239);
      for (let j=0;j<8;j++) {
        const a=j*PI/4;
        add("gem",gold,x+Math.sin(a)*radius*1.174,y+h*.941,d+Math.cos(a)*radius*1.174,
          .128,.445,.127);
      }
    }
    add("spire",gold,x,top+.385,d,.125,1.036,.125);
    add("gem",sunlit,x,top+.92,d,.156,.29,.156);
    if (style === "mill") {
      const mill = fan.clone();
      mill.scale.setScalar(Math.min(5.8, r*.79));
      mill.position.set(x,y+h*.87,-d+radius*1.29);
      mill.rotation.y = -sign * .26;
      node.add(mill);
      rotors.push({mill, d, velocity: (.21 + rand()*.27) * sign});
    } else if (style === "palace" && near) {
      for (let s = -1; s <= 1; s+=2) {
        const lx = s * r * .559;
        round(milk,lx,h*.291,-r*.01,r*.117,h*.706);
        round(gold,lx,h*.624,-r*.01,r*.158,.16);
        contact(lx,0,r*.485,r*.394);
        round(roof,lx,h*.571,-r*.01,r*.135,.175);
        add("block",basalt,x+lx,y+h*.36,d-r*.124,r*.071,h*.228,.061);
        add("gem",sunlit,x+lx,y+h*.352,d-r*.133,r*.028,h*.087,.056);
        add("spire",roof,x+lx,y+h*.863,d-r*.01,r*.18,h*.445,r*.18);
        add("gem",gold,x+lx,y+h*1.09,d-r*.01,.13,.37,.13);
      }
    }
    if (near) {
      for (const s of [-1,1]) {
        const ax = x + s * 1.23 * radius;
        add("block", gold,ax,y+h*.79,d-radius,.63,.083,.125);
        add("block", flag,ax,y+h*.55,d-radius,.49,h*.473,.067);
        add("gem", sunlit,ax,y+h*.516,d-radius-.059,.153,.36,.052);
        add("block", gold,ax,y+h*.356,d-radius-.059,.495,.089,.043);
      }
    }
  }

  if (near && style !== "tower" && r > 3.15) {
    const wd = d-r*.644, wx = x-sign*r*.712;
    const length = Math.max(6.7, y+16);
    round(0x246380,-sign*r*.56,.029,-r*.57,r*.253,.127);
    round(0x4fd4ee,-sign*r*.56,.087,-r*.57,r*.203,.051);
    for (let j=0;j<(high ? 10 : 5);j++) {
      const a=j*2.39996;
      const size=r*(.021+.009*Math.sin(j));
      add("shrub",j%2 ? 0xc4ffff : 0x78e5ee,wx+Math.sin(a)*r*.136,y+.135,wd+Math.cos(a)*r*.126,
        size*1.5,size*.795,size*1.17,a);
    }
    add("waterfall",0xffffff,wx,y-length*.5+.12,wd,r*.147,length,r*.127);
    if (high) add("waterfall",0xffffff,wx-sign*.17,y-length*.46+.09,wd+r*.22,r*.057,length*.922,r*.082);
  }
  // Wind-shaped cypresses and blossom terraces.
  const total = near ? (high ? 14 : 8) : 5;
  for (let i = 0; i < total; i++) {
    const a = i * TAU / total + rand() * .21;
    const radius = r * (style === "orchard" ? .12 + rand() * .7 : .6 + rand() * .255);
    const xx = x+Math.cos(a) * radius, dd = d+Math.sin(a) * radius;
    const sy = r * (.126 + rand() * .226);
    if (near) {
      const shadeWidth = Math.min(sy*1.093, (r-radius)*1.74);
      contact(xx-x+shadeWidth*.094,dd-d+shadeWidth*.082,shadeWidth,shadeWidth*.814,0x192f57);
    }
    if (i%4 === 0 || style === "orchard" && i%3 === 0) {
      add("round",shale,xx,y+sy*.61,dd,.067,sy*1.23,.067);
      add("tree",bud,xx,y+sy*1.26,dd,sy*.68,sy*.61,sy*.67,i);
      if (near) add("tree",bloom,xx+sy*.25,y+sy*1.53,dd-sy*.19,sy*.47,sy*.49,sy*.49,i*2);
      if (near && high) {
        add("tree",bud,xx-sy*.5,y+sy*1.25,dd+sy*.09,sy*.4,sy*.36,sy*.43);
        for (let j=0;j<7;j++) {
          const phi=a+j*2.4;
          const py=.27*Math.sin(3.664*j);
          add("shrub",j%3===0?bloom:bud,xx+.497*sy*Math.cos(phi),y+sy*(1.35+py),dd+.49*sy*Math.sin(phi),
            sy*.267,sy*.262,sy*.315,phi);
        }
      }
    } else {
      add("shrub",i%3 ? leaf : spruce,xx,y+sy*.704,dd,sy*.23,sy,sy*.272,i,Math.sin(a)*.12);
      if (near && high) add("shrub",moss,xx+.072*sy,y+sy*1.205,dd+.04,sy*.148,sy*.561,sy*.151,i);
    }
    if (near) {
      add("shrub",i%2?moss:leaf,xx,y+.174,dd,sy*.33,.24,sy*.289,a);
      for (let j=0;j<(high ? 4 : 1);j++) {
        const theta=j*2.4+a;
        add("stone",j%3===0 ? sunlit : bloom,xx+sy*.23*Math.sin(theta),y+.39+.087*Math.sin(j),dd+sy*.23*Math.cos(theta),
          .103,.12,.1,theta);
      }
    }
  }
}

function aqueduct({add}, d, h, high, accent) {
  const bays = high ? 8 : 6;
  for (let i = -bays; i < bays; i++) {
    const x = 8*i;
    add("arch", shell, x+4, h-4.35, d,3.91,4,9);
    add("round", milk, x,h-7,d,.71,13,.68);
    add("round", gold, x,h-4.39,d,.882,.306,.94);
    add("block", chalk, x+4,h-.53,d,8.04,.867,2.69);
    add("block", accent, x+4,h+.069,d,8.06,.273,2.29);
    add("block", gold, x+4,h+.208,d-1.32,8.03,.195,.137);
    add("block", milk, x+4,h+.21,d+1.32,8.03,.316,.192);
    add("block", 0x9e6c91, x+4,h-.807,d-1.31,8.023,.167,.147);
    add("block", gold, x+4,h-.651,d-1.34,8.023,.105,.151);
    add("round", chalk,x,h-4.01,d,.834,.345,.901);
    add("gem",sunlit,x+4,h-.739,d-1.382,.279,.387,.231);
    if (i%3===1 || i%3===-1) {
      add("block",i%2 ? accent : berry,x,h-2.215,d-1.22,.989,3.546,.19);
      add("block",sunlit,x,h-3.619,d-1.33,1.012,.125,.14);
      add("gem",sunlit,x,h-2.063,d-1.332,.28,.749,.128);
    }
    if (high) {
      add("round", chalk,x,h+.42,d-1.3,.179,.845,.182);
      add("gem", sunlit,x,h+1.01,d-1.3,.26,.36,.26);
    }
  }
}

function archway({add}, d, h, roof) {
  for (const s of [-1,1]) {
    const x = s*22;
    add("round",milk,x,h-6,d,2.27,16,2.27);
    add("round",gold,x,h+.37,d,2.72,1.42,2.73);
    add("round",chalk,x,h+1.23,d,2.97,.78,2.91);
    add("block",copper,x,h-3,d-2.24,1.78,6.95,.16);
    add("gem",sunlit,x,h-3.13,d-2.35,.566,1.09,.15);
    add("spire",roof,x,h+6.59,d,2.997,10.47,3.04);
    add("gem",gold,x,h+11.9,d,.44,1.38,.44);
  }
  add("arch",chalk,0,h,d,22,15,15);
  add("arch",roof,0,h,d,22,15.6,12);
  add("arch",gold,0,h,d-1.3,21,14.91,2.8);
  for (let j = 1; j < 12; j++) {
    const phi = j * PI / 12, x = 19*Math.cos(phi), y = h+12.8*Math.sin(phi);
    add("gem",j%2 ? sunlit : milk,x,y,d-.15,.41,j%2 ? .76 : .94,.42);
  }
  add("gem",roof,0,h+15,d-1.68,2.7,3.8,1.2);
  add("gem",sunlit,0,h+15,d-2.75,1.27,2,.64);
}

export function gardens(root, scene, high, seed) {
  const rand = randomStream(seed ^ 27937);
  const paint = new T.MeshLambertMaterial({name: "Glazed terraces", vertexColors:true});
  const shade = shadeMaterial();
  const water = fountainMaterial();
  const shapes = gardenShapes(high);
  const fan = makeFan();
  const rotors = [];
  const region = scenery(root, shapes, paint, water, shade);
  // On narrow screens, bring a pair of lower terraces into the composition.
  // Their highest point stays below the flight path.
  const nearRegion = scenery(root, shapes, paint, water, shade);
  nearRegion.node.name = "Lower terraces";
  const portraitRand = randomStream(seed ^ 373);
  const span = 4 * GAP;
  for (let d0 = 0; d0 <= COUNT*GAP; d0 += span) {
    const sector = Math.min(3, Math.floor(d0 / (8 * GAP)));
    const palette = seasons[sector];
    if (d0 === 0) {
      buildIsland(region,fan,rotors,rand,high,-24,-2.68,42,6.8,"palace",palette);
      buildIsland(region,fan,rotors,rand,high,23.8,-4.7,30,6.6,"mill",palette);
      buildIsland(region,fan,rotors,rand,high,31,1.41,76,6.01,"palace",palette);
      buildIsland(region,fan,rotors,rand,high,-24.5,4,94,4.34,"orchard",palette);
    }
    const n = d0 === 0 ? 2 : 6;
    for (let i = 0; i < n; i++) {
      const sign = i%2 === 0 ? -1 : 1;
      const d = d0 + (d0 === 0 ? 106 : 0) + (i + .43 + rand() * .53) * 22.35;
      const x = sign * (24.4 + rand()*12.5);
      const y = -6.8 + rand()*9.8;
      const style = ["palace","tower","mill","orchard","palace","orchard"][(i+sector)%6];
      const radius = 3.34 + rand()*3.87;
      buildIsland(region,fan,rotors,rand,high,x,y,d,radius,style,palette);
    }
    for (let i = 0; i < (high ? 9 : 5); i++) {
      const sign = i%2 ? 1 : -1;
      const d = d0 + rand() * span;
      const x = sign * (52 + rand()*54);
      const y = -1.7 + rand()*14;
      buildIsland(region,fan,rotors,rand,high,x,y,d,3.71+rand()*6.2,i%3 ? "tower" : "orchard",palette);
    }
    aqueduct(region,d0+55,altitude(d0+55)-8.25,high,palette[0]);
    if (d0 > 0 && d0 % (span*2) === 0) archway(region,d0+3,altitude(d0)-2,palette[0]);
    buildIsland(nearRegion,fan,rotors,portraitRand,high,-12.9,altitude(d0+47)-8.16,d0+47,3.41,"palace",palette);
    buildIsland(nearRegion,fan,rotors,portraitRand,high,13.2,altitude(d0+33)-10.04,d0+33,3.43,"mill",palette);
  }
  const stream = region.bake(), lower = nearRegion.bake();
  return function update(distance, time, aspect) {
    stream(distance);
    nearRegion.node.visible = aspect < .91;
    if (nearRegion.node.visible) lower(distance);
    for (const {mill, d, velocity} of rotors) {
      mill.visible = d > distance-30 && d < distance+190;
      if (mill.visible) mill.rotation.z = time * velocity + d;
    }
    water.uniforms.uTime.value = time;
    water.uniforms.uFog.value.copy(scene.fog.color);
  };
}
