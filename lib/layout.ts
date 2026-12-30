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
  const steps = 300;
  for (let s = 0; s < steps; s++) {
    const force = pos.map((p) => ({
      x: -p.x * 0.4 * k,
      y: -p.y * 0.4 * k,
      z: -p.z * 0.4 * k,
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
    for (const e of edges) {
      push(at.get(e.from)!, at.get(e.to)!, (d) => (-d * d) / k / 2);
    }
    const limit = 0.1 * (1 - s / steps);
    pos.forEach((p, i) => {
      const len = Math.max(Math.hypot(force[i].x, force[i].y, force[i].z), 1e-6);
      for (const axis of AXES) p[axis] += (force[i][axis] / len) * Math.min(len, limit);
    });
  }
  const center = AXES.map((axis) => {
    const values = pos.map((p) => p[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
  const moved = pos.map((p) => AXES.map((axis, i) => p[axis] - center[i]));
  const radius = Math.max(...moved.map((p) => Math.hypot(...p)), 1e-3);
  const [x, y, z] = [0, 1, 2].map((i) =>
    moved.map((p) => Math.round((p[i] / radius) * 1000) / 1000),
  );
  return Object.fromEntries(ids.map((id, i) => [id, { x: x[i], y: y[i], z: z[i] }]));
}
