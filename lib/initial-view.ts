import { placeLabels, shorten } from "./label-placement.ts";
import type { Point3 } from "./layout";
import type { Edge } from "./okf";
import { INITIAL_VIEW, nodeRadius, project, rotate, type View } from "./projection.ts";

/** 試す向きの数。1周を等分する */
const TURNS = 32;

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
  let best = INITIAL_VIEW;
  let fewest = Infinity;
  for (let turn = 0; turn < TURNS && fewest > 0; turn++) {
    const view = rotate(INITIAL_VIEW, (turn * 2 * Math.PI) / TURNS, 0);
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
