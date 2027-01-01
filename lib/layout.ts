import type { Edge } from "./okf";

export type Point = { x: number; y: number };
export type Point3 = Point & { z: number };

const AXES = ["x", "y", "z"] as const;

/**
 * 乱数を使わない簡易な3次元の力学レイアウト。同じ入力なら常に同じ配置になる。
 * 結果は原点を中心とする半径 1 の球に収まる
 */
export function layoutGraph(ids: string[], edges: Edge[]): Record<string, Point3> {
  const n = ids.length;
  const at = new Map(ids.map((id, i) => [id, i]));
  // 球面上にほぼ等間隔に並べた状態から始める
  const pos: Point3[] = ids.map((_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return { x: r * Math.cos(angle), y, z: r * Math.sin(angle) };
  });
  const k = 1.6 / Math.cbrt(Math.max(n, 1));
  // つながりの多い文書どうしが中央に固まると名前を置けないので、引き合う力を弱める
  const degree = new Map<string, number>();
  for (const e of edges) {
    for (const id of [e.from, e.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
  }
  const pulls = edges.map((e) => ({
    from: at.get(e.from)!,
    to: at.get(e.to)!,
    weight: 1 / Math.sqrt(Math.min(degree.get(e.from)!, degree.get(e.to)!)),
  }));
  const steps = 300;
  for (let s = 0; s < steps; s++) {
    const force = pos.map((p) => ({
      x: -p.x * k,
      y: -p.y * k,
      z: -p.z * k,
    }));
    const push = (a: number, b: number, f: (d: number) => number) => {
      // 文書数の2乗に比例して呼ばれるため、配列を作らずに計算する
      const p = pos[a];
      const q = pos[b];
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      const dz = p.z - q.z;
      const d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 0.01);
      const m = f(d) / d;
      const fa = force[a];
      const fb = force[b];
      fa.x += dx * m;
      fa.y += dy * m;
      fa.z += dz * m;
      fb.x -= dx * m;
      fb.y -= dy * m;
      fb.z -= dz * m;
    };
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        // 遠くまで反発させると、参照のない文書だけが離れて場所を取る
        push(a, b, (d) => (d < 2 * k ? (k * k) / d : 0));
      }
    }
    for (const { from, to, weight } of pulls) {
      push(from, to, (d) => ((-d * d) / k / 2) * weight);
    }
    const limit = 0.1 * (1 - s / steps);
    pos.forEach((p, i) => {
      const len = Math.max(Math.hypot(force[i].x, force[i].y, force[i].z), 1e-6);
      for (const axis of AXES) p[axis] += (force[i][axis] / len) * Math.min(len, limit);
    });
  }
  const fitted = fit(pos);
  return Object.fromEntries(ids.map((id, i) => [id, fitted[i]]));
}

const remembered = new Map<string, Record<string, Point3>>();

/** layoutGraph の結果を、同じ入力なら使い回す。文書が増えると計算が重いため、サーバ側で使う */
export function cachedLayout(ids: string[], edges: Edge[]): Record<string, Point3> {
  const key = JSON.stringify([ids, edges.map((e) => [e.from, e.to])]);
  const found = remembered.get(key) ?? layoutGraph(ids, edges);
  // 使ったものを末尾に移し、古いものから捨てる
  remembered.delete(key);
  remembered.set(key, found);
  if (remembered.size > 12) remembered.delete(remembered.keys().next().value!);
  return found;
}

/** 互いの位置関係を変えずに、原点を中心とする半径 1 の球いっぱいに広げる */
export function fit(points: Point3[]): Point3[] {
  const center = AXES.map((axis) => {
    const values = points.map((p) => p[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
  const moved = points.map((p) => AXES.map((axis, i) => p[axis] - center[i]));
  const radius = Math.max(...moved.map((p) => Math.hypot(...p)), 1e-3);
  return moved.map((p) => {
    const [x, y, z] = p.map((v) => Math.round((v / radius) * 1000) / 1000);
    return { x, y, z };
  });
}
