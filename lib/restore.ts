// 文書を、更新履歴にある前の版の内容に戻す。
import { isDeepStrictEqual } from "node:util";
import { applyEdit, draftOf } from "./edit.ts";
import { type Bundle, parseConcept, readBundle } from "./okf.ts";

export type RestorePlan =
  | { kind: "same" }
  | { kind: "error"; error: string }
  /** warnings は、戻すことで増える警告 */
  | { kind: "ready"; raw: string; warnings: string[] };

/** 作成と確認の記録を除いた内容。人が読む部分が同じかを比べるために使う */
function contentOf(file: string, raw: string) {
  const { concept } = parseConcept(file, raw);
  if (!concept) return undefined;
  const rest = Object.entries(concept.frontmatter).filter(([k]) => k !== "generated" && k !== "verified");
  return { rest: Object.fromEntries(rest), body: draftOf(concept).body };
}

/**
 * version は戻したい版の原文。独自項目やコメントも含めてその版に戻し、generated だけを
 * 戻した人と時刻にする。確認の記録はそれより前になるので、信頼度は「未確認」になる（§5.3）。
 */
export function planRestore(
  name: string,
  bundle: Bundle,
  contents: ReadonlyMap<string, string>,
  file: string,
  version: string | undefined,
  editor: { name: string; at: number },
): RestorePlan {
  const old = version === undefined ? undefined : contentOf(file, version);
  if (version === undefined || !old) {
    return { kind: "error", error: "この版には、読み取れる文書がないため戻せません。" };
  }
  if (isDeepStrictEqual(old, contentOf(file, contents.get(file)!))) return { kind: "same" };
  const draft = draftOf(parseConcept(file, version).concept!);
  const result = applyEdit(file, version, draft, { ...editor, always: true });
  if (!result.ok) return { kind: "error", error: result.error };
  const known = new Set(bundle.warnings);
  const after = readBundle(name, new Map(contents).set(file, result.raw));
  return { kind: "ready", raw: result.raw, warnings: after.warnings.filter((w) => !known.has(w)) };
}
