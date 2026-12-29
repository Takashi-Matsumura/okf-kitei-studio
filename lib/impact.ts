import type { Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { visitParents } from "unist-util-visit-parents";
import { type Bundle, type Concept, type Edge, pathFields, resolveTarget } from "./okf.ts";

/** 参照している箇所。heading は直前の見出し（例: 第3条（宿泊費）） */
export type Passage = { heading?: string; text: string; unlinked?: true };
export type Affected = {
  concept: Concept;
  /** 1 = 直接参照。2 以上は via を経由した間接参照 */
  distance: number;
  via: Concept;
  /** via への参照の種類（根拠、用語など）。不明なら空 */
  types: string[];
  passages: Passage[];
};
export type Impact = {
  direct: Affected[];
  /** 影響が伝わる種類の参照だけをたどった間接参照 */
  indirect: Affected[];
  /** つながってはいるが、参照の種類から影響しないとみなしたもの */
  excluded: Affected[];
  /** 名前は出てくるが、リンクが張られていない概念 */
  unlinked: { concept: Concept; passages: Passage[] }[];
};

/** 参照先が変わっても、参照元の内容には影響しない種類 */
const NOT_CARRYING = new Set(["手続き", "参考"]);

const FIELD_LABEL: Record<string, string> = {
  sources: "出典として記載",
  superseded_by: "後継として記載",
};

function plain(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "tableRow") return node.children.map(plain).join(" | ");
  return "children" in node ? node.children.map(plain).join("") : "";
}

/** 条件に合うノードを含む段落・表の行を、見出しとともに集める */
function passages(tree: Root, match: (node: Nodes) => boolean): Passage[] {
  const found = new Map<Nodes, Passage>();
  let heading: string | undefined;
  visitParents(tree, (node, ancestors) => {
    if (node.type === "heading") heading = plain(node);
    if (!match(node)) return;
    const block = [...ancestors, node]
      .reverse()
      .find((n) => ["paragraph", "tableRow", "heading"].includes(n.type));
    if (block) found.set(block, { heading, text: plain(block) });
  });
  return [...found.values()];
}

export function createImpact(bundle: Bundle) {
  const files = new Set(bundle.files);
  const ids = new Set(bundle.concepts.map((c) => c.id));
  const byId = new Map(bundle.concepts.map((c) => [c.id, c]));
  const trees = new Map(
    bundle.concepts.map((c) => [
      c.id,
      unified().use(remarkParse).use(remarkGfm).parse(c.body),
    ]),
  );
  // 廃止済みの規程は直す必要がないため、対象にも経由地にもしない
  const active = (id: string) => byId.get(id)!.status !== "deprecated";

  function references(from: Concept, to: string): Passage[] {
    const hits = (value: string) => {
      const t = resolveTarget(value, from.file, files, ids);
      return t.kind === "concept" && t.id === to;
    };
    const tree = trees.get(from.id)!;
    const labels = new Set<string>();
    visit(tree, "definition", (d) => {
      if (hits(d.url)) labels.add(d.identifier);
    });
    return [
      ...passages(
        tree,
        (n) =>
          (n.type === "link" && hits(n.url)) ||
          (n.type === "linkReference" && labels.has(n.identifier)),
      ),
      ...pathFields(from)
        .filter((f) => hits(f.value))
        .map((f) => ({ text: FIELD_LABEL[f.field] ?? `${f.field}に記載` })),
    ];
  }

  /**
   * 参照の種類。独自項目 `x-<作成者>-relations` のほか、標準の `sources` を「根拠」とみなす。
   * 種類がわからなければ空を返す。
   */
  function relationTypes(from: Concept, to: string): string[] {
    const hits = (value: unknown) => {
      if (typeof value !== "string") return false;
      const t = resolveTarget(value, from.file, files, ids);
      return t.kind === "concept" && t.id === to;
    };
    const key = Object.keys(from.frontmatter).find((k) => /^x-.+-relations$/.test(k));
    const listed = key ? from.frontmatter[key] : undefined;
    const types = (Array.isArray(listed) ? listed : []).flatMap((r) =>
      hits(r?.to) && typeof r.type === "string" ? [r.type] : [],
    );
    if (from.sources.some((s) => hits(s.resource))) types.push("根拠");
    return [...new Set(types)];
  }

  const typed = new Map(
    bundle.edges.map((e) => [e, relationTypes(byId.get(e.from)!, e.to)]),
  );
  /** 影響が伝わる参照か。種類が不明なら、見落とさないよう伝わるとみなす */
  const carries = (e: Edge) => {
    const types = typed.get(e)!;
    return types.length === 0 || types.some((t) => !NOT_CARRYING.has(t));
  };

  function affected(id: string, edges: Edge[]): Affected[] {
    const seen = new Set([id]);
    const result: Affected[] = [];
    let frontier = [id];
    for (let distance = 1; frontier.length > 0; distance++) {
      const next: string[] = [];
      for (const target of frontier) {
        for (const e of edges) {
          if (e.to !== target || seen.has(e.from) || !active(e.from)) continue;
          seen.add(e.from);
          next.push(e.from);
          const concept = byId.get(e.from)!;
          result.push({
            concept,
            distance,
            via: byId.get(target)!,
            types: typed.get(e)!,
            passages: references(concept, target),
          });
        }
      }
      frontier = next;
    }
    return result;
  }

  /** 直接参照と、種類で絞り込む前後の間接参照 */
  function trace(id: string) {
    const all = affected(id, bundle.edges);
    const direct = all.filter((a) => a.distance === 1);
    const directIds = new Set(direct.map((a) => a.concept.id));
    const indirect = affected(id, bundle.edges.filter(carries)).filter(
      (a) => !directIds.has(a.concept.id),
    );
    const kept = new Set(indirect.map((a) => a.concept.id));
    const excluded = all.filter((a) => a.distance > 1 && !kept.has(a.concept.id));
    return { direct, indirect, excluded };
  }

  /** 題名と、末尾の「（抜粋）」などを除いた短い題名。後者は他の概念と紛れない場合だけ使う */
  function names(c: Concept): string[] {
    const short = c.title.replace(/（[^（）]*）$/, "");
    const clash = bundle.concepts.some(
      (x) => x.id !== c.id && x.title.replace(/（[^（）]*）$/, "") === short,
    );
    return clash || !short ? [c.title] : [short];
  }

  return {
    /** 種類のわかる参照の数と、参照の総数 */
    coverage: {
      typed: [...typed.values()].filter((t) => t.length > 0).length,
      total: bundle.edges.length,
    },
    /** 直接・間接の件数だけを数える */
    count(id: string) {
      const { direct, indirect, excluded } = trace(id);
      return {
        direct: direct.length,
        indirect: indirect.length,
        before: indirect.length + excluded.length,
      };
    },
    of(id: string): Impact {
      const found = trace(id);
      const wanted = names(byId.get(id)!);
      const mentions = (c: Concept): Passage[] =>
        passages(
          trees.get(c.id)!,
          (n) => n.type === "text" && wanted.some((w) => n.value.includes(w)),
        ).map((p) => ({ ...p, unlinked: true }));
      // リンクのある文書でも、別の条文ではリンクなしで触れていることがある
      const direct = found.direct.map((a) => {
          const known = new Set(a.passages.map((p) => `${p.heading}\n${p.text}`));
          const rest = mentions(a.concept).filter(
            (p) => !known.has(`${p.heading}\n${p.text}`),
          );
          return { ...a, passages: [...a.passages, ...rest] };
        });
      const linked = new Set([id, ...direct.map((a) => a.concept.id)]);
      const unlinked = bundle.concepts
        .filter((c) => !linked.has(c.id) && active(c.id))
        .map((concept) => ({ concept, passages: mentions(concept) }))
        .filter((u) => u.passages.length > 0);
      // 名前が直接出てくる文書は、間接ではなく「リンクなし」として扱う
      const mentioned = new Set(unlinked.map((u) => u.concept.id));
      return {
        direct,
        unlinked,
        indirect: found.indirect.filter((a) => !mentioned.has(a.concept.id)),
        excluded: found.excluded.filter((a) => !mentioned.has(a.concept.id)),
      };
    },
  };
}
