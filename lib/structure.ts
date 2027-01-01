// 文書の上下。制度、規程・分掌、手順、よくある質問の順に具体的になる。用語は上下の外に置く。
// ブラウザ側でも使うので、ファイルを読む okf.ts は取り込まない。

/** 数が多く、ほかの文書を埋もれさせるため、一覧とグラフで分けて扱う種類 */
export const TERM = "用語";

export const LEVEL: Record<string, number> = { 制度: 0, 規程: 1, 分掌: 1, 手順: 2, よくある質問: 3 };
const ORDER = [...Object.keys(LEVEL), TERM];

/** 種類の並び順。決まりのない種類は、用語の前に名前の順で置く */
export function byType(a: string, b: string) {
  const rank = (t: string) => {
    const at = ORDER.indexOf(t);
    return t === TERM ? ORDER.length : at === -1 ? ORDER.length - 1 : at;
  };
  return rank(a) - rank(b) || a.localeCompare(b, "ja");
}

type Node = { id: string; title: string; type: string; parent?: string };
export type Row<T> = { item: T; depth: number };

/**
 * 制度ごとに、上の文書から順に並べる。all から位置を決め、shown に含まれるものだけを返す。
 * 間の文書が絞り込みで消えても、残った文書は同じ制度の下に置く
 */
export function structureOf<T extends Node>(all: T[], shown: ReadonlySet<string>) {
  const children = new Map<string, T[]>();
  const ids = new Set(all.map((i) => i.id));
  for (const i of all) {
    if (i.parent && ids.has(i.parent)) children.set(i.parent, [...(children.get(i.parent) ?? []), i]);
  }
  const sections: { label: string; rows: Row<T>[] }[] = [];
  const rest: Row<T>[] = [];
  const seen = new Set<string>();
  const walk = (item: T, depth: number, rows: Row<T>[]) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    const visible = shown.has(item.id);
    if (visible) rows.push({ item, depth });
    const next = (children.get(item.id) ?? []).toSorted((a, b) => byType(a.type, b.type));
    for (const c of next) walk(c, depth + Number(visible), rows);
  };
  const roots = all
    .filter((i) => !i.parent || !ids.has(i.parent))
    .toSorted((a, b) => byType(a.type, b.type));
  for (const r of roots) {
    if (LEVEL[r.type] !== 0) {
      walk(r, 0, rest);
      continue;
    }
    const rows: Row<T>[] = [];
    walk(r, 0, rows);
    if (rows.length > 0) sections.push({ label: r.title, rows });
  }
  // 上下が輪になった文書は、どこからもたどれない。消えないように、ここで拾う
  for (const i of all) walk(i, 0, rest);
  if (rest.length > 0) sections.push({ label: "制度とのつながりがないもの", rows: rest });
  return sections;
}
