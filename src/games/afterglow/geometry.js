import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Pack each rigid joint or block of architecture into a single indexed mesh.
// Only local, unuploaded primitives live in the cache. The output has no
// materials, textures or buffers shared between games or exported assets.
const cube = new THREE.BoxGeometry();
const plane = new THREE.PlaneGeometry();
const round = new RoundedBoxGeometry(1, 1, 1, 1, 0.22);
const ball = new THREE.SphereGeometry(0.5, 12, 8);
const cylinders = new Map();
const angles = new THREE.Euler();
const position = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const scale = new THREE.Vector3();
const vector = new THREE.Vector3();
const normal = new THREE.Matrix3();
const tint = new THREE.Color();
const up = new THREE.Vector3(0, 1, 0);

export class Parts {
  constructor() {
    this.pieces = [];
    this.vertices = 0;
    this.indices = 0;
  }

  add(shape, x, y, z, w, h, depth, color, rx = 0, ry = 0, rz = 0) {
    position.set(x, y, z);
    scale.set(w, h, depth);
    if (rx?.isQuaternion) rotation.copy(rx);
    else rotation.setFromEuler(angles.set(rx, ry, rz, "YXZ"));
    const transform = new THREE.Matrix4().compose(position, rotation, scale);
    this.pieces.push({ shape, color, transform });
    this.vertices += shape.attributes.position.count;
    this.indices += shape.index?.count ?? shape.attributes.position.count;
  }

  box(...args) {
    this.add(cube, ...args);
  }
  deck(x, y, z, w, d, color) {
    this.add(plane, x, y, z, w, d, 1, color, -Math.PI / 2);
  }
  windowX(x, y, z, h, w, side, color) {
    this.add(plane, x, y, z, w, h, 1, color, 0, (side * Math.PI) / 2);
  }
  windowZ(x, y, z, w, h, color) {
    this.add(plane, x, y, z, w, h, 1, color);
  }
  soft(...args) {
    this.add(round, ...args);
  }
  oval(...args) {
    this.add(ball, ...args);
  }
  column(x, y, z, base, top, height, color, segments = 10, rx = 0, ry = 0, rz = 0) {
    const key = segments + "/" + top / base;
    if (!cylinders.has(key)) cylinders.set(key, new THREE.CylinderGeometry(top / base, 1, 1, segments));
    this.add(cylinders.get(key), x, y, z, base, height, base, color, rx, ry, rz);
  }

  bar(a, b, width, depth, color) {
    vector.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = vector.length();
    rotation.setFromUnitVectors(up, vector.normalize());
    this.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, width, length, depth, color, rotation);
  }

  mesh(material, name) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(3 * this.vertices);
    const normals = new Float32Array(3 * this.vertices);
    const colors = new Float32Array(3 * this.vertices);
    const indices = new (this.vertices > 65535 ? Uint32Array : Uint16Array)(this.indices);
    let start = 0,
      cursor = 0;
    for (const { shape, color, transform } of this.pieces) {
      const attributes = shape.attributes;
      normal.getNormalMatrix(transform);
      tint.set(color);
      for (let i = 0; i < attributes.position.count; i++) {
        const offset = (i + start) * 3;
        vector.fromBufferAttribute(attributes.position, i).applyMatrix4(transform).toArray(positions, offset);
        vector.fromBufferAttribute(attributes.normal, i).applyNormalMatrix(normal).toArray(normals, offset);
        tint.toArray(colors, offset);
      }
      if (shape.index) {
        for (const value of shape.index.array) indices[cursor++] = start + value;
      } else {
        for (let i = 0; i < attributes.position.count; i++) indices[cursor++] = start + i;
      }
      start += attributes.position.count;
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}
