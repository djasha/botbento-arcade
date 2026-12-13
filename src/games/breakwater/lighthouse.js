// lighthouse.js
// Breakwater — Lighthouse Island
//
// Coordinate system: Y up, sea level = 0.
// Island radius: 9 units.
// Tower height: 19 units from its foundation.
// Front faces +Z.
//
// Usage:
//   const island = makeLighthouse(THREE);
//   scene.add(island);
//   const optic = island.getObjectByName("optic");

export function makeLighthouse(THREE) {
  const root = new THREE.Group();
  root.name = "Breakwater_Lighthouse";

  const TAU = Math.PI * 2;
  const GROUND = 1.2;
  const RADIUS = 9;
  const HEIGHT = 19;

  root.userData = {
    type: "lighthouse",
    collisionRadius: RADIUS,
    seaLevel: 0,
    towerHeight: HEIGHT,
    groundLevel: GROUND
  };

  // ------------------------------------------------------------
  // Deterministic variation. Never touches global Math.random().
  // ------------------------------------------------------------

  let seed = 84173;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function range(min, max) {
    return min + (max - min) * random();
  }

  // ------------------------------------------------------------
  // Materials
  // ------------------------------------------------------------

  function paint(color, roughness = 0.85, metalness = 0) {
    return new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      flatShading: true
    });
  }

  const mat = {
    chalk: paint(0xf1e8d4),
    red: paint(0xc63830),
    redDark: paint(0x812d2b),
    stone: paint(0x87877e),
    stoneLight: paint(0xaaa99b),
    rock: paint(0x555f66),
    rockDark: paint(0x35434e),
    rockLight: paint(0x727d80),
    wetRock: paint(0x283a46, 0.42),
    grass: paint(0x78865a),
    grassLight: paint(0x9ca16a),
    grassDark: paint(0x536644),
    iron: paint(0x26343c, 0.48, 0.52),
    brass: paint(0xc49049, 0.38, 0.62),
    roof: paint(0x394b54, 0.72, 0.18),
    timber: paint(0x76513a),
    door: paint(0x28565b),
    shadow: paint(0x172832),
    path: paint(0xb3aa91),

    window: new THREE.MeshStandardMaterial({
      color: 0xffda91,
      emissive: 0xffa640,
      emissiveIntensity: 0.7,
      roughness: 0.32
    }),

    amber: new THREE.MeshStandardMaterial({
      color: 0xffdb78,
      emissive: 0xffa21d,
      emissiveIntensity: 4.2,
      roughness: 0.18
    }),

    glass: new THREE.MeshStandardMaterial({
      color: 0x9bd4da,
      transparent: true,
      opacity: 0.16,
      roughness: 0.15,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  };

  // ------------------------------------------------------------
  // Shared geometry and construction helpers
  // ------------------------------------------------------------

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const boulderGeo = new THREE.DodecahedronGeometry(1, 0);
  const pebbleGeo = new THREE.IcosahedronGeometry(1, 0);
  const unitPost = new THREE.CylinderGeometry(1, 1, 1, 8);

  function group(name, parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  function mesh(parent, geometry, material, x, y, z, name = "") {
    const m = new THREE.Mesh(geometry, material);

    m.position.set(x, y, z);
    m.name = name;
    m.castShadow = !material.transparent;
    m.receiveShadow = true;

    parent.add(m);
    return m;
  }

  function box(parent, w, h, d, x, y, z, material, name = "") {
    const m = mesh(parent, cube, material, x, y, z, name);
    m.scale.set(w, h, d);
    return m;
  }

  function cylinder(
    parent, top, bottom, height, x, y, z,
    material, segments = 24, name = ""
  ) {
    const geo = new THREE.CylinderGeometry(
      top, bottom, height, segments
    );

    return mesh(parent, geo, material, x, y, z, name);
  }

  function post(parent, radius, height, x, y, z, material) {
    const m = mesh(parent, unitPost, material, x, y, z);
    m.scale.set(radius, height, radius);
    return m;
  }

  function ring(parent, radius, thickness, y, material, segments = 32) {
    const geo = new THREE.TorusGeometry(
      radius, thickness, 6, segments
    );

    const m = mesh(parent, geo, material, 0, y, 0);
    m.rotation.x = Math.PI / 2;
    return m;
  }

  function polar(angle, radius) {
    return [
      Math.sin(angle) * radius,
      Math.cos(angle) * radius
    ];
  }

  // Batch repeated decorative geometry into instanced meshes.
  function instances(parent, geometry, material, transforms, name) {
    if (!transforms.length) return;

    const batch = new THREE.InstancedMesh(
      geometry,
      material,
      transforms.length
    );

    const dummy = new THREE.Object3D();

    transforms.forEach((t, i) => {
      dummy.position.set(t[0], t[1], t[2]);
      dummy.scale.set(t[3], t[4], t[5]);
      dummy.rotation.set(t[6] || 0, t[7] || 0, t[8] || 0);
      dummy.updateMatrix();

      batch.setMatrixAt(i, dummy.matrix);
    });

    batch.name = name;
    batch.instanceMatrix.needsUpdate = true;
    batch.castShadow = true;
    batch.receiveShadow = true;
    parent.add(batch);

    return batch;
  }

  // ------------------------------------------------------------
  // 01 — Island bedrock
  // ------------------------------------------------------------

  const island = group("RockIsland", root);

  cylinder(
    island, 7.6, 8.65, 2.8,
    0, -0.9, 0,
    mat.wetRock, 19, "SubmergedShelf"
  );

  cylinder(
    island, 6.95, 8.35, 1.3,
    0, 0.35, 0,
    mat.rock, 19, "CliffShelf"
  );

  cylinder(
    island, 6.35, 7.05, 0.32,
    0, 1.04, 0,
    mat.grass, 23, "GrassPlateau"
  );

  const rockBatches = [[], [], [], []];
  const rockMaterials = [
    mat.rock,
    mat.rockDark,
    mat.rockLight,
    mat.wetRock
  ];

  // Silhouette rocks. Their maximum horizontal extent stays
  // within the nominal nine-unit collision radius.
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * TAU + range(-0.045, 0.045);
    const size = range(0.62, 1.48);
    const r = range(7.1, Math.min(7.85, RADIUS - size));
    const [x, z] = polar(a, r);

    const wet = i % 4 === 0;
    const materialIndex = wet ? 3 : Math.floor(random() * 3);

    rockBatches[materialIndex].push([
      x,
      wet ? range(-0.3, 0.05) : range(0.1, 0.55),
      z,
      size,
      range(0.65, 1.35),
      size * range(0.65, 0.95),
      0,
      range(0, TAU),
      0
    ]);
  }

  for (let i = 0; i < 26; i++) {
    const a = range(0, TAU);
    const [x, z] = polar(a, range(5.8, 6.9));
    const size = range(0.24, 0.76);

    rockBatches[i % 3].push([
      x, range(0.85, 1.08), z,
      size, size * 0.85, size * 0.9,
      range(-0.3, 0.3), a, range(-0.2, 0.2)
    ]);
  }

  rockBatches.forEach((items, i) => {
    instances(
      island, boulderGeo, rockMaterials[i],
      items, `CoastalRocks_${i}`
    );
  });

  // A broken band of pale stones marks the high-water line.
  const pebbles = [];

  for (let i = 0; i < 48; i++) {
    const a = range(0, TAU);
    const [x, z] = polar(a, range(5.65, 6.5));
    const s = range(0.08, 0.23);

    pebbles.push([
      x, 1.19, z,
      s * 1.3, s * 0.5, s,
      0, a, 0
    ]);
  }

  instances(
    island, pebbleGeo, mat.stoneLight,
    pebbles, "ShorePebbles"
  );

  // ------------------------------------------------------------
  // 02 — Windblown grass
  // ------------------------------------------------------------

  const grassGeo = new THREE.ConeGeometry(1, 1, 3);
  const tuftBatches = [[], []];

  for (let i = 0; i < 54; i++) {
    const a = range(0, TAU);
    const [x, z] = polar(a, range(4.8, 6.05));

    if (Math.abs(x + 1.55) < 0.85 && z > 0) continue;
    if (x > 0.9 && x < 5.6 && Math.abs(z - 0.6) < 2) continue;

    for (let j = 0; j < 3; j++) {
      const h = range(0.16, 0.42);

      tuftBatches[i % 2].push([
        x + range(-0.13, 0.13),
        GROUND + h * 0.42,
        z + range(-0.13, 0.13),
        0.075, h, 0.075,
        0.12, range(0, TAU), -0.24
      ]);
    }
  }

  instances(
    island, grassGeo, mat.grassLight,
    tuftBatches[0], "DryGrass"
  );

  instances(
    island, grassGeo, mat.grassDark,
    tuftBatches[1], "SeaGrass"
  );

  // ------------------------------------------------------------
  // 03 — Tower
  //
  // Local elevations:
  // Foundation  0.0 –  0.8
  // Shaft       0.8 – 14.2
  // Gallery    14.2 – 14.8
  // Sill       14.8 – 15.2
  // Lantern    15.2 – 17.4
  // Cornice    17.4 – 17.7
  // Roof       17.7 – 18.7
  // Finial     18.7 – 19.0
  // ------------------------------------------------------------

  const tower = group("Tower", root, -1.55, GROUND, -0.65);

  cylinder(
    tower, 2.42, 2.6, 0.32,
    0, 0.16, 0,
    mat.stone, 24, "FoundationFoot"
  );

  cylinder(
    tower, 2.17, 2.42, 0.48,
    0, 0.56, 0,
    mat.stoneLight, 24, "Foundation"
  );

  const shaftStart = 0.8;
  const shaftEnd = 14.2;
  const shaftBottom = 2.12;
  const shaftTop = 1.34;

  function shaftRadius(y) {
    const t = (y - shaftStart) / (shaftEnd - shaftStart);
    return shaftBottom + (shaftTop - shaftBottom) * t;
  }

  // Continuous taper across every band.
  const bands = [
    [0.8, 3.9, mat.chalk],
    [3.9, 6.0, mat.red],
    [6.0, 8.6, mat.chalk],
    [8.6, 10.7, mat.red],
    [10.7, 13.3, mat.chalk],
    [13.3, 14.2, mat.red]
  ];

  bands.forEach(([bottom, top, material], i) => {
    cylinder(
      tower,
      shaftRadius(top),
      shaftRadius(bottom),
      top - bottom,
      0, (bottom + top) / 2, 0,
      material, 32, `MasonryBand_${i}`
    );
  });

  cylinder(
    tower, 2.15, 2.2, 0.14,
    0, 0.87, 0,
    mat.chalk, 32, "BaseTrim"
  );

  // Recessed entrance and stone doorstep.
  box(tower, 1.04, 2.05, 0.18, 0, 1.84, 2.07, mat.stoneLight);
  box(tower, 0.84, 1.86, 0.12, 0, 1.76, 2.19, mat.door, "TowerDoor");
  box(tower, 0.58, 0.41, 0.06, 0, 2.2, 2.27, mat.window);
  box(tower, 0.055, 0.43, 0.05, 0, 2.2, 2.31, mat.iron);
  box(tower, 0.62, 0.045, 0.05, 0, 2.2, 2.31, mat.iron);
  box(tower, 0.09, 0.09, 0.08, 0.27, 1.55, 2.29, mat.brass);

  for (let i = 0; i < 4; i++) {
    box(
      tower,
      1.42 + i * 0.08,
      0.2,
      0.42,
      0,
      0.7 - i * 0.2,
      2.38 + i * 0.37,
      mat.stoneLight,
      `EntryStep_${i}`
    );
  }

  // Narrow windows follow the tower's taper.
  function towerWindow(y, angle) {
    const r = shaftRadius(y);
    const [x, z] = polar(angle, r);

    const w = group("TowerWindow", tower, x, y, z);
    w.rotation.y = angle;
    w.rotation.x = -0.058;

    box(w, 0.56, 1.05, 0.16, 0, 0, 0.025, mat.stoneLight);
    box(w, 0.4, 0.86, 0.12, 0, 0, 0.115, mat.shadow);
    box(w, 0.29, 0.71, 0.05, 0, 0, 0.19, mat.window);
    box(w, 0.34, 0.055, 0.055, 0, 0, 0.225, mat.iron);
    box(w, 0.64, 0.1, 0.27, 0, -0.55, 0.11, mat.stone);
  }

  towerWindow(3.15, -1.3);
  towerWindow(5.05, 1.7);
  towerWindow(7.25, 0.15);
  towerWindow(9.65, -1.8);
  towerWindow(11.95, 0.36);
  towerWindow(12.1, Math.PI);

  // ------------------------------------------------------------
  // 04 — Gallery and ironwork
  // ------------------------------------------------------------

  cylinder(
    tower, 1.64, 1.36, 0.24,
    0, 14.32, 0,
    mat.chalk, 32, "GalleryCorbel"
  );

  cylinder(
    tower, 2.04, 1.64, 0.22,
    0, 14.55, 0,
    mat.stoneLight, 32
  );

  cylinder(
    tower, 2.08, 2.08, 0.14,
    0, 14.73, 0,
    mat.iron, 32, "GalleryDeck"
  );

  const railPosts = [];

  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const [x, z] = polar(a, 1.96);

    railPosts.push([
      x, 15.23, z,
      0.035, 0.86, 0.035,
      0, 0, 0
    ]);
  }

  instances(
    tower, unitPost, mat.iron,
    railPosts, "GalleryBalusters"
  );

  ring(tower, 1.96, 0.047, 15.66, mat.iron, 40);
  ring(tower, 1.96, 0.031, 15.24, mat.iron, 40);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const [x, z] = polar(a, 1.55);

    const bracket = group("GalleryBracket", tower, x, 14.18, z);
    bracket.rotation.y = a;

    const brace = box(
      bracket, 0.105, 0.89, 0.12,
      0, 0, 0, mat.iron
    );

    brace.rotation.x = 0.65;
  }

  // ------------------------------------------------------------
  // 05 — Lantern room
  // ------------------------------------------------------------

  cylinder(
    tower, 1.25, 1.38, 0.4,
    0, 15, 0,
    mat.redDark, 16, "LanternSill"
  );

  cylinder(
    tower, 1.22, 1.22, 0.09,
    0, 15.22, 0,
    mat.brass, 16
  );

  const glassGeo = new THREE.CylinderGeometry(
    1.15, 1.15, 2.15, 12, 1, true
  );

  const glass = mesh(
    tower, glassGeo, mat.glass,
    0, 16.3, 0, "LanternGlass"
  );

  glass.castShadow = false;
  glass.renderOrder = 1;

  const mullions = [];

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const [x, z] = polar(a, 1.15);

    mullions.push([
      x, 16.3, z,
      0.049, 2.2, 0.049,
      0, 0, 0
    ]);
  }

  instances(
    tower, unitPost, mat.iron,
    mullions, "LanternMullions"
  );

  ring(tower, 1.15, 0.035, 16.3, mat.iron, 12);
  ring(tower, 1.15, 0.052, 17.36, mat.iron, 12);

  // Lamp pedestal.
  post(tower, 0.19, 0.48, 0, 15.48, 0, mat.iron);

  cylinder(
    tower, 0.55, 0.35, 0.18,
    0, 15.75, 0,
    mat.brass, 20
  );

  // Stable game-facing reference.
  // Animate optic.material.emissiveIntensity if desired.
  const optic = mesh(
    tower,
    new THREE.SphereGeometry(0.59, 24, 16),
    mat.amber,
    0, 16.3, 0,
    "optic"
  );

  optic.scale.set(1, 1.15, 1);
  optic.castShadow = false;
  optic.receiveShadow = false;

  // Fresnel-inspired concentric lens ribs.
  for (let i = -2; i <= 2; i++) {
    const y = i * 0.205;
    const r = 0.615 * Math.sqrt(1 - Math.pow(y / 0.73, 2));

    const lensRing = ring(
      tower, r, 0.033, 16.3 + y, mat.amber, 32
    );

    lensRing.castShadow = false;
  }

  cylinder(
    tower, 0.28, 0.53, 0.14,
    0, 17.01, 0,
    mat.brass, 20
  );

  post(tower, 0.095, 0.34, 0, 17.23, 0, mat.iron);

  // Local light only. No shadow map allocation.
  const lamp = new THREE.PointLight(0xffb34b, 13, 10, 2);
  lamp.name = "LanternLight";
  lamp.position.set(0, 16.3, 0);
  lamp.castShadow = false;
  tower.add(lamp);

  // Procedural soft halo, generated entirely in memory.
  // Does not require bloom, canvas, DOM or image files.
  function makeHaloTexture() {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1;
        const v = ((y + 0.5) / size) * 2 - 1;
        const d = Math.sqrt(u * u + v * v);
        const alpha = Math.pow(Math.max(0, 1 - d), 2.6);
        const p = (y * size + x) * 4;

        pixels[p] = 255;
        pixels[p + 1] = 255;
        pixels[p + 2] = 255;
        pixels[p + 3] = Math.round(alpha * 255);
      }
    }

    const texture = new THREE.DataTexture(
      pixels, size, size, THREE.RGBAFormat
    );

    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    return texture;
  }

  const haloMaterial = new THREE.SpriteMaterial({
    map: makeHaloTexture(),
    color: 0xffae35,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false
  });

  const halo = new THREE.Sprite(haloMaterial);
  halo.name = "LanternHalo";
  halo.position.set(0, 16.3, 0);
  halo.scale.set(5.1, 5.1, 1);
  halo.renderOrder = 2;
  tower.add(halo);

  // Cornice and copper-painted cap.
  cylinder(
    tower, 1.37, 1.23, 0.18,
    0, 17.49, 0,
    mat.iron, 24, "LanternCornice"
  );

  cylinder(
    tower, 1.42, 1.42, 0.12,
    0, 17.64, 0,
    mat.redDark, 24
  );

  cylinder(
    tower, 0.16, 1.42, 1,
    0, 18.2, 0,
    mat.red, 24, "LanternRoof"
  );

  cylinder(
    tower, 0.09, 0.16, 0.18,
    0, 18.79, 0,
    mat.brass, 12
  );

  mesh(
    tower,
    new THREE.SphereGeometry(0.06, 10, 8),
    mat.brass,
    0, 18.94, 0,
    "Finial"
  );

  // ------------------------------------------------------------
  // 06 — Keeper cottage
  // ------------------------------------------------------------

  const cottage = group(
    "KeeperCottage", root,
    3.25, GROUND, 0.6
  );

  box(cottage, 4.05, 0.28, 3.12, 0, 0.14, 0, mat.stone);
  box(cottage, 3.8, 1.92, 2.9, 0, 1.22, 0, mat.chalk);

  // Gable walls: ridge runs along X.
  const gableShape = new THREE.Shape();

  gableShape.moveTo(-1.45, 0);
  gableShape.lineTo(1.45, 0);
  gableShape.lineTo(0, 0.98);
  gableShape.closePath();

  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: 0.09,
    bevelEnabled: false
  });

  for (const side of [-1, 1]) {
    const gable = mesh(
      cottage, gableGeo, mat.chalk,
      side * 1.81, 2.18, 0,
      "CottageGable"
    );

    gable.rotation.y = side * Math.PI / 2;
  }

  // Two pitched roof panels.
  const roofRise = 1.08;
  const roofRun = 1.68;
  const roofSlope = Math.atan2(roofRise, roofRun);
  const roofLength = Math.hypot(roofRise, roofRun);

  for (const side of [-1, 1]) {
    const panel = box(
      cottage, 4.2, 0.14, roofLength,
      0, 2.65, side * roofRun / 2,
      mat.roof, "SlateRoof"
    );

    panel.rotation.x = side * roofSlope;

    box(
      cottage, 4.22, 0.13, 0.12,
      0, 2.11, side * 1.68,
      mat.iron, "CottageGutter"
    );
  }

  box(cottage, 4.24, 0.16, 0.2, 0, 3.19, 0, mat.redDark);

  // Chimney and cap.
  box(cottage, 0.52, 1.6, 0.5, 1.13, 3.02, -0.48, mat.redDark);
  box(cottage, 0.65, 0.16, 0.62, 1.13, 3.82, -0.48, mat.stone);
  box(cottage, 0.37, 0.08, 0.36, 1.13, 3.93, -0.48, mat.shadow);

  // Front entrance.
  box(cottage, 0.94, 1.78, 0.12, 0, 1.13, 1.47, mat.timber);
  box(cottage, 0.76, 1.62, 0.1, 0, 1.08, 1.56, mat.door);
  box(cottage, 0.45, 0.38, 0.06, 0, 1.49, 1.63, mat.window);
  box(cottage, 0.08, 0.08, 0.08, 0.25, 0.94, 1.65, mat.brass);
  box(cottage, 1.22, 0.18, 0.58, 0, 0.09, 1.72, mat.stoneLight);

  function cottageWindow(x, z, angle) {
    const windowGroup = group(
      "CottageWindow", cottage, x, 1.31, z
    );

    windowGroup.rotation.y = angle;

    box(windowGroup, 0.81, 0.89, 0.11, 0, 0, 0, mat.timber);
    box(windowGroup, 0.65, 0.73, 0.07, 0, 0, 0.08, mat.window);
    box(windowGroup, 0.059, 0.76, 0.04, 0, 0, 0.14, mat.chalk);
    box(windowGroup, 0.68, 0.059, 0.04, 0, 0, 0.14, mat.chalk);
    box(windowGroup, 0.95, 0.09, 0.23, 0, -0.47, 0.06, mat.stoneLight);

    for (const side of [-1, 1]) {
      box(
        windowGroup, 0.19, 0.82, 0.09,
        side * 0.52, 0, 0.025,
        mat.door
      );
    }
  }

  cottageWindow(-1.15, 1.47, 0);
  cottageWindow(1.15, 1.47, 0);
  cottageWindow(1.91, -0.1, Math.PI / 2);
  cottageWindow(0.4, -1.47, Math.PI);

  // Downpipe.
  post(cottage, 0.055, 1.92, 1.86, 1.17, 1.56, mat.iron);

  // ------------------------------------------------------------
  // 07 — Footpaths and maritime details
  // ------------------------------------------------------------

  const details = group("IslandDetails", root);

  const paving = [];

  // Lighthouse path.
  for (let i = 0; i < 6; i++) {
    paving.push([
      -1.55 + Math.sin(i * 0.65) * 0.19,
      GROUND + 0.035,
      3.25 + i * 0.49,
      range(0.76, 1.02),
      0.075,
      0.4,
      0, range(-0.12, 0.12), 0
    ]);
  }

  // Cottage link.
  for (let i = 0; i < 8; i++) {
    const t = i / 7;

    paving.push([
      -1.05 + t * 4.3,
      GROUND + 0.035,
      3.35 - t * 0.67 + Math.sin(t * Math.PI) * 0.35,
      0.46,
      0.07,
      range(0.65, 0.82),
      0, range(-0.15, 0.15), 0
    ]);
  }

  instances(details, cube, mat.path, paving, "StoneFootpaths");

  // Rough timber fence along the exposed ridge.
  const fencePoints = [
    [-5.25, -2.35],
    [-5.7, -0.85],
    [-5.65, 0.72],
    [-5.18, 2.12],
    [-4.43, 3.35]
  ];

  for (let i = 0; i < fencePoints.length; i++) {
    const [x, z] = fencePoints[i];

    box(
      details, 0.13, 0.86, 0.13,
      x, GROUND + 0.43, z,
      mat.timber, "FencePost"
    );

    if (i === 0) continue;

    const [px, pz] = fencePoints[i - 1];
    const dx = x - px;
    const dz = z - pz;
    const length = Math.hypot(dx, dz);

    for (const h of [0.32, 0.67]) {
      const rail = box(
        details, 0.075, 0.09, length,
        (x + px) / 2,
        GROUND + h,
        (z + pz) / 2,
        mat.timber
      );

      rail.rotation.y = Math.atan2(dx, dz);
    }
  }

  // Rain barrel outside the cottage.
  const barrel = group(
    "RainBarrel", details,
    5.36, GROUND, 1.35
  );

  cylinder(barrel, 0.32, 0.32, 0.8, 0, 0.4, 0, mat.timber, 12);

  for (const y of [0.12, 0.67]) {
    ring(barrel, 0.325, 0.027, y, mat.iron, 12);
  }

  cylinder(barrel, 0.29, 0.29, 0.03, 0, 0.81, 0, mat.shadow, 12);

  // Rescue lifebuoy mounted beside the entrance.
  const buoy = group(
    "LifeRing", cottage,
    -1.5, 0.57, 1.64
  );

  mesh(
    buoy,
    new THREE.TorusGeometry(0.25, 0.072, 8, 24),
    mat.red, 0, 0, 0
  );

  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;

    const band = box(
      buoy, 0.12, 0.145, 0.15,
      Math.cos(a) * 0.25,
      Math.sin(a) * 0.25,
      0,
      mat.chalk
    );

    band.rotation.z = a;
  }

  return root;
}
