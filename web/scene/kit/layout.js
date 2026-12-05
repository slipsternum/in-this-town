// Layout: compose a street or open space from a short description. `bands` lays strips along x, stacked
// in z (road, kerb, footpath, verge, cycle path, shared path, open drain, hedge, shrubs), each with optional
// repeated items (trees, lamps, bollards). The KitScene collects what people can use (walkable rectangles,
// seats, lean spots, kerb edges, shelters) in world space, and merges static geometry per material.
import * as THREE from '../../vendor/three/build/three.module.js';
import { mergeGeometries } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';
import * as GR from './ground.js';
import * as PL from './plants.js';
import * as FU from './furniture.js';

export class KitScene {
  constructor() {
    this.root = new THREE.Group();
    this.walk = []; // {x0, z0, x1, z1, y, soft}
    this.seats = []; this.leans = []; this.kerbs = []; this.shelters = []; this.keep = []; this.benches = [];
  }
  place(obj, x, z, yaw = 0, y = 0) {
    obj.position.set(x, y, z); obj.rotation.y = yaw; this.root.add(obj); obj.updateMatrixWorld(true);
    const u = obj.userData, c = Math.cos(yaw), s = Math.sin(yaw), W = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
    if (u.seats) for (const st of u.seats) { const [wx, wz] = W(st.x, st.z); this.seats.push({ x: wx, z: wz, yaw: yaw + st.yaw, h: st.h + y }); }
    if (u.seatInfo) { const [bx, bz] = u.benchAt ? W(u.benchAt[0], u.benchAt[1]) : [x, z]; this.benches.push({ x: bx, z: bz, yaw, ...u.seatInfo, y }); }
    if (u.lean) for (const l of u.lean) { const [wx, wz] = W(l.x, l.z); this.leans.push({ x: wx, z: wz, yaw: yaw + l.yaw, railH: l.railH + y, railD: l.railD }); }
    if (u.shelter) { const [a, b, cc, d] = u.shelter, p = [W(a, b), W(cc, d)]; this.shelters.push({ x0: Math.min(p[0][0], p[1][0]), z0: Math.min(p[0][1], p[1][1]), x1: Math.max(p[0][0], p[1][0]), z1: Math.max(p[0][1], p[1][1]), y }); }
    if (u.columns) for (const [cx, cz] of u.columns) { const [wx, wz] = W(cx, cz); this.keep.push([wx, wz, 0.45]); }
    if (u.keep) this.keep.push([x, z, u.keep]);
    if (u.trunkR) this.keep.push([x, z, u.trunkR + 0.35]);
    if (u.keepLine) { const [a, b, cc, d] = u.keepLine; const p0 = W(a, b), p1 = W(cc, d), n = Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 0.4); for (let i = 0; i <= n; i++) this.keep.push([p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n, 0.32]); }
    if (u.size && u.seatInfo) { const [L, D] = u.size; for (let t = -L / 2; t <= L / 2; t += 0.4) { const [wx, wz] = W(t, 0); this.keep.push([wx, wz, D / 2 + 0.25]); } }
    return obj;
  }
  // free spot test for placing a person
  free(x, z, r = 0.38) { return this.keep.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr + r * 0.5); }
  surfaceAt(x, z) { let best = null; for (const w of this.walk) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && (!best || w.y > best.y)) best = w; return best; }

  // Bands along x from x0 to x1, starting at z0 and stacking towards +z.
  bands(x0, x1, z0, list) {
    const L = x1 - x0; let z = z0, prev = null;
    for (const b of list) {
      const w = b.w ?? 0;
      if (b.kind === 'road') {
        this.place(GR.road(L, w, b), x0, z);
        if (b.crossing) this.place(GR.crossing(w, b.crossing.x - x0, b.crossing.w ?? 4, b.crossing), x0, z);
        this.road = { x0, x1, z0: z, z1: z + w };
      } else if (b.kind === 'kerb') {
        // a kerb on the boundary: road face towards the road band (before or after this one)
        const roadBefore = prev && prev.kind === 'road', gaps = (b.gaps || []).slice().sort((a, c) => a[0] - c[0]);
        let xs = x0;
        for (const [gx, gw] of [...gaps, [x1, 0]]) {
          if (gx - gw / 2 > xs) { const k = GR.kerb(gx - gw / 2 - xs, b); roadBefore ? this.place(k, xs, z) : this.place(k, gx - gw / 2, z, Math.PI); }
          if (gw) { const dk = GR.dropKerb(gw - 1.8, { ...b, depth: b.rampDepth }); roadBefore ? this.place(dk, gx - gw / 2, z) : this.place(dk, gx + gw / 2, z, Math.PI); }
          xs = gx + gw / 2;
        }
        // people wait about 0.5 m behind the kerb face, facing the road
        this.kerbs.push({ x0, x1, z: roadBefore ? z + 0.5 : z - 0.5, yaw: roadBefore ? Math.PI : 0, gaps });
        z += 0; prev = b; continue;
      } else if (b.kind === 'footpath') {
        const gaps = b.rampGaps || [];
        if (!gaps.length) this.place(GR.paving(L, w, b), x0, z);
        else { // leave holes for the kerb ramps (they carry their own surface)
          let xs = x0; const d = b.rampDepth ?? GR.FOOT_H * 12, rampAtStart = b.rampSide !== 'far';
          for (const [gx, gw] of [...gaps, [x1, 0]]) {
            if (gx - gw / 2 > xs) this.place(GR.paving(gx - gw / 2 - xs, w, b), xs, z);
            if (gw) this.place(GR.paving(gw, w - d, b), gx - gw / 2, rampAtStart ? z + d : z);
            xs = gx + gw / 2;
          }
        }
        this.walk.push({ x0, z0: z, x1, z1: z + w, y: GR.FOOT_H, kind: 'footpath' });
      } else if (b.kind === 'verge') {
        this.place(GR.verge(L, w, b), x0, z); this.walk.push({ x0, z0: z + 0.2, x1, z1: z + w - 0.2, y: GR.FOOT_H - 0.02, soft: true, kind: 'verge' });
      } else if (b.kind === 'cycle') {
        this.place(GR.cyclePath(L, w, b), x0, z);
      } else if (b.kind === 'shared') {
        this.place(GR.sharedPath(L, w, b), x0, z); this.walk.push({ x0, z0: z + 0.2, x1, z1: z + w - 0.2, y: b.h ?? 0.05, kind: 'shared' });
      } else if (b.kind === 'drain') {
        const d = GR.openDrain(L, b); this.place(d, x0, z);
        if (b.railing) { const r = FU.railing(L, b.railing); this.place(r, x0, z + w + 0.05, 0, GR.FOOT_H); }
        for (let x = x0; x <= x1; x += 0.4) this.keep.push([x, z + w / 2, w / 2 + 0.1]);
      } else if (b.kind === 'hedge') {
        this.place(PL.hedge(L, { h: b.h, w, seed: b.seed }), x0, z, 0, GR.FOOT_H - 0.02);
        for (let x = x0; x <= x1; x += 0.4) this.keep.push([x, z + w / 2, w / 2 + 0.15]);
      } else if (b.kind === 'shrubs') {
        this.place(GR.verge(L, w, b), x0, z); this.place(PL.shrubs(L, w, { y: GR.FOOT_H, seed: b.seed }), x0, z);
        for (let x = x0; x <= x1; x += 0.4) this.keep.push([x, z + w / 2, w / 2 + 0.1]);
      }
      // repeated items in this band: {fn, every, offset, at (0..1 across the band), yaw, skip: [[x, r]]}
      for (const it of b.items || []) {
        for (let x = x0 + (it.offset ?? it.every / 2); x < x1; x += it.every) {
          if ((it.skip || []).some(([sx, sr]) => Math.abs(x - sx) < sr)) continue;
          this.place(it.fn(x), x, z + w * (it.at ?? 0.5), it.yaw ?? 0, it.y ?? (b.kind === 'road' ? 0 : GR.FOOT_H - (b.kind === 'verge' ? 0.025 : 0)));
        }
      }
      z += w; prev = b;
    }
    return z;
  }

  // Merge static geometry per material (and shadow casting), so the kit costs one draw call per material.
  merge() {
    this.root.updateMatrixWorld(true);
    const buckets = new Map();
    this.root.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material, key = mat.uuid + (o.castShadow ? 'c' : 'r');
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (mat.vertexColors && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      if (!mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
      if (!buckets.has(key)) buckets.set(key, { mat, cast: o.castShadow, geos: [] });
      buckets.get(key).geos.push(g);
    });
    const out = new THREE.Group();
    let tris = 0;
    for (const { mat, cast, geos } of buckets.values()) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = cast; m.receiveShadow = true; out.add(m);
      tris += m.geometry.attributes.position.count / 3;
    }
    out.userData = { meshes: out.children.length, triangles: tris };
    this.merged = out;
    return out;
  }
}
