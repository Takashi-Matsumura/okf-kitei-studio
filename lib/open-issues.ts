import type { Nodes, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { type Concept, ownerOf, plainText, readArticle } from "./okf.ts";

/** この目印の付いた見出しの中身を集める。目印は docs/okf-rules.md で決めている */
const ANCHORS = { "open-issues": "decide", legal: "confirm" } as const;

export type OpenIssue = {
  /** decide: 社内で決めること / confirm: 専門家に確かめること */
  kind: (typeof ANCHORS)[keyof typeof ANCHORS];
  /** 論点と案。文書に書かれた Markdown のまま */
  question: string;
  proposal?: string;
  /** none: 案がない / partial: 案の一部が未定 / full: 案がある。confirm では使わない */
  progress: "none" | "partial" | "full";
};
export type IssueGroup = {
  id: string;
  file: string;
  title: string;
  owner?: string;
  issues: OpenIssue[];
};

/** 脚注の定義は一覧にないので、番号だけが残らないよう取り除く */
const sliceOf = (body: string, nodes: Nodes[]) =>
  nodes.length === 0
    ? ""
    : body
        .slice(nodes[0].position!.start.offset, nodes.at(-1)!.position!.end.offset)
        .replace(/\[\^[^\]]+\]/g, "")
        .trim();

function progressOf(proposal: string | undefined): OpenIssue["progress"] {
  if (!proposal || proposal.startsWith("未定")) return "none";
  return proposal.includes("未定") ? "partial" : "full";
}

/** 表なら1行、箇条書きなら1項目を、1件として読む。どちらもなければ段落を読む */
function readItems(body: string, nodes: RootContent[]): { question: string; proposal?: string }[] {
  const items = nodes.flatMap((node) => {
    if (node.type === "list") {
      return node.children.map((item) => ({ question: sliceOf(body, item.children) }));
    }
    if (node.type !== "table") return [];
    const [head, ...rows] = node.children;
    const first = plainText(head.children[0]) === "番号" ? 1 : 0;
    return rows.map((row) => ({
      question: sliceOf(body, row.children[first]?.children ?? []),
      proposal: sliceOf(body, row.children[first + 1]?.children ?? []) || undefined,
    }));
  });
  if (items.length > 0) return items.filter((i) => i.question);
  return nodes.flatMap((n) => (n.type === "paragraph" ? [{ question: sliceOf(body, [n]) }] : []));
}

export function readIssues(body: string): OpenIssue[] {
  const { children } = unified().use(remarkParse).use(remarkGfm).parse(body);
  return children.flatMap((node, i) => {
    if (node.type !== "heading") return [];
    const id = readArticle(node)?.id;
    if (id !== "open-issues" && id !== "legal") return [];
    const rest = children.slice(i + 1);
    const end = rest.findIndex((n) => n.type === "heading" && n.depth <= node.depth);
    return readItems(body, end < 0 ? rest : rest.slice(0, end)).map((item) => ({
      kind: ANCHORS[id],
      ...item,
      progress: progressOf(item.proposal),
    }));
  });
}

/** 廃止済みを除き、論点のある文書だけを、読み込んだ順に返す */
export const openIssues = (concepts: Concept[]): IssueGroup[] =>
  concepts
    .filter((c) => c.status !== "deprecated")
    .map((c) => ({
      id: c.id,
      file: c.file,
      title: c.title,
      owner: ownerOf(c),
      // 一覧の画面では、同じ文書の中へのリンクにもファイル名が要る
      issues: readIssues(c.body.replaceAll("](#", `](${c.file.split("/").at(-1)}#`)),
    }))
    .filter((g) => g.issues.length > 0);

/** 一覧の絞り込み。URL の show に使う */
export const FILTERS = [
  { key: "decide", label: "決めること", match: (i: OpenIssue) => i.kind === "decide" },
  {
    key: "none",
    label: "案がないもの",
    match: (i: OpenIssue) => i.kind === "decide" && i.progress === "none",
  },
  {
    key: "proposed",
    label: "案があるもの",
    match: (i: OpenIssue) => i.kind === "decide" && i.progress !== "none",
  },
  { key: "confirm", label: "専門家に確かめること", match: (i: OpenIssue) => i.kind === "confirm" },
] as const;

export const filterIssues = (groups: IssueGroup[], match: (i: OpenIssue) => boolean) =>
  groups
    .map((g) => ({ ...g, issues: g.issues.filter(match) }))
    .filter((g) => g.issues.length > 0);
export const countIssues = (groups: IssueGroup[]) =>
  groups.reduce((sum, g) => sum + g.issues.length, 0);
