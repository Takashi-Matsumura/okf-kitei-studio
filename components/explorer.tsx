"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Graph, type Item } from "@/components/graph";
import { TypeIcon } from "@/components/type-icon";
import { TRUST_LABEL } from "@/lib/labels";
import type { StudioView } from "@/lib/bundles";
import type { Edge } from "@/lib/okf";

export function Explorer({
  items,
  edges,
  view,
  selected,
  tabs,
  children,
}: {
  items: (Item & {
    /** 左側に表示するときの URL */
    studioHref: string;
    /** 再確認の期限 */
    due?: string;
  })[];
  edges: Edge[];
  view: StudioView;
  /** 選んでいる文書の id */
  selected?: string;
  tabs: { view: StudioView; label: string; href: string }[];
  /** ビューアまたはエディタ */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pane = useRef<HTMLDivElement>(null);
  const shown = useRef(`${view} ${selected}`);
  useEffect(() => {
    const now = `${view} ${selected}`;
    if (shown.current === now) return;
    shown.current = now;
    // 条へのリンクは、その条まで移動させる
    if (location.hash) return;
    // 前の文書を読み進めていた場合や、グラフが下にある狭い画面では、先頭まで戻す
    const el = pane.current!;
    if (el.getBoundingClientRect().top < 0) el.scrollIntoView();
  }, [view, selected]);
  const open = (id: string) =>
    router.push(items.find((i) => i.id === id)!.studioHref, { scroll: false });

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

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <div ref={pane} className="min-w-0">
          <nav aria-label="左側の表示" className="mb-4 flex flex-wrap items-center gap-2">
            {tabs.map((t) => (
              <Link
                key={t.view}
                href={t.href}
                scroll={false}
                className="chip inline-flex items-center"
                aria-current={t.view === view ? "page" : undefined}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          {view !== "list" ? (
            children
          ) : visible.length === 0 ? (
            <p className="text-muted">条件に合う概念はありません。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-muted">
                  <tr className="border-b border-rule">
                    {["題名", "種類", "信頼度", "再確認の期限", "注意"].map((h) => (
                      <th key={h} scope="col" className="px-2 py-2 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((i) => (
                    <tr
                      key={i.id}
                      {...hover(i.id)}
                      className={`border-b border-rule align-top ${
                        active === i.id || selected === i.id ? "bg-surface" : ""
                      }`}
                    >
                      <th scope="row" className="min-w-40 px-2 py-2.5 font-medium">
                        <Link
                          href={i.href}
                          className="link"
                          aria-current={selected === i.id || undefined}
                          onNavigate={(e) => {
                            e.preventDefault();
                            open(i.id);
                          }}
                        >
                          {i.title}
                        </Link>
                      </th>
                      <td className="px-2 py-2.5 whitespace-nowrap">{i.type}</td>
                      <td className="px-2 py-2.5 whitespace-nowrap">{TRUST_LABEL[i.trust]}</td>
                      <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">{i.due ?? "—"}</td>
                      <td className="px-2 py-2.5 text-attention">
                        {i.attention.length > 0 && `⚠ ${i.attention.join("・")}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {visible.length === 0 ? (
          <p className="text-muted">グラフに表示する概念はありません。</p>
        ) : (
          <Graph
            items={visible}
            edges={edges}
            allTypes={allTypes}
            active={active}
            selected={selected}
            hover={hover}
            open={open}
          />
        )}
      </div>
    </>
  );
}
