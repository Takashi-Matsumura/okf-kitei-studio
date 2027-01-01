// 文書の上下を、参照の種類から読み取る。
import { type Bundle, type Concept, relationsOf, resolveTarget } from "./okf.ts";
import { LEVEL } from "./structure.ts";

/**
 * 文書の id → 上位の文書の id。次の順に読む
 * 1. 下の文書に書かれた「上位」
 * 2. 上の文書に書かれた「下位」。確認済みの規程を書き換えずに、制度とつなぐために使う
 * 3. 「根拠」（標準の sources を含む）のうち、より上の種類の文書を指すもの
 */
export function parentsOf(bundle: Bundle): Record<string, string[]> {
  const files = new Set(bundle.files);
  const types = new Map(bundle.concepts.map((c) => [c.id, c.type]));
  const ids = new Set(types.keys());
  const targets = (c: Concept, values: string[]) =>
    values.flatMap((v) => {
      const t = resolveTarget(v, c.file, files, ids);
      return t.kind === "concept" && t.id !== c.id ? [t.id] : [];
    });
  const related = (c: Concept, type: string) =>
    targets(
      c,
      relationsOf(c)
        .filter((r) => r.type === type)
        .map((r) => r.to),
    );
  const claimed = bundle.concepts.flatMap((c) =>
    related(c, "下位").map((child) => ({ child, parent: c.id })),
  );
  return Object.fromEntries(
    bundle.concepts.map((c) => {
      const basis = [
        ...related(c, "根拠"),
        ...targets(
          c,
          c.sources.flatMap((s) => s.resource ?? []),
        ),
      ].filter((id) => LEVEL[types.get(id)!] < LEVEL[c.type]);
      const above = claimed.filter((x) => x.child === c.id).map((x) => x.parent);
      return [c.id, [...new Set([...related(c, "上位"), ...above, ...basis])]];
    }),
  );
}
