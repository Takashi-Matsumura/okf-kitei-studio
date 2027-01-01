// 用語などのカテゴリ。増えても迷わないよう、一覧の見出しと、グラフのまとめ表示に使う。
import type { Edge } from "./okf.ts";
import { byType } from "./structure.ts";

type Node = { id: string; title: string; type: string; category?: string };

/** まとめた点の id。概念の id（ファイルのパス）と衝突しない形にする */
export const groupId = (category: string) => `category:${category}`;

/** カテゴリのある文書を、カテゴリごとに1つの点にまとめる。同じ点どうしの参照は除く */
export function groupByCategory(nodes: Node[], edges: Edge[]) {
  const groups = new Map<string, string[]>();
  /** 文書の id → グラフに描く点の id */
  const shownAs: Record<string, string> = {};
  for (const n of nodes) {
    shownAs[n.id] = n.category ? groupId(n.category) : n.id;
    if (n.category) groups.set(n.category, [...(groups.get(n.category) ?? []), n.id]);
  }
  const merged = new Map<string, Edge>();
  for (const e of edges) {
    const from = shownAs[e.from];
    const to = shownAs[e.to];
    if (from && to && from !== to) merged.set(`${from} ${to}`, { from, to });
  }
  return {
    groups: [...groups].map(([category, members]) => ({
      id: groupId(category),
      category,
      members,
    })),
    shownAs,
    edges: [...merged.values()],
  };
}

/** id の文書と、それに直接つながる文書 */
export const neighborsOf = (id: string, edges: Edge[]) =>
  new Set([id, ...edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []))]);

/**
 * 一覧を種類とカテゴリで区切る。カテゴリと同じ題名の文書は、入口として先頭に置く。
 * 種類が1つでカテゴリもなければ、区切らずに1つで返す
 */
export function sectionsOf<T extends Node>(
  items: T[],
): { label?: string; category?: string; items: T[] }[] {
  if (!items.some((i) => i.category) && new Set(items.map((i) => i.type)).size < 2)
    return [{ items }];
  const byName = (a: string, b: string) => a.localeCompare(b, "ja");
  return [...new Set(items.map((i) => i.type))].sort(byType).flatMap((type) => {
    const same = items.filter((i) => i.type === type);
    const categories = [...new Set(same.flatMap((i) => i.category ?? []))].sort(byName);
    if (categories.length === 0) return [{ label: type, items: same }];
    const rest = same.filter((i) => !i.category);
    return [
      ...categories.map((c) => ({
        label: `${type}：${c}`,
        category: c,
        items: same
          .filter((i) => i.category === c)
          .sort((a, b) => Number(b.title === c) - Number(a.title === c)),
      })),
      // 付け忘れに気づけるよう、まとめて示す
      ...(rest.length > 0 ? [{ label: `${type}：カテゴリなし`, items: rest }] : []),
    ];
  });
}
