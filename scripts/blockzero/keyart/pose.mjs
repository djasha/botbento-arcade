// Freezes operators in game poses and writes them as plain GLBs in world space (metres, Y up, facing +Z when yaw = pi).
// Needs Playwright and `npx vite --port 5391`. pose.mjs <work>/glb
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const from = process.env.PLAYWRIGHT_PATH, playwright = await import(from ? pathToFileURL(path.join(from, "index.js")).href : "playwright"), { chromium } = playwright.default ?? playwright;
const out = process.argv[2], bx14 = { optic: "holo", muzzle: "standard", underbarrel: "foregrip" }; fs.mkdirSync(out, { recursive: true });
const jobs = [
  { name: "leader", look: 2, gun: "bx14", fit: bx14, studio: true, time: .9 },
  { name: "second", look: 1, gun: "osprey", fit: bx14, studio: true, time: 2.6 },
  { name: "cover", look: 3, gun: "bx14", fit: { ...bx14, muzzle: "suppressor" }, set: { ads: 1 } },
];
const browser = await chromium.launch({executablePath: process.env.CHROME}), p = await browser.newPage(); await p.goto(`http://127.0.0.1:${process.env.PORT || 5391}/?game=blockzero`);
for (const job of jobs) {
  const data = await p.evaluate(async job => {
    const THREE = await import("/@id/three"), { GLTFExporter } = await import("/@id/three/addons/exporters/GLTFExporter.js");
    const A = await import("/src/games/blockzero/assets.js"), { createOperators } = await import("/src/games/blockzero/operators.js"), { lightRig } = await import("/src/games/blockzero/world.js"), { buildGun } = await import("/src/games/blockzero/gunmodel.js"), { cleanBuild } = await import("/src/games/blockzero/weapons.js");
    await A.prepareAssets({ primary: job.gun, secondary: "m9" }); let pack = A.assets(); for (let i = 0; !pack && i < 100; i++) { await new Promise(r => setTimeout(r, 200)); pack = A.assets(); }
    if (!pack[job.gun]) await A.gunModel(job.gun);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), rig = lightRig(), studio = Boolean(job.studio);
    const lite = studio ? { ...pack, [job.gun]: undefined } : pack; // the held gun goes through the shared batch, so its matrix can be read
    const ops = createOperators({ scene, pack: lite, rig, camera, capacity: studio ? 1 : 2, bodies: 1 });
    const e = { id: 0, look: job.look, team: 1, x: 0, y: 0, z: 0, yaw: Math.PI, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: job.gun, fit: job.fit ?? { optic: "holo", muzzle: "standard", underbarrel: "foregrip" }, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100, ...job.set };
    if (studio) e.studioTime = job.time ?? 0;
    const turn = e.yaw; for (let i = 0, n = Math.round((job.time ?? 1) * 120); i < n; i++) ops.update([e], 1 / 120, i / 120, { hidden: -1, view: 1, camera });
    const shader = { uniforms: {}, vertexShader: "" }; ops.mesh.customDepthMaterial.onBeforeCompile(shader); const bones = shader.uniforms.uBones.value.image.data, mesh = ops.mesh, root = new THREE.Group();
    const v = new THREE.Vector3(), n = new THREE.Vector3(), mat = new THREE.MeshStandardMaterial();
    const slice = (batched, id, matrix, name, skin) => {
      const r = batched.getGeometryRangeAt(id), g = batched.geometry, a = g.attributes, count = r.vertexCount, P = new Float32Array(count * 3), N = new Float32Array(count * 3), U = new Float32Array(count * 2), D = new Float32Array(count * 4), I = new Uint32Array(r.indexCount), nm = matrix && new THREE.Matrix3().getNormalMatrix(matrix);
      for (let i = 0; i < count; i++) { const k = r.vertexStart + i; v.fromBufferAttribute(a.position, k); n.fromBufferAttribute(a.normal, k);
        if (skin) { const m = new Float64Array(12); for (const q of [0, 1]) { const w = a.skinWeight.getComponent(k, q), o = a.skinIndex.getComponent(k, q) * 12; for (let j = 0; j < 12; j++) m[j] += w * bones[o + j]; } const { x, y, z } = v, s = n.clone(); v.set(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]); n.set(m[0] * s.x + m[1] * s.y + m[2] * s.z, m[4] * s.x + m[5] * s.y + m[6] * s.z, m[8] * s.x + m[9] * s.y + m[10] * s.z).normalize(); }
        else { v.applyMatrix4(matrix); n.applyMatrix3(nm).normalize(); }
        v.toArray(P, i * 3); n.toArray(N, i * 3); if (a.uv) { U[i * 2] = a.uv.getX(k); U[i * 2 + 1] = a.uv.getY(k); }
        const d = skin ? a._detail : a.color; if (d) for (let j = 0; j < Math.min(4, d.itemSize); j++) D[i * 4 + j] = d.getComponent(k, j); }
      for (let i = 0; i < r.indexCount; i++) I[i] = g.index.getX(r.indexStart + i) - r.vertexStart;
      const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.BufferAttribute(P, 3)); o.setAttribute("normal", new THREE.BufferAttribute(N, 3)); o.setAttribute("uv", new THREE.BufferAttribute(U, 2)); o.setAttribute("_detail", new THREE.BufferAttribute(D, 4)); o.setIndex(new THREE.BufferAttribute(I, 1)); const out = new THREE.Mesh(o, mat); out.name = name; root.add(out);
    };
    slice(mesh, mesh.getGeometryIdAt(0), null, "body_" + job.look, true);
    const guns = ops.group.children.find(c => c.isBatchedMesh && c !== mesh), m = new THREE.Matrix4(), held = new THREE.Matrix4(), base = new THREE.Matrix4(); let parts = [];
    const src = pack.lite.getObjectByName(job.gun); src.updateMatrixWorld(true); base.copy(src.matrixWorld).invert();
    for (let i = 0; i < guns.instanceCount; i++) { if (!guns.getVisibleAt(i)) continue; const id = guns.getGeometryIdAt(i), r = guns.getGeometryRangeAt(id); guns.getMatrixAt(i, m); let uv = 0; for (let k = r.vertexStart; k < r.vertexStart + r.vertexCount; k++) uv = Math.max(uv, guns.geometry.attributes.uv.getX(k)); parts.push([i, id, r.vertexCount, +uv.toFixed(2)]);
      if (uv > 0) slice(guns, id, m.clone(), "glove", false); else if (r.vertexCount === src.geometry.attributes.position.count) held.copy(m).multiply(base); }
    const gun = buildGun(pack, job.gun, cleanBuild(job.gun, e.fit), { camo: job.camo ?? "factory" }); gun.root.applyMatrix4(held); gun.root.updateMatrixWorld(true);
    gun.root.traverse(o => { if (!o.isMesh || !o.visible || o.material.isShaderMaterial) return; for (let q = o; q; q = q.parent) if (!q.visible) return; const g = o.geometry, a = g.attributes, P = new Float32Array(a.position.count * 3), N = P.slice(), U = new Float32Array(a.position.count * 2), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld); for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); n.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize().toArray(N, i * 3); if (a.uv) { U[i * 2] = a.uv.getX(i); U[i * 2 + 1] = a.uv.getY(i); if (o.material.map) { const t = new THREE.Vector2(U[i * 2], U[i * 2 + 1]).applyMatrix3(o.material.map.matrix); U[i * 2] = t.x; U[i * 2 + 1] = t.y; } } }
      const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.BufferAttribute(P, 3)); b.setAttribute("normal", new THREE.BufferAttribute(N, 3)); b.setAttribute("uv", new THREE.BufferAttribute(U, 2)); b.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1)); const x = new THREE.Mesh(b, mat); x.name = "gun_" + (o.name || o.parent.name) + "_" + (o.material.map?.image?.width ?? 0); root.add(x); });
    const muzzle = ops.muzzle(0, new THREE.Vector3()); const bin = await new GLTFExporter().parseAsync(root, { binary: true }); const u8 = new Uint8Array(bin); let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); ops.dispose();
    return { glb: btoa(s), parts, muzzle: muzzle?.toArray(), names: root.children.map(c => c.name + ":" + c.geometry.index.count / 3) };
  }, job);
  fs.writeFileSync(`${out}/${job.name}.glb`, Buffer.from(data.glb, "base64")); console.log(job.name, JSON.stringify(data.parts), data.names.join(" "), data.muzzle);
}
await browser.close();
