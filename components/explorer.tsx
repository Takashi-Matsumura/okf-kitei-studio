"use client";

import Link from "next/link";
import { useState } from "react";
import { TRUST_LABEL } from "@/lib/labels";
import type { Edge, Trust } from "@/lib/okf";

type Item = {
  id: string;
  href: string;
  title: string;
  type: string;
  description?: string;
  tags: string[];
  trust: Trust;
  attention: string[];
  x: number;
  y: number;
};

/** 種類ごとの点の形。原点が中心。形が足りなければ、残りの種類は最後の形を共用する */
const SHAPES = [
  "M-7 0A7 7 0 1 1 7 0A7 7 0 1 1 -7 0Z", // 丸
  "M-6.5 -6.5H6.5V6.5H-6.5Z", // 四角
  "M0 -8L8 6H-8Z", // 三角
  "M0 -9L9 0L0 9L-9 0Z", // ひし形
  "M0 8L-8 -6H8Z", // 逆三角
  "M-8 0L-4 -7H4L8 0L4 7H-4Z", // 六角
  "M-3 -8H3V-3H8V3H3V8H-3V3H-8V-3H-3Z", // 十字
];

/** 全角を 2 として数え、グラフの枠に収まる長さに省略する */
function shorten(s: string, max = 26) {
  let width = 0;
  let out = "";
  for (const ch of s) {
    width += /[\u0000-\u024f]/.test(ch) ? 1 : 2;
    if (width > max) return `${out}…`;
    out += ch;
  }
  return out;
}

export function Explorer({
  items,
  edges,
  width,
  height,
}: {
  items: Item[];
  edges: Edge[];
  width: number;
  height: number;
}) {
  const [query, setQuery] = useState("");
  // 空なら種類で絞り込まない
  const [types, setTypes] = useState<string[]>([]);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const visible = items.filter(
    (i) =>
      (types.length === 0 || types.includes(i.type)) &&
      (!attentionOnly || i.attention.length > 0) &&
      [i.id, i.title, i.description ?? "", ...i.tags].some((s) =>
        s.toLowerCase().includes(q),
      ),
  );
  const allTypes = [...new Set(items.map((i) => i.type))].sort();
  const shapeOf = (t: string) =>
    SHAPES[Math.min(allTypes.indexOf(t), SHAPES.length - 1)];
  const toggleType = (t: string) =>
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  const shown = new Map(visible.map((i) => [i.id, i]));
  const links = edges.filter((e) => shown.has(e.from) && shown.has(e.to));
  const focus = active ? shown.get(active) : undefined;
  const near = new Set(
    focus &&
      links.flatMap((e) =>
        e.from === focus.id || e.to === focus.id ? [e.from, e.to] : [],
      ),
  );
  if (focus) near.add(focus.id);

  // 線が多く出る側を避けてラベルを置き、矢印の先端を隠さない
  const labelY = (i: Item) => {
    const lean = links.reduce((sum, e) => {
      const other = e.from === i.id ? e.to : e.to === i.id ? e.from : null;
      return other ? sum + Math.sign(shown.get(other)!.y - i.y) : sum;
    }, 0);
    return lean > 0 ? i.y - 16 : i.y + 24;
  };

  const hover = (id: string) => ({
    onMouseEnter: () => setActive(id),
    onMouseLeave: () => setActive(null),
    onFocus: () => setActive(id),
    onBlur: () => setActive(null),
  });

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="概念を検索"
          placeholder="名前・説明・タグで検索"
          className="control w-full sm:w-72"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="flex h-10 items-center gap-2 whitespace-nowrap">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={attentionOnly}
            onChange={(e) => setAttentionOnly(e.target.checked)}
          />
          注意が必要なものだけ
        </label>
        <p className="text-sm text-muted" role="status">
          {items.length}件中 {visible.length}件
        </p>
      </div>
      <div
        role="group"
        aria-label="種類で絞り込む（複数選択可）"
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          className="chip"
          aria-pressed={types.length === 0}
          onClick={() => setTypes([])}
        >
          すべての種類
        </button>
        {allTypes.map((t) => (
          <button
            key={t}
            type="button"
            className="chip inline-flex items-center gap-1.5"
            aria-pressed={types.includes(t)}
            onClick={() => toggleType(t)}
          >
            <svg viewBox="-10 -10 20 20" className="size-3.5" aria-hidden="true">
              <path d={shapeOf(t)} fill="currentColor" />
            </svg>
            {t} {items.filter((i) => i.type === t).length}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mt-8 text-muted">条件に合う概念はありません。</p>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ul className="border-t border-rule">
            {visible.map((i) => (
              <li
                key={i.id}
                {...hover(i.id)}
                className={`border-b border-rule px-2 py-3 ${active === i.id ? "bg-surface" : ""}`}
              >
                <Link href={i.href} className="link font-medium wrap-anywhere">
                  {i.title}
                </Link>
                <p className="mt-0.5 text-sm text-muted">
                  {i.type}・{TRUST_LABEL[i.trust]}
                </p>
                {i.attention.length > 0 && (
                  <p className="mt-0.5 text-sm text-attention">
                    ⚠ {i.attention.join("・")}
                  </p>
                )}
              </li>
            ))}
          </ul>

          <figure className="min-w-0 self-start lg:sticky lg:top-4">
            <div className="overflow-x-auto rounded-[var(--radius)] border border-rule">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="block w-full min-w-[34rem]"
                role="group"
                aria-label="概念間のリンクのグラフ"
              >
                <defs>
                  <marker
                    id="arrow"
                    viewBox="0 0 8 8"
                    refX="8"
                    refY="4"
                    markerWidth="8"
                    markerHeight="8"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
                  </marker>
                </defs>
                {links.map((e) => {
                  const a = shown.get(e.from)!;
                  const b = shown.get(e.to)!;
                  const d = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1);
                  const ux = (b.x - a.x) / d;
                  const uy = (b.y - a.y) / d;
                  const on = focus && (e.from === focus.id || e.to === focus.id);
                  return (
                    <line
                      key={`${e.from} ${e.to}`}
                      x1={a.x + ux * 9}
                      y1={a.y + uy * 9}
                      x2={b.x - ux * 12}
                      y2={b.y - uy * 12}
                      stroke={on ? "var(--color-accent)" : "var(--color-control)"}
                      strokeWidth={on ? 2 : 1}
                      opacity={focus && !on ? 0.2 : 1}
                      markerEnd="url(#arrow)"
                    />
                  );
                })}
                {visible.map((i) => (
                  <Link
                    key={i.id}
                    href={i.href}
                    aria-label={`${i.title}（${i.type}）`}
                    {...hover(i.id)}
                    style={{ opacity: focus && !near.has(i.id) ? 0.3 : 1 }}
                  >
                    <circle cx={i.x} cy={i.y} r={20} fill="transparent" />
                    <path
                      d={shapeOf(i.type)}
                      transform={`translate(${i.x} ${i.y})`}
                      strokeLinejoin="round"
                      fill={
                        i.attention.length ? "var(--color-paper)" : "var(--color-accent)"
                      }
                      stroke={
                        i.attention.length ? "var(--color-attention)" : "var(--color-accent)"
                      }
                      strokeWidth={3}
                    />
                    <text
                      x={i.x}
                      y={labelY(i)}
                      textAnchor="middle"
                      fontSize={12}
                      fill="var(--color-ink)"
                      stroke="var(--color-paper)"
                      strokeWidth={4}
                      paintOrder="stroke"
                    >
                      {shorten(i.title)}
                    </text>
                  </Link>
                ))}
              </svg>
            </div>
            <figcaption className="mt-3 min-h-16 text-sm text-muted">
              {focus ? (
                <>
                  <span className="font-medium text-ink">{focus.title}</span>（
                  {focus.type}）{focus.description && ` ${focus.description}`}
                </>
              ) : (
                <>
                  点の形は種類（上のボタンの印と同じ）、矢印は参照の向き。
                  <span className="text-accent">塗りつぶし</span>は問題なし、
                  <span className="text-attention">白抜き</span>
                  は注意が必要。項目に重ねると関係だけを強調します。
                </>
              )}
            </figcaption>
          </figure>
        </div>
      )}
    </>
  );
}
