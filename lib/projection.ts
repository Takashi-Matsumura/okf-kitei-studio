import type { Point, Point3 } from "./layout";

/** 視点。角度はラジアン。x・y は枠の中央からの表示位置のずれ */
export type View = Point & {
  yaw: number;
  pitch: number;
  zoom: number;
  /** 枠の中央に置き、回転の軸にする位置 */
  center: Point3;
  /** center から最も遠い点までの距離。これを半径 1 とみなし、全体を枠に収める */
  extent: number;
};
export type Projected = Point & {
  /** 手前ほど大きい（-1〜1） */
  depth: number;
  /** 点の半径。手前ほど大きい */
  r: number;
};

export const INITIAL_VIEW: View = {
  yaw: 0.8,
  pitch: 0.5,
  zoom: 1,
  x: 0,
  y: 0,
  center: { x: 0, y: 0, z: 0 },
  extent: 1,
};

/** 視点から中心までの距離（球の半径を 1 とする） */
const DISTANCE = 3.2;
/** 枠の端に残す、名前のための余白 */
const MARGIN = 50;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
// サーバとブラウザで描画結果が食い違わないよう丸める
const round = (v: number) => Math.round(v * 100) / 100;

/** 手前の点が、yaw を増やすと右へ、pitch を増やすと上へ動く */
export const rotate = (v: View, yaw: number, pitch: number): View => ({
  ...v,
  yaw: v.yaw + yaw,
  // 真上・真下を越えると左右が逆に動くため、手前で止める
  pitch: clamp(v.pitch + pitch, -1.4, 1.4),
});
/** グラフを見失わないよう、動かせる範囲は拡大率に応じて制限する */
export function pan(v: View, dx: number, dy: number): View {
  const limit = 250 * v.zoom;
  return {
    ...v,
    x: clamp(v.x + dx, -limit, limit),
    y: clamp(v.y + dy, -limit, limit),
  };
}
/** at（枠の中央からの位置）に見えているものを動かさずに拡大する */
export function zoomBy(v: View, factor: number, at: Point = { x: 0, y: 0 }): View {
  const zoom = clamp(v.zoom * factor, 0.6, 6);
  const f = zoom / v.zoom;
  return pan({ ...v, zoom }, (at.x - v.x) * (1 - f), (at.y - v.y) * (1 - f));
}

type Placement = Pick<View, "x" | "y" | "center" | "extent">;

/** center を枠の中央に置いたときの表示位置。向きと拡大率は変えない */
export function centerOn(center: Point3, points: Point3[]): Placement {
  const extent = Math.max(
    ...points.map((p) => Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z)),
  );
  return { x: 0, y: 0, center, extent: extent > 0.01 ? extent : 1 };
}
/** from から to への途中（t = 0〜1）の表示位置 */
export function between(from: Placement, to: Placement, t: number): Placement {
  const mix = (a: number, b: number) => a + (b - a) * t;
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    center: {
      x: mix(from.center.x, to.center.x),
      y: mix(from.center.y, to.center.y),
      z: mix(from.center.z, to.center.z),
    },
    extent: mix(from.extent, to.extent),
  };
}

/** 2本指の動き（枠の中央からの位置）に合わせて、拡大と移動を同時に行う */
export function pinch(v: View, from: [Point, Point], to: [Point, Point]): View {
  const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const span = ([a, b]: [Point, Point]) => Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
  const m0 = middle(from);
  const m1 = middle(to);
  return zoomBy(pan(v, m1.x - m0.x, m1.y - m0.y), span(to) / span(from), m1);
}

/** 点の基本の半径。文書が多いほど小さくする */
export const nodeRadius = (count: number) =>
  clamp(65 / Math.sqrt(Math.max(count, 1)), 6, 12);

export function project(
  point: Point3,
  view: View,
  width: number,
  height: number,
  radius: number,
): Projected {
  const { center, extent } = view;
  const p = {
    x: (point.x - center.x) / extent,
    y: (point.y - center.y) / extent,
    z: (point.z - center.z) / extent,
  };
  const x = p.x * Math.cos(view.yaw) + p.z * Math.sin(view.yaw);
  const back = p.z * Math.cos(view.yaw) - p.x * Math.sin(view.yaw);
  const y = p.y * Math.cos(view.pitch) - back * Math.sin(view.pitch);
  const depth = p.y * Math.sin(view.pitch) + back * Math.cos(view.pitch);
  const near = DISTANCE / (DISTANCE - depth);
  const size = (Math.min(width, height) / 2 - MARGIN) * view.zoom * near;
  return {
    x: round(width / 2 + view.x + x * size),
    y: round(height / 2 + view.y + y * size),
    depth: round(depth),
    r: round(radius * near),
  };
}
