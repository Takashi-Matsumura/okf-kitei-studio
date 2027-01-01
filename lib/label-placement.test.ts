import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { groupByCategory, neighborsOf } from "./category.ts";
import { initialView, MAX_POINTS } from "./initial-view.ts";
import { overlap, placeLabels, shorten } from "./label-placement.ts";
import { cachedLayout, fit, layoutGraph, type Point3 } from "./layout.ts";
import { TERM } from "./structure.ts";
import { categoryOf, type Edge, loadBundleFrom } from "./okf.ts";
import { centerOn, INITIAL_VIEW, nodeRadius, pan, pinch, project, rotate, zoomBy } from "./projection.ts";

const WIDTH = 640;
const HEIGHT = 520;

type Sample = {
  name: string;
  items: { id: string; title: string }[];
  edges: Edge[];
  positions: Record<string, Point3>;
};

function place({ items, edges, positions }: Sample, view = INITIAL_VIEW) {
  const placed = items.map((i) => {
    const p = project(positions[i.id], view, WIDTH, HEIGHT, nodeRadius(items.length));
    return { id: i.id, label: shorten(i.title), x: p.x, y: p.y, r: p.r, priority: p.depth };
  });
  // 画面（graph.tsx）と同じく、奥から順に渡す。順番が違うと結果も変わる
  const nodes = placed.sort((a, b) => a.priority - b.priority);
  return [...placeLabels(nodes, edges, WIDTH, HEIGHT).values()];
}

const sample = (name: string, items: Sample["items"], edges: Edge[]): Sample => ({
  name,
  items,
  edges,
  positions: layoutGraph(
    items.map((i) => i.id),
    edges,
  ),
});
const samples = ["kitei_sample", "acme_retail"].map((name) => {
  const { concepts, edges } = loadBundleFrom(
    path.join(import.meta.dirname, "../bundles", name),
  );
  return sample(name, concepts, edges);
});
const many = sample(
  "150件",
  Array.from({ length: 150 }, (_, i) => ({ id: `${i}`, title: `サンプル規程 ${i}` })),
  Array.from({ length: 149 }, (_, i) => ({ from: `${i + 1}`, to: `${Math.floor(i / 4)}` })),
);

for (const s of [...samples, many]) {
  test(`${s.name}: どの向きから見ても、表示中の名前は重ならない`, () => {
    for (let step = 0; step < 24; step++) {
      const view = rotate(INITIAL_VIEW, (step * Math.PI) / 12, ((step % 5) - 2) * 0.4);
      const boxes = place(s, view)
        .filter((l) => !l.hidden)
        .map((l) => l.box);
      assert.ok(boxes.length > 0);
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => assert.equal(overlap(a, b), 0)),
      );
    }
  });
}

const [kitei, acme] = samples;
/** はじめに開いた画面では用語を除き、「すべて」ではカテゴリごとにまとめて描く */
const { concepts } = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
const grouped = groupByCategory(
  concepts.map((c) => ({ ...c, category: categoryOf(c) })),
  kitei.edges,
);
const overview = sample(
  "kitei_sample（まとめた表示）",
  [
    ...concepts.filter((c) => !categoryOf(c)),
    ...grouped.groups.map((g) => ({ id: g.id, title: `${g.category}（${g.members.length}件）` })),
  ],
  grouped.edges,
);

const isDoc = new Set(concepts.filter((c) => c.type !== TERM).map((c) => c.id));
const documents = sample(
  "kitei_sample（文書だけ）",
  concepts.filter((c) => isDoc.has(c.id)),
  kitei.edges.filter((e) => isDoc.has(e.from) && isDoc.has(e.to)),
);

test("つながる文書だけの表示では、ほとんどの名前が表示される", () => {
  for (const { id } of kitei.items) {
    const near = neighborsOf(id, kitei.edges);
    const items = kitei.items.filter((i) => near.has(i.id));
    const points = fit(items.map((i) => kitei.positions[i.id]));
    const edges = kitei.edges.filter((e) => near.has(e.from) && near.has(e.to));
    const positions = Object.fromEntries(items.map((i, n) => [i.id, points[n]]));
    // 画面と同じく、名前が隠れにくい向きを選んでから測る
    const view = initialView(items.map((i) => ({ ...i, position: positions[i.id] })), edges, WIDTH, HEIGHT);
    const labels = place({ ...kitei, items, positions, edges }, view);
    assert.ok(labels.filter((l) => l.hidden).length <= 1, id);
  }
});

for (const s of [documents, acme]) {
  test(`${s.name}: 最初の向きでは、すべての名前が枠内に表示される`, () => {
    const items = s.items.map((i) => ({ ...i, position: s.positions[i.id] }));
    const view = initialView(items, s.edges, WIDTH, HEIGHT);
    for (const { hidden, box } of place(s, view)) {
      assert.equal(hidden, false);
      assert.ok(box.x1 >= 0 && box.y1 >= 0 && box.x2 <= WIDTH && box.y2 <= HEIGHT);
    }
  });
}

test("すべてをまとめた表示でも、隠れる名前は1割まで", () => {
  const items = overview.items.map((i) => ({ ...i, position: overview.positions[i.id] }));
  const labels = place(overview, initialView(items, overview.edges, WIDTH, HEIGHT));
  assert.ok(labels.filter((l) => l.hidden).length <= items.length / 10);
});

test("配置は毎回同じで、半径1の球に収まり、点どうしが離れている", () => {
  for (const { items, edges, positions } of [...samples, many]) {
    const ids = items.map((i) => i.id);
    assert.deepEqual(layoutGraph(ids, edges), positions);
    const points = Object.values(positions);
    points.forEach((a, i) => {
      assert.ok(Math.hypot(a.x, a.y, a.z) <= 1.001);
      points
        .slice(i + 1)
        .forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.05));
    });
  }
});

test("描ける上限の点でも、向きを1.5秒以内に選べる", () => {
  const s = sample(
    "上限",
    many.items.slice(0, MAX_POINTS),
    many.edges.filter((e) => Number(e.from) < MAX_POINTS && Number(e.to) < MAX_POINTS),
  );
  const start = performance.now();
  initialView(s.items.map((i) => ({ ...i, position: s.positions[i.id] })), s.edges, WIDTH, HEIGHT);
  assert.ok(performance.now() - start < 1500);
});

test("同じ文書と参照なら配置を使い回し、変われば計算し直す", () => {
  const ids = kitei.items.map((i) => i.id);
  const first = cachedLayout(ids, kitei.edges);
  assert.deepEqual(first, kitei.positions);
  assert.equal(cachedLayout([...ids], [...kitei.edges]), first);
  assert.notDeepEqual(cachedLayout(ids, kitei.edges.slice(1)), first);
});

test("手前の点は、回した方向へ動く", () => {
  const at = (yaw: number, pitch: number) =>
    project(
      { x: 0, y: 0, z: 1 },
      rotate({ ...INITIAL_VIEW, yaw: 0, pitch: 0 }, yaw, pitch),
      WIDTH,
      HEIGHT,
      12,
    );
  assert.ok(at(0.2, 0).x > at(0, 0).x);
  assert.ok(at(0, 0.2).y < at(0, 0).y);
});

test("拡大しても、指した位置に見えている点は動かない", () => {
  const p = { x: 0.3, y: -0.2, z: 0.4 };
  const at = (view: typeof INITIAL_VIEW) => project(p, view, WIDTH, HEIGHT, 12);
  const view = pan(INITIAL_VIEW, 30, -20);
  const before = at(view);
  const pointer = { x: before.x - WIDTH / 2, y: before.y - HEIGHT / 2 };
  const after = at(zoomBy(view, 2, pointer));
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 0.1);
});

test("2本指で広げると拡大し、そのまま動かすと移動する", () => {
  const a = { x: -50, y: 0 };
  const b = { x: 50, y: 0 };
  const shift = (p: typeof a) => ({ x: p.x + 30, y: p.y - 20 });
  assert.deepEqual(pinch(INITIAL_VIEW, [a, b], [shift(a), shift(b)]), {
    ...INITIAL_VIEW,
    x: 30,
    y: -20,
  });
  const wide = pinch(INITIAL_VIEW, [a, b], [{ x: -100, y: 0 }, { x: 100, y: 0 }]);
  assert.deepEqual(wide, { ...INITIAL_VIEW, zoom: 2 });
});

test("どの文書を中央に置いても、中央に表示され、すべての点が枠に収まる", () => {
  for (const { positions } of [...samples, many]) {
    const points = Object.values(positions);
    for (const center of points) {
      for (const yaw of [0, 1, 2, 3, 4, 5]) {
        const view = rotate({ ...INITIAL_VIEW, ...centerOn(center, points) }, yaw, 0);
        const middle = project(center, view, WIDTH, HEIGHT, 12);
        assert.deepEqual([middle.x, middle.y], [WIDTH / 2, HEIGHT / 2]);
        for (const p of points) {
          const { x, y } = project(p, view, WIDTH, HEIGHT, 12);
          assert.ok(x >= 0 && x <= WIDTH && y >= 0 && y <= HEIGHT);
        }
      }
    }
  }
});
