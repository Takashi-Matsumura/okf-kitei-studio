"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Graph, type Item } from "@/components/graph";
import { Icon, type IconName } from "@/components/icon";
import { TypeIcon } from "@/components/type-icon";
import { groupByCategory, groupId, neighborsOf, sectionsOf } from "@/lib/category";
import { TRUST_LABEL } from "@/lib/labels";
import { MAX_POINTS } from "@/lib/initial-view";
import { fit, type Point3 } from "@/lib/layout";
import type { StudioView } from "@/lib/bundles";
import type { Edge } from "@/lib/okf";
import { byType, structureOf, TERM } from "@/lib/structure";

/** これより多いカテゴリは、ボタンを並べると一覧が画面の外に押し出されるので、選択欄にする */
const MAX_CHIPS = 12;

/** 一覧とグラフに出す範囲。用語は数が多いので、文書と分ける */
type Scope = "docs" | "terms" | "all";

export function Explorer({
  items,
  edges,
  category,
  categoryLinks,
  groupPositions,
  docPositions,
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
    /** 上位の文書の id */
    parent?: string;
  })[];
  edges: Edge[];
  /** 絞り込んでいるカテゴリ */
  category?: string;
  /** カテゴリで絞り込んだ一覧。category のないものは絞り込みなし */
  categoryLinks: { category?: string; href: string }[];
  /** カテゴリごとにまとめたときの、点の位置 */
  groupPositions: Record<string, Point3>;
  /** 用語を除いて描くときの、点の位置 */
  docPositions: Record<string, Point3>;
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

  const hasTerms = items.some((i) => i.type === TERM) && items.some((i) => i.type !== TERM);
  const [chosen, setChosen] = useState<Scope>("docs");
  // カテゴリは用語の分類なので、選ばれていれば用語を見ている
  const scope: Scope = !hasTerms ? "all" : category ? "terms" : chosen;
  const [bySystem, setBySystem] = useState(false);
  /** この文書が使っている用語だけに絞る */
  const [usedBy, setUsedBy] = useState("");
  const [opened, setOpened] = useState<string[]>([]);
  const [withTerms, setWithTerms] = useState(false);
  const choose = (next: Scope) => {
    setChosen(next);
    setTypes([]);
    setUsedBy("");
    if (category) router.push(categoryLinks.find((c) => !c.category)!.href, { scroll: false });
  };

  const q = query.trim().toLowerCase();
  const inScope = (i: Item, s: Scope) => s === "all" || (i.type === TERM) === (s === "terms");
  const used = usedBy
    ? neighborsOf(
        usedBy,
        edges.filter((e) => e.from === usedBy),
      )
    : undefined;
  const matched = items.filter(
    (i) =>
      (!attentionOnly || i.attention.length > 0) &&
      [i.id, i.title, i.description ?? "", ...i.tags].some((s) => s.toLowerCase().includes(q)),
  );
  const visible = matched.filter(
    (i) =>
      (category ? i.category === category : inScope(i, scope)) &&
      (!used || used.has(i.id)) &&
      (types.length === 0 || types.includes(i.type)),
  );
  // 探している言葉が、表示していない側にあることを知らせる
  const other: Scope = scope === "docs" ? "terms" : "docs";
  const elsewhere = q && scope !== "all" ? matched.filter((i) => inScope(i, other)).length : 0;
  /** 用語を使っている文書 */
  const termIds = new Set(items.filter((i) => i.type === TERM).map((i) => i.id));
  const usesTerms = new Set(edges.filter((e) => termIds.has(e.to)).map((e) => e.from));
  const users = items.filter((i) => !termIds.has(i.id) && usesTerms.has(i.id));
  // 絞り込みの操作は一覧にしかないので、ビューアを開いている間はすべて描く
  const near = selected && view !== "list" ? neighborsOf(selected, edges) : undefined;
  const aboutTerm = items.find((i) => i.id === selected)?.type === TERM;
  const canHideTerms = view !== "list" && hasTerms && !aboutTerm;
  const around = near && nearby ? items.filter((i) => near.has(i.id)) : items;
  const pool =
    view === "list"
      ? visible
      : canHideTerms && !withTerms
        ? around.filter((i) => i.type !== TERM)
        : around;
  const hasGroups = categoryLinks.length > 1;
  // 探しているものが決まっているときは、まとめずに1つずつ見せる
  const canGroup = view === "list" && hasGroups && scope !== "docs" && !category && !q && !used;
  const grouped = canGroup && grouping ? groupByCategory(pool, edges) : undefined;
  const points: Item[] = grouped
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
            attention: members.some((i) => i.attention.length > 0)
              ? ["注意が必要な文書を含む"]
              : [],
          };
        }),
      ].map((i) => ({ ...i, position: groupPositions[i.id] }))
    : pool.every((i) => i.type !== TERM)
      ? pool.map((i) => ({ ...i, position: docPositions[i.id] }))
      : pool;
  // 絞り込んだときに隅へ固まらないよう、描く分だけで枠に合わせる
  const fitted = fit(points.map((i) => i.position));
  const drawn = points.map((i, n) => ({ ...i, position: fitted[n] }));
  const shownId = (id?: string | null) => (id && grouped ? (grouped.shownAs[id] ?? id) : id);
  const allTypes = [...new Set(items.map((i) => i.type))].sort(byType);
  const listTypes = allTypes.filter((t) => scope === "all" || t !== TERM);
  const hasSystems = items.some((i) => i.type === "制度");
  const narrowed = Boolean(q || category || used || attentionOnly);
  const sections =
    scope === "docs" && hasSystems && bySystem
      ? structureOf(
          items.filter((i) => i.type !== TERM),
          new Set(visible.map((i) => i.id)),
        ).map((s) => ({ ...s, category: undefined }))
      : sectionsOf(visible).map((s) => ({
          label: s.label,
          category: s.category,
          rows: s.items.map((item) => ({ item, depth: 0 })),
        }));
  const toggleType = (t: string) =>
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  const showCategories = hasGroups && (scope === "terms" || !hasTerms);
  const labelOf = (c: string) => `${c} ${items.filter((i) => i.category === c).length}`;
  const hover = (id: string) => ({
    onMouseEnter: () => setActive(id),
    onMouseLeave: () => setActive(null),
    onFocus: () => setActive(id),
    onBlur: () => setActive(null),
  });

  const toolbar = canGroup ? (
    <Toggle checked={grouping} onChange={setGrouping}>
      用語をカテゴリごとにまとめる
    </Toggle>
  ) : near ? (
    <div className="flex flex-wrap gap-x-6">
      <Toggle checked={nearby} onChange={setNearby}>
        この文書とつながるものだけを表示
      </Toggle>
      {canHideTerms && (
        <Toggle checked={withTerms} onChange={setWithTerms}>
          用語も表示
        </Toggle>
      )}
    </div>
  ) : undefined;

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
            {hasTerms && (
              <div role="group" aria-label="表示する範囲" className="mb-3 flex flex-wrap gap-2">
                {(
                  [
                    ["docs", "文書"],
                    ["terms", "用語"],
                    ["all", "すべて"],
                  ] as const
                ).map(([s, label]) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    aria-pressed={scope === s}
                    onClick={() => choose(s)}
                  >
                    {label} {items.filter((i) => inScope(i, s)).length}
                  </button>
                ))}
              </div>
            )}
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
              {elsewhere > 0 && (
                <button type="button" className="link text-sm" onClick={() => choose(other)}>
                  {other === "terms" ? "用語" : "文書"}にも{elsewhere}件あります
                </button>
              )}
            </div>
            {scope !== "terms" && (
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
                {listTypes.map((t) => (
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
            )}
            {scope === "docs" && hasSystems && (
              <div
                role="group"
                aria-label="並べ方"
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                <span className="text-sm text-muted">並べ方</span>
                {[false, true].map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    className="chip"
                    aria-pressed={bySystem === on}
                    onClick={() => setBySystem(on)}
                  >
                    {on ? "制度ごと" : "種類ごと"}
                  </button>
                ))}
              </div>
            )}
            {scope === "terms" && (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">この文書が使う用語だけ</span>
                <select
                  className="control max-w-full"
                  value={usedBy}
                  onChange={(e) => setUsedBy(e.target.value)}
                >
                  <option value="">選ばない</option>
                  {users.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {showCategories && categoryLinks.length <= MAX_CHIPS && (
              <nav
                aria-label="カテゴリで絞り込む"
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                {categoryLinks.map((c) => (
                  <Link
                    key={c.category ?? ""}
                    className="chip inline-flex items-center"
                    href={c.href}
                    scroll={false}
                    // カテゴリを外しても、用語の一覧に残る
                    onNavigate={() => setChosen("terms")}
                    aria-current={c.category === category || undefined}
                  >
                    {c.category ? labelOf(c.category) : "すべてのカテゴリ"}
                  </Link>
                ))}
              </nav>
            )}
            {showCategories && categoryLinks.length > MAX_CHIPS && (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">カテゴリ</span>
                <select
                  className="control max-w-full"
                  value={category ?? ""}
                  onChange={(e) => {
                    setChosen("terms");
                    const to = categoryLinks.find((c) => (c.category ?? "") === e.target.value)!;
                    router.push(to.href, { scroll: false });
                  }}
                >
                  {categoryLinks.map((c) => (
                    <option key={c.category ?? ""} value={c.category ?? ""}>
                      {c.category ? labelOf(c.category) : "すべてのカテゴリ"}
                    </option>
                  ))}
                </select>
              </label>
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
                  {sections.map((s) => {
                    // 用語は、見出しだけを並べて、選んだものを開く
                    const folds = Boolean(s.category) && hasTerms && !narrowed;
                    const isOpen = !folds || opened.includes(s.label!);
                    return (
                      <tbody key={s.label ?? ""}>
                        {s.label && (
                          <tr className="border-b border-rule">
                            <th
                              colSpan={5}
                              scope="rowgroup"
                              className="px-2 pt-5 pb-2 font-semibold"
                            >
                              {folds ? (
                                <button
                                  type="button"
                                  className="link"
                                  aria-expanded={isOpen}
                                  onClick={() =>
                                    setOpened((prev) =>
                                      isOpen
                                        ? prev.filter((x) => x !== s.label)
                                        : [...prev, s.label!],
                                    )
                                  }
                                >
                                  <span aria-hidden>{isOpen ? "▾ " : "▸ "}</span>
                                  {s.label}
                                </button>
                              ) : (
                                s.label
                              )}
                              <span className="ml-2 font-normal text-muted">{s.rows.length}件</span>
                            </th>
                          </tr>
                        )}
                        {isOpen &&
                          s.rows.map(({ item: i, depth }) => (
                            <tr
                              key={i.id}
                              {...hover(i.id)}
                              className={`border-b border-rule align-top ${
                                active === i.id || selected === i.id ? "bg-surface" : ""
                              }`}
                            >
                              <th
                                scope="row"
                                className="min-w-40 px-2 py-2.5 font-medium"
                                style={
                                  depth > 0 ? { paddingLeft: `${0.5 + depth * 1.5}rem` } : undefined
                                }
                              >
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
                              <td className="px-2 py-2.5 whitespace-nowrap">
                                {TRUST_LABEL[i.trust]}
                              </td>
                              <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">
                                {i.due ?? "—"}
                              </td>
                              <td className="px-2 py-2.5 text-attention">
                                {i.attention.map((a, n) => (
                                  // 言葉の途中で折り返さない
                                  <span key={a} className="inline-block whitespace-nowrap">
                                    {n === 0 && "⚠ "}
                                    {a}
                                    {n < i.attention.length - 1 && "・"}
                                  </span>
                                ))}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    );
                  })}
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {drawn.length === 0 ? (
        <p className="text-muted">グラフに表示する概念はありません。</p>
      ) : drawn.length > MAX_POINTS ? (
        <div>
          {toolbar}
          <p className="text-muted">
            {drawn.length}件あり、グラフに描いても読み取れないため、省いています。
            {view === "list"
              ? "検索、種類、カテゴリで絞り込むと表示します。"
              : "表示する範囲を狭めるか、文書の中のリンクからたどってください。"}
          </p>
        </div>
      ) : (
        <Graph
          // 描く範囲が変わったら、名前が隠れにくい向きを選び直す
          key={scope}
          items={drawn}
          edges={grouped?.edges ?? edges}
          allTypes={allTypes}
          active={shownId(active) ?? null}
          selected={shownId(selected) ?? undefined}
          hover={hover}
          open={open}
          toolbar={toolbar}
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
