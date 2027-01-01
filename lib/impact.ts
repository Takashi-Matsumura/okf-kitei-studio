import type { Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { visitParents } from "unist-util-visit-parents";
import {
  type Bundle,
  type Concept,
  type Edge,
  findArticle,
  pathFields,
  plainText,
  readArticle,
  relationsOf,
  resolveTarget,
} from "./okf.ts";
import { TERM } from "./structure.ts";

/** 参照している箇所。heading は直前の見出し（例: 第3条（宿泊費）） */
export type Passage = {
  heading?: string;
  text: string;
  /** この箇所が属する条の目印（なければ article-3 など）。条の外なら undefined */
  article?: string;
  /** 参照先として指定された条の目印。条の指定がないリンクは undefined */
  targets: (string | undefined)[];
  unlinked?: true;
};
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
  /** 直接参照しているが、調べている条とは別の条だけを指しているもの */
  otherArticles: Affected[];
  /** 影響が伝わる参照だけをたどった間接参照 */
  indirect: Affected[];
  /** つながってはいるが、参照の種類や条から影響しないとみなしたもの */
  excluded: Affected[];
  /** 名前は出てくるが、リンクが張られていない概念 */
  unlinked: { concept: Concept; passages: Passage[] }[];
};
export type Options = {
  /** 参照の種類で絞り込む */
  types?: boolean;
  /** 条の指定で絞り込む */
  articles?: boolean;
};

/** 参照先が変わっても、参照元の内容には影響しない種類 */
// 制度は全体像だけを書くので、1つの規程の変更が、制度を通ってほかの規程に広がることはない
const NOT_CARRYING = new Set(["手続き", "参考", "下位"]);

const FIELD_LABEL: Record<string, string> = {
  sources: "出典として記載",
  superseded_by: "後継として記載",
};

const parse = (body: string) => unified().use(remarkParse).use(remarkGfm).parse(body);

/** 条件に合うノードを含む段落・表の行を、見出しとともに集める */
function passages(
  tree: Root,
  match: (node: Nodes) => { target?: string } | undefined,
): Passage[] {
  const found = new Map<Nodes, Passage>();
  let heading: string | undefined;
  let article: { id: string; depth: number } | undefined;
  visitParents(tree, (node, ancestors) => {
    if (node.type === "heading") {
      heading = plainText(node).trim();
      const found = readArticle(node);
      if (found) article = { id: found.id, depth: node.depth };
      else if (article && node.depth <= article.depth) article = undefined;
    }
    const hit = match(node);
    if (!hit) return;
    const block = [...ancestors, node]
      .reverse()
      .find((n) => ["paragraph", "tableRow", "heading"].includes(n.type));
    if (!block) return;
    const passage = found.get(block) ?? {
      heading,
      text: plainText(block),
      article: article?.id,
      targets: [],
    };
    if (!passage.targets.includes(hit.target)) passage.targets.push(hit.target);
    found.set(block, passage);
  });
  return [...found.values()];
}

export function createImpact(
  bundle: Bundle,
  { types: useTypes = true, articles: useArticles = true }: Options = {},
) {
  const files = new Set(bundle.files);
  const ids = new Set(bundle.concepts.map((c) => c.id));
  const byId = new Map(bundle.concepts.map((c) => [c.id, c]));
  const trees = new Map(bundle.concepts.map((c) => [c.id, parse(c.body)]));
  // 廃止済みの規程は直す必要がないため、対象にも経由地にもしない
  const active = (id: string) => byId.get(id)!.status !== "deprecated";

  /** value が to を指していれば、指定された条とともに返す */
  function hit(value: unknown, from: Concept, to: string) {
    if (typeof value !== "string") return undefined;
    const t = resolveTarget(value, from.file, files, ids);
    if (t.kind !== "concept" || t.id !== to) return undefined;
    // 見つからない条への参照は、見落とさないよう文書全体への参照として扱う
    return { target: findArticle(bundle.articles[to], t.fragment)?.id };
  }

  function references(from: Concept, to: string): Passage[] {
    const tree = trees.get(from.id)!;
    const labels = new Map<string, { target?: string }>();
    visit(tree, "definition", (d) => {
      const h = hit(d.url, from, to);
      if (h) labels.set(d.identifier, h);
    });
    return [
      ...passages(tree, (n) =>
        n.type === "link"
          ? hit(n.url, from, to)
          : n.type === "linkReference"
            ? labels.get(n.identifier)
            : undefined,
      ),
      ...pathFields(from).flatMap((f) => {
        const h = hit(f.value, from, to);
        const text = FIELD_LABEL[f.field] ?? `${f.field}に記載`;
        return h ? [{ text, targets: [h.target] }] : [];
      }),
    ];
  }

  /**
   * 参照の種類。独自項目 `x-<作成者>-relations` のほか、標準の `sources` を「根拠」とみなす。
   * 種類がわからなければ空を返す。
   */
  function relationTypes(from: Concept, to: string): string[] {
    const types = relationsOf(from).flatMap((r) => (hit(r.to, from, to) ? [r.type] : []));
    if (from.sources.some((s) => hit(s.resource, from, to))) types.push("根拠");
    return [...new Set(types)];
  }

  type Link = Edge & { types: string[]; passages: Passage[] };
  const links: Link[] = bundle.edges.map((e) => ({
    ...e,
    types: relationTypes(byId.get(e.from)!, e.to),
    passages: references(byId.get(e.from)!, e.to),
  }));

  /** 参照先の id → その文書への参照 */
  const incoming = new Map<string, Link[]>();
  for (const l of links) incoming.set(l.to, [...(incoming.get(l.to) ?? []), l]);

  /** 種類が不明なら、見落とさないよう影響が伝わるとみなす */
  const carries = (l: Link) =>
    l.types.length === 0 || l.types.some((t) => !NOT_CARRYING.has(t));
  /** 変わった条を指している箇所。どちらかに条の指定がなければ、関係するとみなす */
  const pointing = (l: Link, article?: string) =>
    l.passages.filter((p) =>
      p.targets.some((t) => !article || t === undefined || t === article),
    );

  /** 変更された「文書と条」から、参照元の「文書と条」へ順にたどる */
  function walk(id: string, article: string | undefined, narrow: Options): Affected[] {
    const result = new Map<string, Affected>();
    const seen = new Set([`${id}#${article ?? ""}`]);
    let frontier = [{ id, article }];
    for (let distance = 1; frontier.length > 0; distance++) {
      const next: typeof frontier = [];
      for (const target of frontier) {
        for (const l of incoming.get(target.id) ?? []) {
          if (l.from === id || !active(l.from)) continue;
          if (narrow.types && !carries(l)) continue;
          const hits = narrow.articles ? pointing(l, target.article) : l.passages;
          if (hits.length === 0) continue;
          if (!result.has(l.from)) {
            result.set(l.from, {
              concept: byId.get(l.from)!,
              distance,
              via: byId.get(target.id)!,
              types: l.types,
              passages: hits,
            });
          }
          for (const p of hits) {
            const state = `${l.from}#${p.article ?? ""}`;
            if (seen.has(state)) continue;
            seen.add(state);
            next.push({ id: l.from, article: p.article });
          }
        }
      }
      frontier = next;
    }
    return [...result.values()];
  }

  function trace(id: string, article?: string) {
    const all = walk(id, undefined, {});
    const linked = all.filter((a) => a.distance === 1);
    const linkedIds = new Set(linked.map((a) => a.concept.id));
    const direct: Affected[] = [];
    const otherArticles: Affected[] = [];
    for (const a of linked) {
      const l = incoming.get(id)!.find((x) => x.from === a.concept.id)!;
      const hits = useArticles ? pointing(l, article) : l.passages;
      if (hits.length) direct.push({ ...a, passages: hits });
      else otherArticles.push(a);
    }
    const indirect = walk(id, article, {
      types: useTypes,
      articles: useArticles,
    }).filter((a) => !linkedIds.has(a.concept.id));
    const kept = new Set(indirect.map((a) => a.concept.id));
    const excluded = all.filter((a) => a.distance > 1 && !kept.has(a.concept.id));
    return { direct, otherArticles, indirect, excluded };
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
      typed: links.filter((l) => l.types.length > 0).length,
      total: links.length,
    },
    /** 直接・間接の件数だけを数える。before は絞り込む前の間接の件数 */
    count(id: string, article?: string) {
      const { direct, indirect, excluded } = trace(id, article);
      return {
        direct: direct.length,
        indirect: indirect.length,
        before: indirect.length + excluded.length,
      };
    },
    /** id の文書（または条）が使っている用語。意味を変えたときは、用語の説明も直すことがある */
    termsUsedBy(id: string, article?: string): { concept: Concept; passages: Passage[] }[] {
      return links
        .filter((l) => l.from === id && byId.get(l.to)!.type === TERM && active(l.to))
        .map((l) => ({
          concept: byId.get(l.to)!,
          passages: l.passages.filter((p) => !article || p.article === article),
        }))
        .filter((u) => u.passages.length > 0);
    },
    of(id: string, article?: string): Impact {
      const found = trace(id, article);
      const wanted = names(byId.get(id)!);
      // 「部長」を探すときに「本部長」を拾わないよう、その名前を含む長い題名を先に除く
      const longer = bundle.concepts
        .flatMap(names)
        .filter((n) => wanted.some((w) => n !== w && n.includes(w)))
        .sort((a, b) => b.length - a.length);
      const mentioned = (text: string) => {
        const rest = longer.reduce((t, n) => t.replaceAll(n, "\n"), text);
        return wanted.some((w) => rest.includes(w));
      };
      const mentions = (c: Concept): Passage[] =>
        passages(trees.get(c.id)!, (n) =>
          n.type === "text" && mentioned(n.value) ? {} : undefined,
        ).map((p) => ({ ...p, unlinked: true }));
      // リンクのある文書でも、別の条文ではリンクなしで触れていることがある
      const direct = found.direct.map((a) => {
        const key = (p: Passage) => `${p.heading}\n${p.text}`;
        const known = new Set(references(a.concept, id).map(key));
        const rest = mentions(a.concept).filter((p) => !known.has(key(p)));
        return { ...a, passages: [...a.passages, ...rest] };
      });
      const linked = new Set([
        id,
        ...[...found.direct, ...found.otherArticles].map((a) => a.concept.id),
      ]);
      const unlinked = bundle.concepts
        .filter((c) => !linked.has(c.id) && active(c.id))
        .map((concept) => ({ concept, passages: mentions(concept) }))
        .filter((u) => u.passages.length > 0);
      // 名前が直接出てくる文書は、間接ではなく「リンクなし」として扱う
      const unlinkedIds = new Set(unlinked.map((u) => u.concept.id));
      return {
        direct,
        otherArticles: found.otherArticles,
        unlinked,
        indirect: found.indirect.filter((a) => !unlinkedIds.has(a.concept.id)),
        excluded: found.excluded.filter((a) => !unlinkedIds.has(a.concept.id)),
      };
    },
  };
}
