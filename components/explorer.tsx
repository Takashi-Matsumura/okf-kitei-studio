"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Graph, type Item } from "@/components/graph";
import { Icon, type IconName } from "@/components/icon";
import { TypeIcon } from "@/components/type-icon";
import { groupByCategory, groupId, neighborsOf, sectionsOf } from "@/lib/category";
import { TRUST_LABEL } from "@/lib/labels";
import { fit, type Point3 } from "@/lib/layout";
import type { StudioView } from "@/lib/bundles";
import type { Edge } from "@/lib/okf";

export function Explorer({
  items,
  edges,
  category,
  categoryLinks,
  groupPositions,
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
    category?: string;
  })[];
  edges: Edge[];
  /** 絞り込んでいるカテゴリ */
  category?: string;
  /** カテゴリで絞り込んだ一覧。category のないものは絞り込みなし */
  categoryLinks: { category?: string; href: string }[];
  /** カテゴリごとにまとめたときの、点の位置 */
  groupPositions: Record<string, Point3>;
  view: StudioView;
  /** 選んでいる文書の id */
  selected?: string;
  tabs: { view: StudioView; label: string; icon: IconName; href: string }[];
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
  const open = (id: string) => {
    const to =
      items.find((i) => i.id === id)?.studioHref ??
      categoryLinks.find((c) => c.category && groupId(c.category) === id)!.href;
    router.push(to, { scroll: false });
  };

  const [query, setQuery] = useState("");
  // 空なら種類で絞り込まない
  const [types, setTypes] = useState<string[]>([]);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  // 文書が増えると、すべてを描いても読み取れない。はじめは範囲を絞って描く
  const [grouping, setGrouping] = useState(true);
  const [nearby, setNearby] = useState(true);

  const q = query.trim().toLowerCase();
  const visible = items.filter(
    (i) =>
      (!category || i.category === category) &&
      (types.length === 0 || types.includes(i.type)) &&
      (!attentionOnly || i.attention.length > 0) &&
      [i.id, i.title, i.description ?? "", ...i.tags].some((s) =>
        s.toLowerCase().includes(q),
      ),
  );
  // 絞り込みの操作は一覧にしかないので、ビューアを開いている間はすべて描く
  const near = selected && view !== "list" ? neighborsOf(selected, edges) : undefined;
  const pool = view === "list" ? visible : near && nearby ? items.filter((i) => near.has(i.id)) : items;
  const hasGroups = categoryLinks.length > 1;
  // 探しているものが決まっているときは、まとめずに1つずつ見せる
  const canGroup = view === "list" && hasGroups && !category && !q;
  const grouped = canGroup && grouping ? groupByCategory(pool, edges) : undefined;
  const scope: Item[] = grouped
    ? [
        ...pool.filter((i) => !i.category),
        ...grouped.groups.map((g) => {
          const members = pool.filter((i) => g.members.includes(i.id));
          return {
            id: g.id,
            href: categoryLinks.find((c) => c.category === g.category)!.href,
            title: `${g.category}（${members.length}件）`,
            type: "カテゴリ",
            description: `${members.map((i) => i.title).join("、")}。選ぶと、この中だけを表示します。`,
            tags: [],
            trust: "unverified" as const,
            attention: members.some((i) => i.attention.length > 0) ? ["注意が必要な文書を含む"] : [],
          };
        }),
      ].map((i) => ({ ...i, position: groupPositions[i.id] }))
    : pool;
  // 絞り込んだときに隅へ固まらないよう、描く分だけで枠に合わせる
  const fitted = fit(scope.map((i) => i.position));
  const drawn = scope.map((i, n) => ({ ...i, position: fitted[n] }));
  const shownId = (id?: string | null) => (id && grouped ? (grouped.shownAs[id] ?? id) : id);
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
    <div className="mt-8 grid gap-8 lg:grid-cols-2">
      <div ref={pane} className="min-w-0">
        <nav aria-label="左側の表示" className="mb-4 flex gap-6 border-b border-rule">
          {tabs.map((t) => (
            <Link
              key={t.view}
              href={t.href}
              scroll={false}
              className="tab inline-flex items-center gap-1.5"
              // エディタはビューアの中の切り替えとして扱う
              aria-current={(t.view === "list") === (view === "list") ? "page" : undefined}
            >
              <Icon name={t.icon} />
              {t.label}
            </Link>
          ))}
        </nav>
        {view !== "list" ? (
          children
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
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
            {hasGroups && (
              <nav aria-label="カテゴリで絞り込む" className="mt-3 flex flex-wrap items-center gap-2">
                {categoryLinks.map((c) => (
                  <Link
                    key={c.category ?? ""}
                    className="chip inline-flex items-center"
                    href={c.href}
                    scroll={false}
                    aria-current={c.category === category || undefined}
                  >
                    {c.category
                      ? `${c.category} ${items.filter((i) => i.category === c.category).length}`
                      : "すべてのカテゴリ"}
                  </Link>
                ))}
              </nav>
            )}
            {visible.length === 0 ? (
              <p className="mt-6 text-muted">条件に合う概念はありません。</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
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
                  {sectionsOf(visible).map((s) => (
                    <tbody key={s.label ?? ""}>
                      {s.label && (
                        <tr className="border-b border-rule">
                          <th colSpan={5} scope="rowgroup" className="px-2 pt-5 pb-2 font-semibold">
                            {s.label}
                            <span className="ml-2 font-normal text-muted">{s.items.length}件</span>
                          </th>
                        </tr>
                      )}
                      {s.items.map((i) => (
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
                  ))}
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {drawn.length === 0 ? (
        <p className="text-muted">グラフに表示する概念はありません。</p>
      ) : (
        <Graph
          items={drawn}
          edges={grouped?.edges ?? edges}
          allTypes={allTypes}
          active={shownId(active) ?? null}
          selected={shownId(selected) ?? undefined}
          hover={hover}
          open={open}
          toolbar={
            canGroup ? (
              <Toggle checked={grouping} onChange={setGrouping}>
                用語をカテゴリごとにまとめる
              </Toggle>
            ) : near ? (
              <Toggle checked={nearby} onChange={setNearby}>
                この文書とつながる文書だけを表示（{items.length}件中 {near.size}件）
              </Toggle>
            ) : undefined
          }
        />
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="mb-3 flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-accent"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}
