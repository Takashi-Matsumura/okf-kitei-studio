"use client";

import Link from "next/link";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { TypeIcon } from "@/components/type-icon";
import { initialView } from "@/lib/initial-view";
import { LABEL_SIZE, placeLabels, shorten } from "@/lib/label-placement";
import type { Point, Point3 } from "@/lib/layout";
import type { Edge, Trust } from "@/lib/okf";
import {
  between,
  centerOn,
  nodeRadius,
  pan,
  pinch,
  project,
  rotate,
  zoomBy,
} from "@/lib/projection";

export type Item = {
  id: string;
  href: string;
  title: string;
  type: string;
  description?: string;
  tags: string[];
  trust: Trust;
  attention: string[];
  position: Point3;
};

const WIDTH = 640;
const HEIGHT = 520;
/** これより動いたらクリックではなくドラッグとみなす（画面上の px） */
const DRAG_THRESHOLD = 4;
const STEP = Math.PI / 12;
const PAN_STEP = 40;
/** 選んでいる点の大きさの倍率と、点の縁から丸枠の外側までの幅 */
const SELECTED_SCALE = 1.35;
const SELECTED_RING = 8;
/** 中央の文書を切り替えるときの動きの長さ（ミリ秒） */
const CENTER_MS = 450;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** 画面上の位置を、枠の中央を原点とするグラフの座標に直す */
function fromCenter(svg: SVGSVGElement, p: Point): Point {
  const box = svg.getBoundingClientRect();
  const scale = svg.getScreenCTM()!.a;
  return {
    x: (p.x - box.x - box.width / 2) / scale,
    y: (p.y - box.y - box.height / 2) / scale,
  };
}

export function Graph({
  items,
  edges,
  allTypes,
  active,
  selected,
  hover,
  open,
  toolbar,
}: {
  items: Item[];
  edges: Edge[];
  allTypes: string[];
  active: string | null;
  /** 左側に表示している文書 */
  selected?: string;
  /** 左側に文書を表示する */
  open: (id: string) => void;
  hover: (id: string) => {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
  };
  /** グラフの上に置く、描く範囲の切り替え */
  toolbar?: React.ReactNode;
}) {
  const [view, setView] = useState(() => initialView(items, edges, WIDTH, HEIGHT));
  // ドラッグ中は名前を置く側を固定する
  const [held, setHeld] = useState<Map<string, number>>();
  const [centerId, setCenterId] = useState<string | null>(null);
  // 描く文書が変わると点の位置も変わるので、全体と名前が見やすい状態に戻す
  const scope = items.map((i) => i.id).join(" ");
  const [drawnScope, setDrawnScope] = useState(scope);
  if (drawnScope !== scope) {
    setDrawnScope(scope);
    setCenterId(null);
    setView(initialView(items, edges, WIDTH, HEIGHT));
  }
  const svg = useRef<SVGSVGElement>(null);
  const frame = useRef(0);
  // 押している指（マウスを含む）の位置。pinched は、すべて離すまで真のまま
  const gesture = useRef({ points: new Map<number, Point>(), pinched: false });
  const dragged = useRef(false);

  // ページのスクロールを妨げないよう、拡大はピンチか Ctrl / ⌘ + ホイールだけで受け付ける
  useEffect(() => {
    const el = svg.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const at = fromCenter(el, { x: e.clientX, y: e.clientY });
      setView((v) => zoomBy(v, Math.exp(-e.deltaY * 0.005), at));
    };
    // 2本指の操作だけを受け取り、1本指の縦の動きはページのスクロールに残す
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length > 1 && e.cancelable) e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouch, { passive: false });
    el.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouch);
      el.removeEventListener("touchmove", onTouch);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const radius = nodeRadius(items.length);
  const nodes = items
    .map((i) => {
      const p = project(i.position, view, WIDTH, HEIGHT, radius);
      const r = i.id === selected ? p.r * SELECTED_SCALE : p.r;
      // 線と名前は、丸枠に重ならないよう outer の外側に置く
      return { ...i, ...p, r, outer: i.id === selected ? r + SELECTED_RING : r };
    })
    .sort((a, b) => a.depth - b.depth);
  const shown = new Map(nodes.map((n) => [n.id, n]));
  const links = edges.filter((e) => shown.has(e.from) && shown.has(e.to));
  const focus = active ? shown.get(active) : undefined;
  const near = new Set(
    focus &&
      links.flatMap((e) =>
        e.from === focus.id || e.to === focus.id ? [e.from, e.to] : [],
      ),
  );
  if (focus) near.add(focus.id);

  const labels = placeLabels(
    nodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      r: n.outer,
      label: shorten(n.title),
      priority:
        n.depth +
        (n.id === focus?.id ? 20 : near.has(n.id) ? 10 : n.id === selected ? 5 : 0),
    })),
    links,
    WIDTH,
    HEIGHT,
    held,
  );
  const hiddenCount = [...labels.values()].filter((l) => l.hidden).length;

  /** 奥にあるものほど薄くする */
  const fade = (depth: number) => 0.7 + 0.3 * depth;

  const holdLabels = () =>
    setHeld(new Map([...labels].map(([id, l]) => [id, l.side])));
  const reset = () => {
    cancelAnimationFrame(frame.current);
    setHeld(undefined);
    setCenterId(null);
    setView(initialView(items, edges, WIDTH, HEIGHT));
  };
  /** どこへ動いたか追えるよう、少しずつ中央へ寄せる */
  const moveToCenter = (item: Item) => {
    const from = view;
    const to = centerOn(
      item.position,
      items.map((i) => i.position),
    );
    cancelAnimationFrame(frame.current);
    setCenterId(item.id);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setView((v) => ({ ...v, ...to }));
      return;
    }
    holdLabels();
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min((now - start) / CENTER_MS, 1);
      setView((v) => ({ ...v, ...between(from, to, 1 - (1 - t) ** 3) }));
      if (t < 1) frame.current = requestAnimationFrame(step);
      else setHeld(undefined);
    };
    frame.current = requestAnimationFrame(step);
  };

  const startDrag = () => {
    dragged.current = true;
    holdLabels();
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const g = gesture.current;
    if (e.isPrimary) {
      g.points.clear();
      g.pinched = false;
      dragged.current = false;
    }
    g.points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.points.size === 2) {
      g.pinched = true;
      for (const id of g.points.keys()) e.currentTarget.setPointerCapture(id);
      startDrag();
    }
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    const last = g.points.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    if (g.pinched) {
      const ids = [...g.points.keys()].slice(0, 2);
      const from = ids.map((id) => g.points.get(id)!);
      g.points.set(e.pointerId, now);
      const to = ids.map((id) => g.points.get(id)!);
      // 指を1本離したあとは、残った指で意図せず回らないよう何もしない
      if (ids.length < 2) return;
      const el = e.currentTarget;
      const [a0, b0] = from.map((p) => fromCenter(el, p));
      const [a1, b1] = to.map((p) => fromCenter(el, p));
      setView((v) => pinch(v, [a0, b0], [a1, b1]));
      return;
    }
    const dx = now.x - last.x;
    const dy = now.y - last.y;
    if (!dragged.current) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      // 押した時点で捕まえると、点のリンクをクリックできなくなる
      e.currentTarget.setPointerCapture(e.pointerId);
      startDrag();
    }
    g.points.set(e.pointerId, now);
    const scale = e.currentTarget.getScreenCTM()!.a;
    const move = e.shiftKey;
    setView((v) =>
      move ? pan(v, dx / scale, dy / scale) : rotate(v, dx * 0.008, -dy * 0.008),
    );
  };
  const endDrag = (e: PointerEvent) => {
    const { points } = gesture.current;
    points.delete(e.pointerId);
    if (points.size === 0) setHeld(undefined);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROWS[e.key];
    if (arrow) {
      const [x, y] = arrow;
      setView((v) =>
        e.shiftKey ? pan(v, x * PAN_STEP, y * PAN_STEP) : rotate(v, x * STEP, -y * STEP),
      );
    } else if (e.key === "+" || e.key === "=") setView((v) => zoomBy(v, 1.25));
    else if (e.key === "-") setView((v) => zoomBy(v, 0.8));
    else if (e.key === "0") reset();
    else return;
    e.preventDefault();
  };

  return (
    <figure className="min-w-0 self-start lg:sticky lg:top-[4.5rem]">
      {toolbar}
      <div
        className="relative overflow-hidden rounded-[var(--radius)] border border-rule"
        role="group"
        aria-label="グラフの表示。矢印キーで回転、Shift と矢印キーで移動、プラスとマイナスで拡大・縮小、0 で視点を戻す"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <svg
          ref={svg}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="xMidYMid slice"
          className={`block h-[26rem] w-full touch-pan-y select-none sm:h-auto ${held ? "cursor-grabbing" : "cursor-grab"}`}
          role="group"
          aria-label="概念間のリンクの3次元グラフ"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDragStart={(e) => e.preventDefault()}
          onClickCapture={(e) => {
            if (dragged.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 8 8"
              refX="8"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
            </marker>
          </defs>
          {links.map((e) => {
            const a = shown.get(e.from)!;
            const b = shown.get(e.to)!;
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            // 前後に重なって見える2点の間には、線を引く隙間がない
            if (d < a.outer + b.outer + 4) return null;
            const ux = (b.x - a.x) / d;
            const uy = (b.y - a.y) / d;
            const on = focus && (e.from === focus.id || e.to === focus.id);
            return (
              <line
                key={`${e.from} ${e.to}`}
                x1={a.x + ux * (a.outer + 1)}
                y1={a.y + uy * (a.outer + 1)}
                x2={b.x - ux * (b.outer + 2)}
                y2={b.y - uy * (b.outer + 2)}
                stroke={on ? "var(--color-accent)" : "var(--color-control)"}
                strokeWidth={on ? 2 : 1}
                opacity={on ? 1 : focus ? 0.15 : fade((a.depth + b.depth) / 2)}
                markerEnd="url(#arrow)"
              />
            );
          })}
          {nodes.map((n) => {
            const color = n.attention.length
              ? "var(--color-attention)"
              : "var(--color-accent)";
            const icon = (n.r * 1.25) / 24;
            return (
              <Link
                key={n.id}
                className="graph-node"
                href={n.href}
                aria-label={`${n.title}（${n.type}）`}
                aria-current={n.id === selected || undefined}
                {...hover(n.id)}
                onNavigate={(e) => {
                  e.preventDefault();
                  open(n.id);
                }}
                onClick={(e) => {
                  // 別タブで開くブラウザの動作はそのまま残す
                  if (e.metaKey || e.ctrlKey) moveToCenter(n);
                }}
              >
                <circle cx={n.x} cy={n.y} r={n.outer + 4} fill="transparent" />
                <circle
                  className="graph-focus"
                  cx={n.x}
                  cy={n.y}
                  r={n.outer + 4}
                  fill="none"
                  stroke="var(--color-ink)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                {n.id === selected && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.outer - 2}
                    fill="none"
                    stroke="var(--color-selected)"
                    strokeWidth={4}
                  />
                )}
                {n.id === centerId && n.id !== selected && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r + 5}
                    fill="none"
                    stroke="var(--color-ink)"
                    strokeWidth={1.5}
                  />
                )}
                {/* 薄くしても後ろの線が透けないよう、下地を敷く */}
                <circle cx={n.x} cy={n.y} r={n.r} fill="var(--color-paper)" />
                <g opacity={
                    focus ? (near.has(n.id) ? 1 : 0.25) : n.id === selected ? 1 : fade(n.depth)
                  }>
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r}
                    fill={n.attention.length ? "var(--color-paper)" : color}
                    stroke={color}
                    strokeWidth={2}
                  />
                  <g
                    transform={`translate(${n.x - icon * 12} ${n.y - icon * 12}) scale(${icon})`}
                    color={n.attention.length ? color : "var(--color-paper)"}
                  >
                    <TypeIcon type={n.type} allTypes={allTypes} />
                  </g>
                </g>
              </Link>
            );
          })}
          {/* 手前の点に隠れないよう、名前は最後にまとめて描く */}
          <g pointerEvents="none" aria-hidden="true">
            {nodes.map((n) => {
              const label = labels.get(n.id)!;
              if (label.hidden && n.id !== focus?.id && n.id !== selected) return null;
              return (
                <text
                  key={n.id}
                  x={label.x}
                  y={label.y}
                  textAnchor={label.anchor}
                  fontSize={LABEL_SIZE}
                  fontWeight={n.id === selected ? 700 : undefined}
                  fill="var(--color-ink)"
                  stroke="var(--color-paper)"
                  strokeWidth={4}
                  paintOrder="stroke"
                  // 奥の名前も読めるよう、点ほどは薄くしない
                  opacity={focus ? (near.has(n.id) ? 1 : 0.25) : 0.85 + 0.15 * n.depth}
                >
                  {shorten(n.title)}
                </text>
              );
            })}
          </g>
        </svg>
        <button
          type="button"
          className="absolute top-2 right-2 grid size-9 cursor-pointer place-items-center rounded-[var(--radius)] border border-control bg-paper hover:bg-surface"
          aria-label="視点を戻す"
          title="視点を戻す（0）"
          onClick={reset}
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path
              d="M4 4v5.5h5.5M4.6 9.5A8 8 0 1 1 4 13"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <figcaption className="mt-3 text-sm text-muted">
        <Legend />
        {/* 点に重ねても下の「操作方法」が動かないよう、2行分を空けておく */}
        <p className="mt-2 min-h-10">
          {focus ? (
            <>
              <span className="font-medium text-ink">{focus.title}</span>（{focus.type}）
              {focus.description && ` ${focus.description}`}
            </>
          ) : (
            <>
              <span className="pointer-coarse:hidden">
                点をクリックすると内容を表示、ドラッグで回転します。
              </span>
              <span className="hidden pointer-coarse:inline">
                点を選ぶと内容を表示、1本指で左右に回転します。
              </span>
              {hiddenCount > 0 &&
                `重なる名前を${hiddenCount}件省いています（回転・拡大するか、点に重ねると表示）。`}
            </>
          )}
        </p>
        <Help />
      </figcaption>
    </figure>
  );
}

/** 点と矢印の見分け方。グラフと同じ形で示す */
function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1">
      <li className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <circle cx={8} cy={8} r={7} fill="var(--color-accent)" />
        </svg>
        <span>
          <span className="sr-only">塗りつぶし: </span>問題なし
        </span>
      </li>
      <li className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <circle
            cx={8}
            cy={8}
            r={6}
            fill="var(--color-paper)"
            stroke="var(--color-attention)"
            strokeWidth={2}
          />
        </svg>
        <span>
          <span className="sr-only">白抜き: </span>注意が必要
        </span>
      </li>
      <li className="flex items-center gap-1.5">
        <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden="true">
          <path d="M1 8h15" stroke="var(--color-control)" strokeWidth={2} />
          <path d="M15 3.5L23 8l-8 4.5z" fill="var(--color-control)" />
        </svg>
        <span>
          <span className="sr-only">矢印: </span>参照の向き
        </span>
      </li>
    </ul>
  );
}

const MOUSE_HELP = [
  ["内容を表示", "クリック", "Enter"],
  ["関係を強調", "点に重ねる", "Tab で点を選ぶ"],
  ["回転", "ドラッグ", "矢印キー"],
  ["移動", "Shift + ドラッグ", "Shift + 矢印キー"],
  ["拡大・縮小", "⌘ / Ctrl + ホイール、ピンチ", "＋ / −"],
  ["視点を戻す", "右上のボタン", "0"],
  ["別タブで開き、中央に置く", "⌘ / Ctrl + クリック", "—"],
];
const TOUCH_HELP = [
  ["内容を表示", "点を選ぶ"],
  ["回転", "1本指で左右に動かす"],
  ["拡大・移動", "2本指で動かす"],
  ["視点を戻す", "右上のボタン"],
];

/** 必要なときだけ開く操作の一覧 */
function Help() {
  return (
    <details className="mt-1">
      <summary className="w-fit cursor-pointer text-accent">操作方法</summary>
      <HelpTable
        className="pointer-coarse:hidden"
        head={["操作", "マウス・トラックパッド", "キーボード"]}
        rows={MOUSE_HELP}
      />
      <HelpTable
        className="hidden pointer-coarse:table"
        head={["操作", "指の動き"]}
        rows={TOUCH_HELP}
      />
      <p className="mt-2">
        キーボードでは、先に Tab でグラフを選びます。手前の点ほど大きく濃く、点の中のアイコンは文書の種類を表します。
      </p>
    </details>
  );
}

function HelpTable({
  className,
  head,
  rows,
}: {
  className: string;
  head: string[];
  rows: string[][];
}) {
  return (
    <table className={`mt-2 w-full text-left ${className}`}>
      <thead>
        <tr className="border-b border-rule">
          {head.map((h) => (
            <th key={h} scope="col" className="py-1.5 pr-3 font-normal">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([action, ...ways]) => (
          <tr key={action} className="border-b border-rule">
            <th scope="row" className="py-1.5 pr-3 font-medium text-ink">
              {action}
            </th>
            {ways.map((w, i) => (
              <td key={i} className="py-1.5 pr-3">
                {w}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
