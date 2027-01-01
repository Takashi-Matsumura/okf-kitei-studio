import { placeLabels, shorten } from "./label-placement.ts";
import type { Point3 } from "./layout";
import type { Edge } from "./okf";
import { INITIAL_VIEW, nodeRadius, project, rotate, type View } from "./projection.ts";

/** これより多いと、名前の大半が隠れて読み取れず、計算も重くなるので、グラフに描かない */
export const MAX_POINTS = 120;

/** 試す向きの数。1周を等分する。1回の計算は点の数の2乗で重くなるので、多いときは減らす */
const turnsFor = (points: number) =>
  Math.round(Math.min(32, Math.max(4, 32 * (60 / Math.max(points, 1)) ** 2)));

/**
 * はじめに見せる向き。INITIAL_VIEW から少しずつ回し、隠れる名前が最も少ない向きを選ぶ。
 * 文書が増えても、向きを決め直さずに済む。同じ入力なら常に同じ結果になる
 */
export function initialView(
  items: { id: string; title: string; position: Point3 }[],
  edges: Edge[],
  width: number,
  height: number,
): View {
  const ids = new Set(items.map((i) => i.id));
  const links = edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const radius = nodeRadius(items.length);
  const turns = turnsFor(items.length);
  let best = INITIAL_VIEW;
  let fewest = Infinity;
  for (let turn = 0; turn < turns && fewest > 0; turn++) {
    const view = rotate(INITIAL_VIEW, (turn * 2 * Math.PI) / turns, 0);
    const nodes = items
      .map((i) => {
        const p = project(i.position, view, width, height, radius);
        return { id: i.id, label: shorten(i.title), x: p.x, y: p.y, r: p.r, priority: p.depth };
      })
      .sort((a, b) => a.priority - b.priority);
    const hidden = [...placeLabels(nodes, links, width, height).values()].filter((l) => l.hidden).length;
    if (hidden < fewest) {
      best = view;
      fewest = hidden;
    }
  }
  return best;
}
