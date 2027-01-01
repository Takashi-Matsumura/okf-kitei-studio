import type { Point } from "./layout";
import type { Edge } from "./okf";

export const LABEL_SIZE = 12;
/** 横に並んだ名前がつながって読めないよう、左右に空ける幅 */
const GAP = 3;

type Box = { x1: number; y1: number; x2: number; y2: number };
type Candidate = Point & { anchor: "start" | "middle" | "end"; box: Box; side: number };
export type Label = Candidate & {
  /** 重なりを避けられず、優先度の高い名前に場所を譲った */
  hidden: boolean;
};
export type LabelNode = Point & {
  id: string;
  label: string;
  /** 点の半径 */
  r: number;
  /** 場所を取り合ったとき、大きいほうの名前を残す */
  priority: number;
};

const nodeBox = (n: LabelNode): Box => ({
  x1: n.x - n.r,
  y1: n.y - n.r,
  x2: n.x + n.r,
  y2: n.y + n.r,
});

const isNarrow = (ch: string) => /[\u0000-\u024f]/.test(ch);

/** 全角を 2 として数え、グラフの枠に収まる長さに省略する */
export function shorten(s: string, max = 26) {
  let width = 0;
  let out = "";
  for (const ch of s) {
    width += isNarrow(ch) ? 1 : 2;
    if (width > max) return `${out}…`;
    out += ch;
  }
  return out;
}

/** 文字幅の見積もり。実測できないサーバ側でも同じ結果になるようにする */
const textWidth = (s: string) =>
  [...s].reduce((sum, ch) => sum + (isNarrow(ch) ? 0.52 : 1), 0) * LABEL_SIZE;

export function overlap(a: Box, b: Box) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 線分のうち、枠の中を通る長さ */
function lengthInside(a: Point, b: Point, box: Box) {
  let from = 0;
  let to = 1;
  for (const [p, d, min, max] of [
    [a.x, b.x - a.x, box.x1, box.x2],
    [a.y, b.y - a.y, box.y1, box.y2],
  ]) {
    if (d === 0) {
      if (p < min || p > max) return 0;
      continue;
    }
    const t1 = (min - p) / d;
    const t2 = (max - p) / d;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return to > from ? (to - from) * Math.hypot(b.x - a.x, b.y - a.y) : 0;
}

/** 下・上・右・左・斜めの順に候補を挙げる */
function candidates(n: LabelNode): Candidate[] {
  const w = textWidth(n.label);
  const at = (
    x: number,
    y: number,
    anchor: Candidate["anchor"],
    side: number,
  ): Candidate => {
    const x1 = anchor === "middle" ? x - w / 2 : anchor === "start" ? x : x - w;
    return { x, y, anchor, side, box: { x1: x1 - GAP, y1: y - 11, x2: x1 + w + GAP, y2: y + 3 } };
  };
  return [
    at(n.x, n.y + n.r + 15, "middle", 0),
    at(n.x, n.y - n.r - 6, "middle", 1),
    at(n.x + n.r + 5, n.y + 4, "start", 2),
    at(n.x - n.r - 5, n.y + 4, "end", 3),
    at(n.x + n.r * 0.7 + 3, n.y + n.r * 0.7 + 12, "start", 4),
    at(n.x - n.r * 0.7 - 3, n.y + n.r * 0.7 + 12, "end", 5),
    at(n.x + n.r * 0.7 + 3, n.y - n.r * 0.7 - 4, "start", 6),
    at(n.x - n.r * 0.7 - 3, n.y - n.r * 0.7 - 4, "end", 7),
  ];
}

/**
 * 他の名前・点・線との重なりが最も少ない位置に、それぞれの名前を置く。
 * それでも重なる名前は、空いている候補に置き直し、どこも空いていなければ優先度の低いほうを隠す。
 * held に前回の位置（side）を渡すと選び直さない。回転中に名前が飛び回るのを防ぐ。
 * 乱数を使わないので、同じ入力なら常に同じ配置になる
 */
export function placeLabels(
  nodes: LabelNode[],
  edges: Edge[],
  width: number,
  height: number,
  held?: Map<string, number>,
): Map<string, Label> {
  const at = new Map(nodes.map((n) => [n.id, n]));
  const lines = edges.map((e) => [at.get(e.from)!, at.get(e.to)!]);
  const inside = ({ x1, y1, x2, y2 }: Box) => x1 >= 0 && y1 >= 0 && x2 <= width && y2 <= height;
  // 名前どうしの重なり以外は途中で変わらないので、先に計算しておく
  const options = nodes.map((n) => {
    const all = candidates(n);
    const keep = held?.get(n.id);
    // 枠の中に置ける候補があれば、枠からはみ出す候補は使わない
    const fits = all.filter((c) => inside(c.box));
    const usable = keep !== undefined ? [all[keep]] : fits.length > 0 ? fits : all;
    return usable.map((label) => {
      const { box } = label;
      const outside =
        Math.max(0, -box.x1) +
        Math.max(0, -box.y1) +
        Math.max(0, box.x2 - width) +
        Math.max(0, box.y2 - height);
      let cost = label.side * 2 + outside * 100;
      for (const o of nodes) cost += 10 * overlap(box, nodeBox(o));
      for (const [a, b] of lines) {
        cost += lengthInside(a, b, box);
        // 参照の向きがわかるよう、矢印の先端は特に避ける
        const d = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1);
        const toward = (r: number) => ({
          x: b.x - ((b.x - a.x) / d) * r,
          y: b.y - ((b.y - a.y) / d) * r,
        });
        cost += 10 * lengthInside(toward(b.r + 9), toward(b.r + 1), box);
      }
      return { label, cost };
    });
  });
  const chosen = options.map((o) => o.reduce((a, b) => (b.cost < a.cost ? b : a)));
  // 他の名前を固定して1つずつ選び直し、動かなくなるまで繰り返す
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    options.forEach((own, i) => {
      const total = (o: (typeof own)[number]) =>
        chosen.reduce(
          (sum, c, j) => (j === i ? sum : sum + 10 * overlap(o.label.box, c.label.box)),
          o.cost,
        );
      const best = own.reduce((a, b) => (total(b) < total(a) ? b : a));
      if (total(best) < total(chosen[i])) {
        chosen[i] = best;
        moved = true;
      }
    });
    if (!moved) break;
  }
  const result = new Map<string, Label>();
  const placed: Box[] = [];
  const blocked = (n: LabelNode, box: Box) =>
    placed.some((b) => overlap(box, b) > 0) ||
    // 点の角をかすめる程度なら読めるので残す
    nodes.some((o) => o !== n && overlap(box, nodeBox(o)) > o.r * o.r);
  const order = nodes
    .map((n, i) => ({ n, own: options[i], label: chosen[i].label }))
    .sort((a, b) => b.n.priority - a.n.priority);
  const waiting = order.filter(({ n, label }) => {
    const hidden = blocked(n, label.box);
    if (!hidden) placed.push(label.box);
    result.set(n.id, { ...label, hidden });
    return hidden;
  });
  // ほかの名前の場所が決まってから、残った名前を空いている候補に置く
  for (const { n, own } of waiting) {
    const free = own
      .filter(({ label }) => inside(label.box) && !blocked(n, label.box))
      .sort((a, b) => a.cost - b.cost)[0];
    if (!free) continue;
    placed.push(free.label.box);
    result.set(n.id, { ...free.label, hidden: false });
  }
  return result;
}
