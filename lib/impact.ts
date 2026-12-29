import type { Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { visitParents } from "unist-util-visit-parents";
import { type Bundle, type Concept, pathFields, resolveTarget } from "./okf.ts";

/** 参照している箇所。heading は直前の見出し（例: 第3条（宿泊費）） */
export type Passage = { heading?: string; text: string; unlinked?: true };
export type Affected = {
  concept: Concept;
  /** 1 = 直接参照。2 以上は via を経由した間接参照 */
  distance: number;
  via: Concept;
  passages: Passage[];
};
export type Impact = {
  direct: Affected[];
  indirect: Affected[];
  /** 名前は出てくるが、リンクが張られていない概念 */
  unlinked: { concept: Concept; passages: Passage[] }[];
};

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

  function affected(id: string): Affected[] {
    const seen = new Set([id]);
    const result: Affected[] = [];
    let frontier = [id];
    for (let distance = 1; frontier.length > 0; distance++) {
      const next: string[] = [];
      for (const target of frontier) {
        for (const { from } of bundle.edges.filter((e) => e.to === target)) {
          if (seen.has(from) || !active(from)) continue;
          seen.add(from);
          next.push(from);
          const concept = byId.get(from)!;
          result.push({
            concept,
            distance,
            via: byId.get(target)!,
            passages: references(concept, target),
          });
        }
      }
      frontier = next;
    }
    return result;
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
    /** 直接・間接の件数だけを数える */
    count(id: string) {
      const all = affected(id);
      const direct = all.filter((a) => a.distance === 1).length;
      return { direct, indirect: all.length - direct };
    },
    of(id: string): Impact {
      const all = affected(id);
      const wanted = names(byId.get(id)!);
      const mentions = (c: Concept): Passage[] =>
        passages(
          trees.get(c.id)!,
          (n) => n.type === "text" && wanted.some((w) => n.value.includes(w)),
        ).map((p) => ({ ...p, unlinked: true }));
      // リンクのある文書でも、別の条文ではリンクなしで触れていることがある
      const direct = all
        .filter((a) => a.distance === 1)
        .map((a) => {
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
      const mentioned = new Set(unlinked.map((u) => u.concept.id));
      return {
        direct,
        unlinked,
        indirect: all.filter((a) => a.distance > 1 && !mentioned.has(a.concept.id)),
      };
    },
  };
}
