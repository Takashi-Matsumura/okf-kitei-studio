"use client";

import Link from "next/link";
import { useState } from "react";
import { Graph, type Item } from "@/components/graph";
import { TypeIcon } from "@/components/type-icon";
import { TRUST_LABEL } from "@/lib/labels";
import type { Edge } from "@/lib/okf";

export function Explorer({
  items,
  edges,
}: {
  items: Item[];
  edges: Edge[];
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
  const toggleType = (t: string) =>
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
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
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
              <TypeIcon type={t} allTypes={allTypes} />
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

          <Graph
            items={visible}
            edges={edges}
            allTypes={allTypes}
            active={active}
            hover={hover}
          />
        </div>
      )}
    </>
  );
}
