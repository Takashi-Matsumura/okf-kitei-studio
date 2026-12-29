import type { Edge } from "./okf";

export type Point = { x: number; y: number };

/** 乱数を使わない簡易な力学レイアウト。同じ入力なら常に同じ配置になる */
export function layoutGraph(
  ids: string[],
  edges: Edge[],
  width: number,
  height: number,
): Record<string, Point> {
  const n = ids.length;
  const at = new Map(ids.map((id, i) => [id, i]));
  const pos = ids.map((_, i) => ({
    x: Math.cos((2 * Math.PI * i) / n),
    y: Math.sin((2 * Math.PI * i) / n),
  }));
  const k = 1.6 / Math.sqrt(Math.max(n, 1));
  const steps = 300;
  for (let s = 0; s < steps; s++) {
    const force = pos.map((p) => ({ x: -p.x * 0.4 * k, y: -p.y * 0.4 * k }));
    const push = (a: number, b: number, f: (d: number) => number) => {
      const dx = pos[a].x - pos[b].x;
      const dy = pos[a].y - pos[b].y;
      const d = Math.max(Math.hypot(dx, dy), 0.01);
      const m = f(d) / d;
      force[a].x += dx * m;
      force[a].y += dy * m;
      force[b].x -= dx * m;
      force[b].y -= dy * m;
    };
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) push(a, b, (d) => (k * k) / d);
    }
    for (const e of edges) {
      push(at.get(e.from)!, at.get(e.to)!, (d) => (-d * d) / k / 2);
    }
    const limit = 0.1 * (1 - s / steps);
    pos.forEach((p, i) => {
      const len = Math.max(Math.hypot(force[i].x, force[i].y), 1e-6);
      p.x += (force[i].x / len) * Math.min(len, limit);
      p.y += (force[i].y / len) * Math.min(len, limit);
    });
  }
  // 端のラベルが切れないよう余白を取って枠に合わせる
  const fit = (axis: "x" | "y", size: number, pad: number) => {
    const values = pos.map((p) => p[axis]);
    const min = Math.min(...values);
    const span = Math.max(...values) - min;
    return (v: number) =>
      Math.round(span < 1e-3 ? size / 2 : pad + ((v - min) / span) * (size - 2 * pad));
  };
  const fx = fit("x", width, 95);
  const fy = fit("y", height, 40);
  return Object.fromEntries(
    ids.map((id, i) => [id, { x: fx(pos[i].x), y: fy(pos[i].y) }]),
  );
}
