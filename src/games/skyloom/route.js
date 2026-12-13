import * as T from "three";
import { altitude, clamp, lerp, randomStream, smooth, trackX } from "./flight.js";
import { Sculpt, V, PI, TAU } from "./mesh.js";

// One decorated brass hoop, replicated only for nearby arches.
function astrolabe(high) {
  const p = new Sculpt();
  const brass = 0xffb340, shine = 0xfff5ae, shadow = 0xad5139;
  const ring = (r, w, z, color, material, arc = TAU, turn = 0) => {
    p.add(new T.TorusGeometry(r,w,high ? 7 : 5, Math.ceil((high ? 56 : 39) * arc / TAU),arc),
      color, V(0,0,z), [1,1,1],[0,0,turn], material);
  };
  ring(1,.053,0,brass,"Lacquer");
  ring(1.039,.019,.011,shadow,"Lacquer");
  ring(.969,.016,.042,shine,"Glow");
  ring(1.046,.009,.038,shine,"Glow");
  for (let j = 0; j < 4; j++) {
    const theta = j * PI / 2;
    ring(1.117,.009,0,brass,"Glow",PI*.377,theta+.201);
    for (let i = 0; i < (high ? 4 : 2); i++) {
      const phi = theta + i * PI / (high ? 8 : 4);
      const major = i === 0;
      const size = major ? .077 : .028;
      const x = Math.cos(phi), y = Math.sin(phi);
      p.add(p.jewel,major ? brass : shine,V(x,y,.058), [size*2.1,size*1.13,size], [0,0,phi], major ? "Lacquer" : "Glow");
      if (major) {
        p.add(p.jewel,0x295080,V(x,y,.112),[.103,.059,.033],[0,0,phi]);
        p.add(p.jewel,shine,V(x,y,.14),[.071,.026,.024],[0,0,phi],"Glow");
      }
    }
  }
  return p.group("Astrolabe", {
    Lacquer: new T.MeshLambertMaterial({vertexColors:true}),
    Glow: new T.MeshBasicMaterial({vertexColors:true}),
  });
}

// A soft rim confined to the local arch, never a fullscreen post-processing pass.
function archLight() {
  const halo = new T.Mesh(new T.PlaneGeometry(2.79,2.79), new T.ShaderMaterial({
    uniforms: { uClock:{value:0}, uStrength:{value:1} },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float uClock;
      uniform float uStrength;
      void main() {
        float r = length(p);
        float rim = .53*exp(-abs(r-1.)*13.) + .36*exp(-abs(r-.937)*81.);
        float flicker = pow(.5 + .5 * cos(8. * atan(p.y,p.x) - uClock * 2.4), 5.);
        float aura = .53*flicker*exp(-abs(r-1.14)*38.);
        float a = (aura+rim) * uStrength;
        gl_FragColor = vec4(1.,.71,.185,a);
        #include <colorspace_fragment>
      }`,
  }));
  halo.position.z = .13;
  halo.renderOrder = 4;
  return halo;
}

function hoops(parent, gates, high) {
  const template = astrolabe(high);
  const visible = [template,template.clone(),template.clone(),template.clone()];
  const halo = archLight();
  const glow = new T.Color(0xffcd4f), pale = new T.Color(0xe6eeff);
  const last = new T.Color(0x55e8ee), failed = new T.Color(0xff6342);
  for (let i = 0; i < visible.length; i++) {
    const entry = visible[i];
    for (const mesh of entry.children) {
      if (i) mesh.material = mesh.material.clone();
      mesh.material.transparent = true;
      mesh.material.depthWrite = false;
      mesh.renderOrder = 2;
    }
    parent.add(entry);
  }
  parent.add(halo);
  return function draw(s,time,reduced,hit) {
    halo.visible = false;
    halo.material.uniforms.uClock.value = time;
    for (let i = 0; i < visible.length; i++) {
      const ring = visible[i], index = s.index + i - 1, gate = gates[index];
      const gap = (gate?.d ?? 0) - s.d;
      ring.visible = !!gate && gap > -9;
      if (!ring.visible) continue;
      const passed = gap < 0;
      const fade = passed ? clamp(1 + gap / 9, 0, 1) : 1-smooth(clamp((gap - 87) / 24, 0, 1));
      const main = i === 1;
      const opacity = fade * (main || passed ? 1 : i === 2 ? .73 : .43);
      const grow = reduced ? 0 : clamp((8 - gap) / 19, 0, 1) ** 2;
      ring.position.set(gate.x,altitude(gate.d),-gate.d);
      ring.rotation.z = reduced ? 0 : .096 * Math.sin(time * .8 + index);
      ring.scale.setScalar(gate.radius * (1 + .25 * grow));
      for (const part of ring.children) {
        part.material.opacity = opacity;
        if (passed) part.material.color.copy(hit ? last : failed);
        else if (main) part.material.color.set(0xffffff);
        else part.material.color.copy(pale).lerp(glow,.16);
      }
      if (main) {
        halo.visible = true;
        halo.position.copy(ring.position);
        halo.position.z += gate.radius * .145;
        halo.scale.copy(ring.scale);
        halo.material.uniforms.uStrength.value = .91 + .085 * Math.sin(time * 2.67);
      }
    }
  };
}

// Thin, tapered strips use shared vertex buffers. Their positions change but
// topology, colours and materials stay resident for the whole flight.
function strip(parent, name, count, start, end, opacity, additive = true) {
  const g = new T.BufferGeometry();
  const position = new T.BufferAttribute(new Float32Array((count+1)*6),3);
  position.setUsage(T.DynamicDrawUsage);
  const colors = [], indices = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count, c = new T.Color(start).lerp(new T.Color(end),t);
    colors.push(c.r,c.g,c.b,c.r,c.g,c.b);
    const k = 2*i;
    if (i < count) indices.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  g.setIndex(indices);
  g.setAttribute("position",position);
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  const material = new T.MeshBasicMaterial({
    vertexColors:true, side:T.DoubleSide, depthWrite:false, transparent:true, opacity,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(g,material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return {
    mesh, count,
    at(i,x,y,z,w,lift = 0) {
      position.setXYZ(i*2,x-w,y-lift,z);
      position.setXYZ(i*2+1,x+w,y+lift,z);
    },
    commit(){ position.needsUpdate = true; },
  };
}

function guidingLight(parent, gates, high) {
  const glow = strip(parent,"Silk road",high ? 86 : 55,0xfff4bd,0xffac58,.86);
  const strand = strip(parent,"Amber thread",glow.count,0xff9527,0xffd650,.98,false);
  const marks = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xfffabc}),16);
  marks.name = "Way lights";
  marks.frustumCulled = false;
  parent.add(marks);
  const m = new T.Object3D();
  return function draw(s,time) {
    const gate = gates[s.index];
    marks.visible = glow.mesh.visible = strand.mesh.visible = Boolean(gate);
    if (!gate) return;
    const offset = s.x - trackX(gates,s.d);
    const horizon = gate.d - s.d;
    const route = a => trackX(gates,s.d+a) + offset * (1-smooth(clamp(a / Math.max(horizon,1),0,1)));
    for (let i = 0; i <= glow.count; i++) {
      const t = i / glow.count, a = 1 + 88*t;
      const x = route(a), y = altitude(s.d+a) - 1.03;
      const w = (.047 + .025 * Math.cos(1.07 * (s.d+a) - time*2)) * (1-t**3);
      glow.at(i,x,y,-s.d-a,w*2.65,.036);
      strand.at(i,x,y+.012,-s.d-a,w,.021);
    }
    glow.commit();
    strand.commit();
    for (let i=0;i<marks.count;i++) {
      const a = i*5.5 + 1.8 + ((5.5 - ((s.d - time*1.24) % 5.5)) % 5.5);
      const x = route(a), y = altitude(s.d+a) - .95;
      const k = .86 + .19*Math.sin(2.3*time+i*1.6);
      m.position.set(x,y,-s.d-a);
      m.rotation.y = time + i;
      m.scale.set(.094*k,.131*k,.244*k);
      m.updateMatrix();
      marks.setMatrixAt(i,m.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
  };
}

function contrails(parent, port, starboard, accent) {
  const wingTrails = [-1,1].map(side => ({
    side, wing: side < 0 ? port : starboard,
    core: strip(parent,"Sky thread",18,0xfffeda,accent,.92),
    band: strip(parent,"Sapphire wake",18,accent,0x505fff,.47,false),
    samples: Array.from({length: 19}, () => V(0,0,0)),
    tip: V(0,0,0),
  }));
  let last = -1;
  return function draw(s,time,dt,ready) {
    const step = (s.d-last) / .355;
    const fresh = s.d <= .01 || last > s.d || last < 0 || step >= 18;
    if (dt === 0 && !fresh) return;
    last = s.d;
    for (const {wing,side,core,band,samples,tip} of wingTrails) {
      tip.set(side * 2.98,.398,.186);
      wing.localToWorld(tip);
      if (fresh || ready) for (let i=0;i<samples.length;i++) {
        const a = i/core.count;
        samples[i].set(tip.x+side*.35*a,tip.y-.25*a+.13*a*Math.sin(time*2-i*.34),tip.z+a*6.4);
      }
      else {
        // Resample by travelled distance. A skipped frame cannot stretch a
        // trail through the chase camera or shorten a high-refresh wake.
        for (let i=samples.length-1;i>0;i--) {
          const p=i-step;
          if (p<=0) samples[i].copy(tip).lerp(samples[0],i/step);
          else {
            const a=Math.floor(p), b=Math.min(a+1,samples.length-1);
            samples[i].lerpVectors(samples[a],samples[b],p-a);
          }
        }
        samples[0].copy(tip);
      }
      for (let i = 0; i <= core.count; i++) {
        const p = samples[i], a = i/core.count;
        const width = (1-a) * (.076+s.rush*.074);
        core.at(i,p.x,p.y,p.z,width*.64,side*width*.86);
        band.at(i,p.x,p.y-.006,p.z,width*1.91,side*width*1.12);
      }
      core.commit(); band.commit();
    }
  };
}

function sparkField(parent, seed, high) {
  const rand = randomStream(591 ^ seed);
  const dust = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial(),high ? 184 : 86);
  dust.frustumCulled = false;
  dust.name = "Wind flecks";
  parent.add(dust);
  const particles = [];
  for (let i=0;i<dust.count;i++) {
    particles.push({x:(rand()-.5)*48, y:(rand()-.49)*23, z:rand()*82, size:.013+rand()*.068});
    dust.setColorAt(i,new T.Color([0xffe290,0xfffcdf,0xff957c,0xf8b9d5,0x83fff9][i%5]));
  }
  const m = new T.Object3D();
  return function draw(s,time) {
    for (let i=0;i<dust.count;i++) {
      const a=particles[i];
      const z0 = ((a.z - s.d + 1640) % 82)-6;
      const size = a.size*clamp((z0+6)*.32,0,1);
      m.position.set(a.x+Math.sin(i+time*.48),a.y+.68*Math.sin(i*3.1+time*.76),-s.d-z0);
      m.rotation.set(i+time*.52,i*.771-.7*time,2.2*i+time);
      m.scale.set(.7*size,size*1.49,size*(.55+s.rush*3.7));
      m.updateMatrix();
      dust.setMatrixAt(i,m.matrix);
    }
    dust.instanceMatrix.needsUpdate=true;
  };
}

function passage(parent, high) {
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial(),high ? 35 : 18);
  sparks.name="Arch sparks";
  sparks.visible=false;
  sparks.frustumCulled=false;
  parent.add(sparks);
  const m = new T.Object3D();
  for (let i=0;i<sparks.count;i++) {
    sparks.setColorAt(i,new T.Color([0xffdc52,0xffffb6,0x87ffd9][i%3]));
  }
  return function draw(s,event) {
    const age=(s.t-event.time)/.74;
    sparks.visible=event.hit && age >= 0 && age < 1;
    if (!sparks.visible) return;
    const size=(1-age)**1.35;
    for (let i=0;i<sparks.count;i++) {
      const angle=TAU*i/sparks.count;
      const r=2.63+age*(2.375+Math.sin(i*1.34));
      const z=-s.d+.9+age*(1.7+Math.cos(i*.92));
      const x=lerp(event.x,s.x,.65*age)+Math.cos(angle)*r;
      const y=altitude(s.d)+Math.sin(angle)*r-age*age*.76;
      m.position.set(x,y,z);
      m.rotation.set(.29,angle,angle+age);
      m.scale.set(.074*size,(event.perfect ? .23 : .149)*size,.082*size);
      m.updateMatrix();
      sparks.setMatrixAt(i,m.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;
  };
}

export function route(root, simulation, high, reduced, model, accent, seed) {
  const rings=hoops(root,simulation.gates,high);
  const path=guidingLight(root,simulation.gates,high);
  const wakes=contrails(root,model.getObjectByName("Port wing"),model.getObjectByName("Starboard wing"),accent);
  const flakes=reduced ? null : sparkField(root,seed,high);
  const burst=reduced ? null : passage(root,high);
  return function draw(time,dt,ready,event) {
    const s=simulation.state;
    rings(s,time,reduced,event.hit);
    path(s,time);
    wakes(s,time,dt,ready);
    flakes?.(s,time);
    burst?.(s,event);
  };
}
