import * as T from "three";
import { createContactShadow, hook, hotCore, inject, rimLight, translucent } from "../../pbr-craft.js";
import { Sculpt, V } from "./mesh.js";

// The ray and its arches are vertex-painted sculptures without UVs. Project
// onto the undeformed parts so the weave moves with each flapping wing.
export function finishFlight(root, model, key, sun, detail, high) {
  const edge = { sun, tint: 0xffcb81, cool: 0x496aa9, strength: .65, shadowed: false };
  const project = "position.xz + position.y * vec2(.28,.64)";
  const hull = model.getObjectByName("Keel and pilot · Lacquer");
  const canvas = hull.material;
  hull.material = canvas.clone();
  Object.assign(hull.material, { name: "Brushed keel", metalness: .43, roughness: .32 });
  detail(hull.material, "panel", { project, scale: .94, bump: .46, cavity: .68 });
  canvas.roughness = .78;
  detail(canvas, "cloth", { project, scale: 1.6, bump: .32, cavity: .55, rough: .5 });
  translucent(canvas, { sun, tint: 0xffc779, thin: .29, spread: 4 });
  const gold = model.getObjectByName("Keel and pilot · Brass").material;
  detail(gold, "steel", { project, scale: 1.7, bump: .48 });
  for (const mat of [hull.material, canvas, gold]) rimLight(mat, edge);

  const lamp = hotCore(new T.MeshStandardMaterial({
    vertexColors: true, emissive: 0xffad39, emissiveIntensity: 2.1, side: T.DoubleSide,
  }), { white: .46 });
  model.getObjectByName("Keel and pilot · Glow").material = lamp;
  model.traverse(o => { if (o.isMesh) o.castShadow = high; });
  root.traverse(o => {
    if (o.name === "Astrolabe · Lacquer") rimLight(o.material, edge);
    if (o.name === "Astrolabe · Glow") {
      // Keep the hit/miss colour and distance fade driven by the arch.
      const previous = o.material;
      o.material = hotCore(new T.MeshStandardMaterial({
        vertexColors: true, transparent: true, depthWrite: false, emissiveIntensity: 1.85,
      }), { white: .12 });
      o.material.emissive.set(0xffa036);
      hook(o.material, "arch dye", shader => {
        shader.fragmentShader = inject(shader.fragmentShader, "#include <emissivemap_fragment>",
          "totalEmissiveRadiance *= diffuseColor.rgb;");
      });
      previous.dispose();
    }
  });

  // Moored silk aerostats beyond the flight lanes, all in one draw.
  const ship = new Sculpt();
  ship.ball(0xffdfad, V(0,0,0), [4,1.65,1.65]);
  for (const x of [-2.4, 0, 2.4]) {
    const radius = 1.69*Math.sqrt(1-x*x/16);
    ship.ball(0xcd543c, V(x,0,0), [.32,radius,radius]);
    ship.rod(0x945132, V(x,-1,0), V(x*.42,-2.1,0), .044);
  }
  ship.ball(0x804256, V(0,-2.21,0), [1.37,.45,.62]);
  ship.ball(0xf69543, V(-3.54,.45,0), [.68,1.36,.16]);
  const silk = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75 });
  rimLight(translucent(silk, { sun, thin: .35, tint: 0xffb565 }), edge);
  const fleet = new T.InstancedMesh(ship.group("Aerostat", { Lacquer: silk }).children[0].geometry, silk, 8);
  fleet.name = "Garden dirigibles";
  for (let i=0; i<fleet.count; i++) fleet.setMatrixAt(i, new T.Matrix4().makeRotationY(i*.8+.38)
    .setPosition((i%2 ? -1 : 1)*19, 6+3*Math.sin(i), -58-i*146));
  root.add(fleet);

  const deck = new Sculpt();
  for (let i=-6; i<=6; i++) deck.add(deck.cube, i%2 ? 0x924e42 : 0xa46447,
    V(i*.68,-.82,1), [.67,.24,12]);
  for (const side of [-1,1]) {
    for (let j=0; j<4; j++) {
      const z = 5.9-j*3.4;
      deck.add(deck.cylinder, 0x273557, V(side*4.21,-.57,z), [.153,.49,.153]);
      deck.ball(0xffbe41, V(side*4.21,-.317,z), [.18,.09,.18]);
      deck.add(deck.jewel, 0xffecaf, V(side*4.21,-.14,z), [.11,.19,.11]);
    }
    deck.add(deck.cube, 0xffc35c, V(side*3.78,-.685,1), [.13,.05,12]);
    for (let i=0;i<5;i++) deck.add(deck.cube, 0xffe8ac, V(side*.43,-.69,5-i*2),
      [1,.04,.12], [0,-side*.52,0]);
  }
  const cedar = detail(new T.MeshStandardMaterial({ vertexColors: true, roughness: .62 }), "wood",
    { project: "position.zx", scale: .65, bump: .44 });
  const dock = deck.group("Launch deck", { Lacquer: cedar });
  dock.children[0].receiveShadow = high;
  const contact = createContactShadow({ width: 2.75, length: 2, soft: 1.25, strength: .56, color: 0x29152e });
  dock.add(contact);
  root.add(dock, key.target);
  key.castShadow = high;
  key.shadow.mapSize.set(512,512);
  key.shadow.radius = 2;
  key.shadow.normalBias = .025;
  return state => {
    dock.visible = state.d < 40;
    key.shadow.autoUpdate = dock.visible;
    contact.position.set(state.x, -.658, -state.d);
    contact.material.uniforms.uBody.value.w = .56 * Math.max(0,1-state.d/4.5);
  };
}
