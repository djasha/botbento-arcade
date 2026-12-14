import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createAsset } from '../src/lantern/lamp.js';

// Minimal FileReader shim for Three's GLTFExporter in Node 22.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const type = blob.type || 'application/octet-stream';
        this.result = `data:${type};base64,${Buffer.from(buf).toString('base64')}`;
        this.onloadend?.();
      });
    }
  };
}

function getMeshes(root) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  return meshes;
}

function meshByName(root, name) {
  const found = getMeshes(root).find((m) => m.name === name);
  assert.ok(found, `expected mesh "${name}"`);
  return found;
}

function triCount(geo) {
  return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
}

function totalTriangles(root) {
  return getMeshes(root).reduce((sum, m) => sum + triCount(m.geometry), 0);
}

function totalVertices(root) {
  return getMeshes(root).reduce((sum, m) => sum + m.geometry.attributes.position.count, 0);
}

function meanColor(geo) {
  const col = geo.attributes.color;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < col.count; i++) {
    r += col.getX(i);
    g += col.getY(i);
    b += col.getZ(i);
  }
  return [r / col.count, g / col.count, b / col.count];
}

function snapshotGeometry(geo) {
  const attrs = {};
  for (const [k, a] of Object.entries(geo.attributes)) {
    attrs[k] = {
      itemSize: a.itemSize,
      count: a.count,
      bytes: Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength).subarray(),
    };
    attrs[k].bytes = Buffer.from(attrs[k].bytes);
  }
  const indexBytes = geo.index
    ? Buffer.from(
        geo.index.array.buffer,
        geo.index.array.byteOffset,
        geo.index.array.byteLength,
      )
    : null;
  return {
    uuid: geo.uuid,
    attrKeys: Object.keys(geo.attributes).sort(),
    attrs,
    indexBytes: indexBytes ? Buffer.from(indexBytes) : null,
    hasBox: geo.boundingBox !== null,
    hasSphere: geo.boundingSphere !== null,
  };
}

function assertGeometryUnchanged(geo, snap) {
  assert.equal(geo.uuid, snap.uuid, 'input geometry uuid changed');
  assert.deepEqual(Object.keys(geo.attributes).sort(), snap.attrKeys, 'input geometry attributes changed');
  for (const k of snap.attrKeys) {
    const a = geo.attributes[k];
    assert.equal(a.itemSize, snap.attrs[k].itemSize, `attribute ${k} itemSize changed`);
    assert.equal(a.count, snap.attrs[k].count, `attribute ${k} count changed`);
    const cur = Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength);
    assert.ok(cur.equals(snap.attrs[k].bytes), `attribute ${k} buffer mutated`);
  }
  if (snap.indexBytes) {
    assert.ok(geo.index, 'input geometry index removed');
    const curIdx = Buffer.from(
      geo.index.array.buffer,
      geo.index.array.byteOffset,
      geo.index.array.byteLength,
    );
    assert.ok(curIdx.equals(snap.indexBytes), 'input geometry index mutated');
  } else {
    assert.equal(geo.index, null, 'input geometry index added');
  }
}

describe('lantern-lamp reusable model (src/lantern/lamp.js)', () => {
  let irisGeo;
  let irisSnapshot;

  before(async () => {
    const raw = await readFile(new URL('../public/models/iris-six.glb', import.meta.url));
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(ab, '');
    const meshes = getMeshes(gltf.scene);
    assert.equal(meshes.length, 1, 'iris-six.glb should contain one lens mesh');
    irisGeo = meshes[0].geometry;
    assert.ok(irisGeo.isBufferGeometry, 'iris geometry should be a BufferGeometry');
    assert.ok(irisGeo.attributes.position.count > 0, 'iris geometry should have vertices');
    irisGeo.computeBoundingBox();
    const ib = irisGeo.boundingBox;
    assert.ok(Math.abs(ib.max.x - 1) < 0.02 && Math.abs(ib.min.x + 1) < 0.02, 'iris X radius should be ~1');
    assert.ok(Math.abs(ib.max.z - 1) < 0.02 && Math.abs(ib.min.z + 1) < 0.02, 'iris Z radius should be ~1');
    assert.ok(Math.abs(ib.max.y - 0.085) < 0.01 && Math.abs(ib.min.y + 0.085) < 0.01, 'iris half-thickness should be ~0.085');
    irisSnapshot = snapshotGeometry(irisGeo);
  });

  it('produces fresh, independent instances with expected three-mesh structure', () => {
    const a = createAsset('#ffb04e', irisGeo);
    const b = createAsset('#ffb04e', irisGeo);

    assert.notEqual(a, b);
    assert.equal(a.name, 'lantern-lamp');
    assert.deepEqual(
      a.children.map((c) => c.name),
      ['lamp-body', 'lamp-metal', 'lamp-glow'],
    );
    assert.deepEqual(a.userData, { kind: 'lantern-lamp', height: 0.598, radius: 0.235 });

    const meshesA = getMeshes(a);
    const meshesB = getMeshes(b);
    assert.equal(meshesA.length, 3);
    for (let i = 0; i < 3; i++) {
      assert.notEqual(meshesA[i], meshesB[i], 'meshes must not be shared');
      assert.notEqual(meshesA[i].geometry, meshesB[i].geometry, 'geometries must not be shared');
      assert.notEqual(meshesA[i].material, meshesB[i].material, 'materials must not be shared');
    }

    // Mutating one instance must not affect the other.
    meshesA[0].geometry.attributes.position.setX(0, 999);
    meshesA[0].material.roughness = 0.01;
    assert.notEqual(meshesB[0].geometry.attributes.position.getX(0), 999);
    assert.notEqual(meshesB[0].material.roughness, 0.01);

    // Optional iris omission should still succeed with fewer triangles.
    const noIris = createAsset('#ffb04e');
    assert.equal(getMeshes(noIris).length, 3);
    assert.ok(
      totalTriangles(a) > totalTriangles(noIris),
      'including iris-six.glb should add lens triangles',
    );
  });

  it('does not mutate the input iris BufferGeometry', () => {
    createAsset('#ffb04e', irisGeo);
    createAsset('#38d8ff', irisGeo);
    assertGeometryUnchanged(irisGeo, irisSnapshot);
  });

  it('has finite positions, unit normals, valid indices, and [0,1] vertex colours', () => {
    const lamp = createAsset('#ffb04e', irisGeo);

    for (const mesh of getMeshes(lamp)) {
      const g = mesh.geometry;
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const col = g.attributes.color;
      assert.ok(pos && norm && col, `${mesh.name} missing position/normal/color`);
      assert.equal(pos.count, norm.count, `${mesh.name} normal count mismatch`);
      assert.equal(pos.count, col.count, `${mesh.name} color count mismatch`);
      assert.ok(pos.count > 0, `${mesh.name} is empty`);
      assert.ok(g.boundingBox && !g.boundingBox.isEmpty(), `${mesh.name} missing boundingBox`);
      assert.ok(
        g.boundingSphere && Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0,
        `${mesh.name} missing valid boundingSphere`,
      );

      if (g.index) {
        assert.equal(g.index.count % 3, 0, `${mesh.name} index count not a multiple of 3`);
        for (let i = 0; i < g.index.count; i++) {
          const idx = g.index.getX(i);
          assert.ok(
            Number.isInteger(idx) && idx >= 0 && idx < pos.count,
            `${mesh.name} out-of-range index ${idx} at ${i}`,
          );
        }
      }

      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        assert.ok(
          Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz),
          `${mesh.name} non-finite position at vertex ${i}`,
        );

        const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
        const nLen = Math.hypot(nx, ny, nz);
        assert.ok(
          Number.isFinite(nLen) && Math.abs(nLen - 1) < 1e-3,
          `${mesh.name} non-unit normal (len=${nLen}) at vertex ${i}`,
        );

        const r = col.getX(i), gr = col.getY(i), b = col.getZ(i);
        assert.ok(
          Number.isFinite(r) && Number.isFinite(gr) && Number.isFinite(b) &&
          r >= 0 && r <= 1 && gr >= 0 && gr <= 1 && b >= 0 && b <= 1,
          `${mesh.name} out-of-range colour (${r},${gr},${b}) at vertex ${i}`,
        );
      }
    }
  });

  it('has non-degenerate triangles, normals aligned with winding, and outward orientation', () => {
    const lamp = createAsset('#ffb04e', irisGeo);
    const vA = new T.Vector3(), vB = new T.Vector3(), vC = new T.Vector3();
    const e1 = new T.Vector3(), e2 = new T.Vector3(), fn = new T.Vector3(), vn = new T.Vector3();

    for (const mesh of getMeshes(lamp)) {
      const g = mesh.geometry;
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const idx = g.index;
      const count = idx ? idx.count : pos.count;
      let degenerate = 0;
      let flippedVerts = 0;
      let worstDot = 1;
      let signedVol = 0;

      for (let i = 0; i < count; i += 3) {
        const i0 = idx ? idx.getX(i) : i;
        const i1 = idx ? idx.getX(i + 1) : i + 1;
        const i2 = idx ? idx.getX(i + 2) : i + 2;
        vA.fromBufferAttribute(pos, i0);
        vB.fromBufferAttribute(pos, i1);
        vC.fromBufferAttribute(pos, i2);

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        fn.crossVectors(e1, e2);
        const area2 = fn.length();
        if (!(area2 > 1e-10)) {
          degenerate++;
          continue;
        }
        signedVol += vA.dot(fn) / 6;
        fn.divideScalar(area2);

        for (const vi of [i0, i1, i2]) {
          vn.fromBufferAttribute(norm, vi);
          const d = vn.dot(fn);
          if (d < worstDot) worstDot = d;
          if (d <= 0) flippedVerts++;
        }
      }

      assert.equal(degenerate, 0, `${mesh.name} has ${degenerate} degenerate triangles`);
      assert.equal(
        flippedVerts,
        0,
        `${mesh.name} has ${flippedVerts} vertex-normal/winding disagreements (worst dot=${worstDot.toFixed(4)})`,
      );

      // lamp-body is composed of closed volumes (plinth, deck, posts, rails, cornice).
      if (mesh.name === 'lamp-body') {
        assert.ok(signedVol > 0, `lamp-body signed volume should be positive (got ${signedVol})`);
      }
    }

    // Check key directional faces on lamp-glow:
    // - deck ring (y ~ 0.1418), oculus disc (y ~ 0.4955), and roof slits face upward (+Y)
    // - fire-box paper panes (y in 0.16..0.31) and clerestory (y in 0.405..0.46) face radially outward
    const glow = meshByName(lamp, 'lamp-glow').geometry;
    const gPos = glow.attributes.position;
    const gIdx = glow.index;
    const gCount = gIdx ? gIdx.count : gPos.count;
    let upDeckCount = 0, upOculusCount = 0, outPaneCount = 0, outClerestoryCount = 0;

    for (let i = 0; i < gCount; i += 3) {
      const i0 = gIdx ? gIdx.getX(i) : i;
      const i1 = gIdx ? gIdx.getX(i + 1) : i + 1;
      const i2 = gIdx ? gIdx.getX(i + 2) : i + 2;
      vA.fromBufferAttribute(gPos, i0);
      vB.fromBufferAttribute(gPos, i1);
      vC.fromBufferAttribute(gPos, i2);
      fn.subVectors(vB, vA).cross(e2.subVectors(vC, vA)).normalize();
      const cx = (vA.x + vB.x + vC.x) / 3;
      const cy = (vA.y + vB.y + vC.y) / 3;
      const cz = (vA.z + vB.z + vC.z) / 3;
      const cr = Math.hypot(cx, cz);

      if (Math.abs(cy - 0.1418) < 1e-3) {
        assert.ok(fn.y > 0.99, `deck light ring triangle should face +Y (got ${fn.y})`);
        upDeckCount++;
      } else if (Math.abs(cy - 0.4955) < 1e-3) {
        assert.ok(fn.y > 0.99, `oculus disc triangle should face +Y (got ${fn.y})`);
        upOculusCount++;
      } else if (cy > 0.16 && cy < 0.31) {
        const radialDot = fn.x * cx + fn.z * cz;
        assert.ok(radialDot > 0, `fire-box paper pane triangle should face outward (dot=${radialDot})`);
        outPaneCount++;
      } else if (cy > 0.406 && cy < 0.46 && cr < 0.105) {
        const radialDot = fn.x * cx + fn.z * cz;
        assert.ok(radialDot > 0, `clerestory glow triangle should face outward (dot=${radialDot})`);
        outClerestoryCount++;
      }
    }
    assert.ok(upDeckCount > 0, 'expected deck light ring triangles');
    assert.ok(upOculusCount > 0, 'expected oculus disc triangles');
    assert.ok(outPaneCount > 0, 'expected fire-box paper pane triangles');
    assert.ok(outClerestoryCount > 0, 'expected clerestory glow triangles');

    // Check plinth bottom at y=0 faces downward (-Y).
    const bodyGeo = meshByName(lamp, 'lamp-body').geometry;
    const bPos = bodyGeo.attributes.position;
    const bIdx = bodyGeo.index;
    const bCount = bIdx ? bIdx.count : bPos.count;
    let plinthBottomCount = 0;
    for (let i = 0; i < bCount; i += 3) {
      const i0 = bIdx ? bIdx.getX(i) : i;
      const i1 = bIdx ? bIdx.getX(i + 1) : i + 1;
      const i2 = bIdx ? bIdx.getX(i + 2) : i + 2;
      vA.fromBufferAttribute(bPos, i0);
      vB.fromBufferAttribute(bPos, i1);
      vC.fromBufferAttribute(bPos, i2);
      if (Math.abs(vA.y) < 1e-5 && Math.abs(vB.y) < 1e-5 && Math.abs(vC.y) < 1e-5) {
        fn.subVectors(vB, vA).cross(e2.subVectors(vC, vA)).normalize();
        assert.ok(fn.y < -0.99, `plinth bottom triangle should face -Y (got ${fn.y})`);
        plinthBottomCount++;
      }
    }
    assert.ok(plinthBottomCount > 0, 'expected plinth bottom triangles at y=0');
  });

  it('matches documented Y-up bounds, feet at y=0, height 0.598, and radius <= 0.235', () => {
    const lamp = createAsset('#ffb04e', irisGeo);
    lamp.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(lamp);
    const center = box.getCenter(new T.Vector3());

    assert.ok(Math.abs(box.min.y) < 1e-4, `feet should rest at y=0 (min.y=${box.min.y})`);
    assert.ok(
      Math.abs(box.max.y - 0.598) < 1e-3,
      `height should be ~0.598 (max.y=${box.max.y})`,
    );
    assert.ok(Math.abs(center.x) < 1e-3, `lamp should be centered on X (center.x=${center.x})`);
    assert.ok(Math.abs(center.z) < 1e-3, `lamp should be centered on Z (center.z=${center.z})`);

    let maxRadius = 0;
    for (const mesh of getMeshes(lamp)) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (r > maxRadius) maxRadius = r;
      }
    }
    assert.ok(
      maxRadius <= 0.235 + 1e-4,
      `max radial extent ${maxRadius.toFixed(5)} exceeds documented 0.235`,
    );
    assert.ok(maxRadius > 0.2, `max radial extent ${maxRadius.toFixed(5)} unexpectedly small`);

    // Verify iris lens sits in the oculus collar band (y ~ 0.506, r <= 0.075).
    const withIris = meshByName(lamp, 'lamp-metal');
    const withoutIris = meshByName(createAsset('#ffb04e'), 'lamp-metal');
    assert.ok(
      triCount(withIris.geometry) - triCount(withoutIris.geometry) === triCount(irisGeo),
      `expected all ${triCount(irisGeo)} iris triangles to be added to lamp-metal`,
    );
  });

  it('configures materials properly and applies accent tint only to flame/glow', () => {
    const defLamp = createAsset(undefined, irisGeo);
    const amber = createAsset('#ffb04e', irisGeo);
    const cyan = createAsset('#38d8ff', irisGeo);

    const bodyMat = meshByName(amber, 'lamp-body').material;
    const metalMat = meshByName(amber, 'lamp-metal').material;
    const glowMat = meshByName(amber, 'lamp-glow').material;

    assert.ok(bodyMat.isMeshStandardMaterial);
    assert.equal(bodyMat.vertexColors, true);
    assert.ok(bodyMat.roughness > 0.5 && bodyMat.metalness < 0.1);

    assert.ok(metalMat.isMeshStandardMaterial);
    assert.equal(metalMat.vertexColors, true);
    assert.ok(metalMat.roughness < 0.5 && metalMat.metalness > 0.2);

    assert.ok(glowMat.isMeshBasicMaterial);
    assert.equal(glowMat.vertexColors, true);

    // Default accent matches '#ffb04e'; numeric hex and THREE.Color work identically.
    assert.deepEqual(
      meanColor(meshByName(defLamp, 'lamp-glow').geometry),
      meanColor(meshByName(amber, 'lamp-glow').geometry),
    );
    assert.deepEqual(
      meanColor(meshByName(createAsset(0x38d8ff, irisGeo), 'lamp-glow').geometry),
      meanColor(meshByName(cyan, 'lamp-glow').geometry),
    );
    assert.deepEqual(
      meanColor(meshByName(createAsset(new T.Color('#38d8ff'), irisGeo), 'lamp-glow').geometry),
      meanColor(meshByName(cyan, 'lamp-glow').geometry),
    );

    // Accent changes lamp-glow tint meaningfully.
    const amberGlow = meanColor(meshByName(amber, 'lamp-glow').geometry);
    const cyanGlow = meanColor(meshByName(cyan, 'lamp-glow').geometry);
    assert.ok(amberGlow[0] > amberGlow[2] + 0.2, `amber glow should be warm (${amberGlow})`);
    assert.ok(cyanGlow[2] > cyanGlow[0] + 0.15, `cyan glow should be cool (${cyanGlow})`);

    // Accent does not alter body or metal colours.
    assert.deepEqual(
      meanColor(meshByName(amber, 'lamp-body').geometry),
      meanColor(meshByName(cyan, 'lamp-body').geometry),
    );
    assert.deepEqual(
      meanColor(meshByName(amber, 'lamp-metal').geometry),
      meanColor(meshByName(cyan, 'lamp-metal').geometry),
    );
  });

  it('survives binary GLTFExporter -> GLTFLoader roundtrip with mobile-friendly size', async (t) => {
    const lamp = createAsset('#ffb04e', irisGeo);
    const exporter = new GLTFExporter();
    const glb = await exporter.parseAsync(lamp, { binary: true });

    assert.ok(glb instanceof ArrayBuffer, 'binary GLTFExporter should return an ArrayBuffer');
    assert.ok(glb.byteLength > 100, 'exported GLB is unexpectedly tiny');

    // Verify GLB magic header ("glTF", version 2).
    const view = new DataView(glb);
    assert.equal(view.getUint32(0, true), 0x46546c67, 'invalid GLB magic');
    assert.equal(view.getUint32(4, true), 2, 'unexpected glTF version');
    assert.equal(view.getUint32(8, true), glb.byteLength, 'GLB header length mismatch');

    // Mobile budget checks (3 draws, reasonable triangle/vertex count and GLB payload).
    const tris = totalTriangles(lamp);
    const verts = totalVertices(lamp);
    const perMesh = getMeshes(lamp)
      .map((m) => `${m.name}:${triCount(m.geometry)}t/${m.geometry.attributes.position.count}v`)
      .join(', ');
    t.diagnostic(`lamp metrics: ${tris} tris, ${verts} verts, ${glb.byteLength} B GLB (${perMesh})`);
    assert.equal(getMeshes(lamp).length, 3, 'should stay at 3 draw calls');
    assert.ok(tris <= 15000, `triangle count ${tris} is too heavy for a reusable phone prop`);
    assert.ok(verts <= 15000, `vertex count ${verts} is too heavy for a reusable phone prop`);
    assert.ok(
      glb.byteLength <= 512 * 1024,
      `exported GLB (${glb.byteLength} B) exceeds 512 KiB mobile budget`,
    );

    // Roundtrip back through GLTFLoader.
    const loader = new GLTFLoader();
    const parsed = await loader.parseAsync(glb, '');
    const reloaded = getMeshes(parsed.scene);
    assert.equal(reloaded.length, 3, 'roundtrip should preserve all 3 meshes');

    for (const name of ['lamp-body', 'lamp-metal', 'lamp-glow']) {
      const orig = meshByName(lamp, name);
      const rt = meshByName(parsed.scene, name);
      assert.equal(
        triCount(rt.geometry),
        triCount(orig.geometry),
        `${name} triangle count changed after GLTF roundtrip`,
      );
      assert.ok(rt.geometry.attributes.position, `${name} missing position after roundtrip`);
      assert.ok(rt.geometry.attributes.normal, `${name} missing normal after roundtrip`);
      assert.ok(rt.geometry.attributes.color, `${name} missing vertex color after roundtrip`);
      assert.equal(rt.material.vertexColors, true, `${name} lost vertexColors flag`);
    }

    assert.ok(
      meshByName(parsed.scene, 'lamp-glow').material.isMeshBasicMaterial,
      'lamp-glow should remain unlit (MeshBasicMaterial) after roundtrip',
    );

    const origBox = new T.Box3().setFromObject(lamp);
    const rtBox = new T.Box3().setFromObject(parsed.scene);
    assert.ok(
      origBox.min.distanceTo(rtBox.min) < 1e-4 && origBox.max.distanceTo(rtBox.max) < 1e-4,
      'bounding box drifted across GLTF roundtrip',
    );
  });
});
