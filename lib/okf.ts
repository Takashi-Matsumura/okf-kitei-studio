// OKF v0.3 の読み込み処理。§ は SPEC.md の節番号。
import fs from "node:fs";
import path from "node:path";
import type { Heading, Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { parse as parseYaml } from "yaml";

type Mapping = Record<string, unknown>;

export type Actor = { by: string; at?: string };
export type Source = {
  id?: string;
  title?: string;
  resource: string;
  author?: string;
  lastModified?: string;
  usageCount?: number;
};
export type Trust = "human" | "machine" | "unverified";
export type Freshness = "none" | "fresh" | "stale" | "malformed";

export type Concept = {
  id: string;
  file: string;
  type: string;
  title: string;
  description?: string;
  resource?: string;
  tags: string[];
  status: string;
  supersededBy?: string;
  generated?: Actor;
  verified: { by: string; at: string; current: boolean }[];
  trust: Trust;
  staleAfter?: string;
  sources: Source[];
  frontmatter: Mapping;
  body: string;
};

/** 参照先として指定できる見出し */
export type Article = {
  /** 目印（`<a id>`）。なければ条番号から作った article-3 など */
  id: string;
  /** 条番号から作った article-3 など。条でない見出しにはない */
  number?: string;
  heading: string;
};

export type Edge = { from: string; to: string };
export type Bundle = {
  title: string;
  description?: string;
  okfVersion?: string;
  license?: string;
  concepts: Concept[];
  /** バンドル内の全ファイル（bundle root からの相対パス） */
  files: string[];
  edges: Edge[];
  /** 概念ごとの、参照先として指定できる見出し */
  articles: Record<string, Article[]>;
  warnings: string[];
};

export type Target =
  | { kind: "external"; url: string }
  | { kind: "concept"; id: string; fragment?: string }
  | { kind: "file"; path: string }
  | { kind: "missing"; path: string }
  | { kind: "outside" };

const isMapping = (v: unknown): v is Mapping =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** §11.2: null・空文字は「キーなし」と同じ */
function text(v: unknown): string | undefined {
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/** §11.2: リスト項目に単一値が来たら 1 件のリストとして扱う */
function list(v: unknown): unknown[] {
  if (v === null || v === undefined || v === "") return [];
  return Array.isArray(v) ? v : [v];
}

/** §5: オフセット付き date-time か date のみを受け付ける。それ以外は undefined */
export function parseTimestamp(v: string | undefined): number | undefined {
  const m = v?.match(
    /^(\d{4}-\d{2}-\d{2})(?:[Tt ](\d{2}:\d{2}:\d{2}(?:\.\d+)?)([Zz]|[+-]\d{2}:\d{2}))?$/,
  );
  if (!m) return undefined;
  const day = Date.parse(`${m[1]}T00:00:00Z`);
  // 2026-02-30 のような存在しない日付が繰り上がるのを防ぐ
  if (Number.isNaN(day) || new Date(day).toISOString().slice(0, 10) !== m[1]) {
    return undefined;
  }
  if (!m[2]) return day;
  const at = Date.parse(`${m[1]}T${m[2]}${m[3].toUpperCase()}`);
  return Number.isNaN(at) ? undefined : at;
}

/** §4: 先頭行と終端行がちょうど `---` のブロックだけを frontmatter とみなす */
export function splitFrontmatter(raw: string): {
  data?: Mapping;
  body: string;
  error?: string;
} {
  const m = raw.match(/^---\r?\n([\s\S]*?)(?:^|\r?\n)---(?:\r?\n|$)/);
  if (!m) return { body: raw };
  const body = raw.slice(m[0].length);
  try {
    const data: unknown = parseYaml(m[1], { version: "1.2", schema: "core" });
    return isMapping(data)
      ? { data, body }
      : { body, error: "frontmatter がマッピングではありません" };
  } catch (e) {
    const reason = e instanceof Error ? e.message.split("\n")[0] : String(e);
    return { body, error: `YAML を解析できません: ${reason}` };
  }
}

/** §5.3: 内容の最終更新以降に行われた確認だけを信頼度に数える */
function readTrust(data: Mapping) {
  const g = isMapping(data.generated) ? data.generated : undefined;
  const by = text(g?.by);
  const generated = by ? { by, at: text(g?.at) } : undefined;
  const generatedAt = parseTimestamp(generated?.at);
  const verified = list(data.verified).flatMap((v) => {
    if (!isMapping(v)) return [];
    const by = text(v.by);
    const at = text(v.at);
    const time = parseTimestamp(at);
    if (!by || !at || time === undefined) return [];
    // generated.at が読めない場合は、信頼度を高く見せない側に倒す
    const current =
      !generated || (generatedAt !== undefined && time >= generatedAt);
    return [{ by, at, current }];
  });
  const now = verified.filter((v) => v.current);
  const trust: Trust = now.some((v) => /^human:./.test(v.by))
    ? "human"
    : now.length
      ? "machine"
      : "unverified";
  return { generated, verified, trust };
}

export function parseConcept(
  file: string,
  raw: string,
): { concept?: Concept; warning?: string } {
  const { data, body, error } = splitFrontmatter(raw);
  if (error) return { warning: `${file}: ${error}` };
  const type = text(data?.type);
  if (!data || !type) {
    return { warning: `${file}: type がないため、概念として扱いません` };
  }
  const id = file.slice(0, -3);
  return {
    concept: {
      id,
      file,
      type,
      title: text(data.title) ?? path.posix.basename(id),
      description: text(data.description),
      resource: text(data.resource),
      tags: list(data.tags).flatMap((t) => text(t) ?? []),
      status: text(data.status) ?? "stable",
      supersededBy: text(data.superseded_by),
      ...readTrust(data),
      staleAfter: text(data.stale_after),
      sources: list(data.sources).flatMap((s) => {
        const resource = isMapping(s) ? text(s.resource) : undefined;
        if (!isMapping(s) || !resource) return [];
        return [
          {
            resource,
            id: text(s.id),
            title: text(s.title),
            author: text(s.author),
            lastModified: text(s.last_modified),
            usageCount:
              typeof s.usage_count === "number" ? s.usage_count : undefined,
          },
        ];
      }),
      frontmatter: data,
      body,
    },
  };
}

/** §5.5: 解析できない値を「期限内」とみなさない */
export function freshness(
  staleAfter: string | undefined,
  now: number,
): Freshness {
  if (!staleAfter) return "none";
  const at = parseTimestamp(staleAfter);
  if (at === undefined) return "malformed";
  return now >= at ? "stale" : "fresh";
}

/** 見出しなどの文字だけを取り出す */
export function plainText(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "tableRow") return node.children.map(plainText).join(" | ");
  return "children" in node ? node.children.map(plainText).join("") : "";
}

/**
 * 「第3条（宿泊費）」→ article-3、「第3条の2」→ article-3-2。
 * OKF は `#` の指す先を定めていないため、このビューア独自の取り決め。
 */
export function articleId(heading: string): string | undefined {
  const m = heading.normalize("NFKC").match(/^\s*第(\d+)条(?:の(\d+))?/);
  return m ? `article-${m[1]}${m[2] ? `-${m[2]}` : ""}` : undefined;
}

const ANCHOR = /^<a id="([A-Za-z][\w-]*)">$/;
export const isAnchorHtml = (n: Nodes) =>
  n.type === "html" && (ANCHOR.test(n.value) || n.value === "</a>");

/**
 * 見出しを、参照先として指定できる形で読む。条番号が変わっても参照が切れないよう、
 * `# 第3条（宿泊費） <a id="lodging"></a>` の目印を条番号より優先する。
 */
export function readArticle(node: Heading): Article | undefined {
  const heading = plainText(node).trim();
  const number = articleId(heading);
  const anchor = node.children
    .map((c) => (c.type === "html" ? c.value.match(ANCHOR)?.[1] : undefined))
    .find(Boolean);
  const id = anchor ?? number;
  return id ? { id, heading, ...(number && { number }) } : undefined;
}

/** `#` の値が指す見出し。目印でも条番号でも指定できる */
export function findArticle(articles: Article[], fragment: string | undefined) {
  if (!fragment) return undefined;
  return (
    articles.find((a) => a.id === fragment) ??
    articles.find((a) => a.number === fragment)
  );
}

/** 「出張旅費規程 第3条」などの文字に含まれる条番号 */
const writtenNumbers = (s: string) =>
  (s.normalize("NFKC").match(/第\d+条(?:の\d+)?/g) ?? []).map((x) => articleId(x)!);

/** §6: リンクとパスフィールドの共通の解決規則。ファイルは読まない */
export function resolveTarget(
  value: string,
  fromFile: string,
  files: ReadonlySet<string>,
  conceptIds: ReadonlySet<string>,
): Target {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//")) {
    return { kind: "external", url: value };
  }
  let ref = value.split(/[?#]/, 1)[0];
  let fragment = value.split("#")[1];
  try {
    ref = decodeURIComponent(ref);
    fragment = fragment && decodeURIComponent(fragment);
  } catch {
    return { kind: "missing", path: ref };
  }
  const base = ref.startsWith("/") ? "." : path.posix.dirname(fromFile);
  const p = path.posix.join(base, ref);
  if (p === ".." || p.startsWith("../")) return { kind: "outside" };
  if (p.endsWith(".md") && conceptIds.has(p.slice(0, -3))) {
    return { kind: "concept", id: p.slice(0, -3), ...(fragment && { fragment }) };
  }
  const dir = p === "." ? "" : p.replace(/\/?$/, "/");
  const exists = files.has(p) || [...files].some((f) => f.startsWith(dir));
  return exists ? { kind: "file", path: p } : { kind: "missing", path: p };
}

/** 文書 file に書かれたリンクの解決。条番号で書かれたものも、見出しの id（目印）に合わせる */
export function linkResolver(bundle: Bundle, file: string) {
  const files = new Set(bundle.files);
  const ids = new Set(bundle.concepts.map((c) => c.id));
  return (value: string): Target => {
    const t = resolveTarget(value, file, files, ids);
    const article = t.kind === "concept" && findArticle(bundle.articles[t.id], t.fragment);
    return article ? { ...t, fragment: article.id } : t;
  };
}

function scanBody(body: string) {
  const links: { url: string; text: string }[] = [];
  const articles: Article[] = [];
  const footnotes = new Map<string, string>();
  const tree = unified().use(remarkParse).use(remarkGfm).parse(body);
  visit(tree, (node) => {
    if (node.type === "link") links.push({ url: node.url, text: plainText(node) });
    if (node.type === "definition") links.push({ url: node.url, text: "" });
    if (node.type === "footnoteDefinition") {
      footnotes.set(node.identifier.toLowerCase(), plainText(node));
    }
    if (node.type === "heading") {
      const article = readArticle(node);
      if (article) articles.push(article);
    }
  });
  return { links: links.filter((l) => !l.url.startsWith("#")), articles, footnotes };
}

/** §6.2: パスまたは URI を持つフィールド */
export function pathFields(c: Concept): { field: string; value: string }[] {
  const { computation, executor, attester } = c.frontmatter;
  return [
    { field: "resource", value: c.resource },
    { field: "superseded_by", value: c.supersededBy },
    { field: "computation", value: text(computation) },
    {
      field: "executor",
      value: isMapping(executor) ? text(executor.resource) : undefined,
    },
    {
      field: "attester",
      value: isMapping(attester) ? text(attester.resource) : undefined,
    },
    ...c.sources.map((s) => ({ field: "sources", value: s.resource })),
  ].flatMap(({ field, value }) => (value ? [{ field, value }] : []));
}

/** OKF の標準にない項目を、`x-<作成者>-<name>` 形式の独自キーから読む */
function extra(c: Concept, name: string): string | undefined {
  const key = Object.keys(c.frontmatter).find((k) => k.startsWith("x-") && k.endsWith(`-${name}`));
  return key ? text(c.frontmatter[key]) : undefined;
}
/** 参照の種類。独自項目 `x-<作成者>-relations` に書かれた、形の正しいものだけを返す */
export function relationsOf(c: Concept): { to: string; type: string }[] {
  const key = Object.keys(c.frontmatter).find((k) => /^x-.+-relations$/.test(k));
  const listed = key ? c.frontmatter[key] : undefined;
  return (Array.isArray(listed) ? listed : []).flatMap((r) =>
    typeof r?.to === "string" && typeof r.type === "string" ? [{ to: r.to, type: r.type }] : [],
  );
}
/** 主管部署 */
export const ownerOf = (c: Concept) => extra(c, "owner");
/** 主な分類。`tags` は複数あり、どれが主かを示せないため、別に持つ */
export const categoryOf = (c: Concept) => extra(c, "category");

/** §3.2: `.` で始まるものは対象外。シンボリックリンクは辿らない */
export function listFiles(root: string, dir = ""): string[] {
  return fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .filter((e) => !e.name.startsWith("."))
    .flatMap((e) => {
      const p = path.posix.join(dir, e.name);
      if (e.isDirectory()) return listFiles(root, p);
      return e.isFile() ? [p] : [];
    })
    .sort();
}

/** フォルダのファイルを読む。drafts を渡すと、そのファイルだけ保存前の内容に置き換える */
export const loadBundleFrom = (root: string, drafts: ReadonlyMap<string, string> = new Map()) =>
  readBundle(
    path.basename(root),
    new Map(
      listFiles(root).map((f) => [
        f,
        drafts.get(f) ?? fs.readFileSync(path.join(root, f), "utf8"),
      ]),
    ),
  );

/** contents は、bundle root からの相対パスと原文の組 */
export function readBundle(name: string, contents: ReadonlyMap<string, string>): Bundle {
  const files = [...contents.keys()];
  const read = (f: string) => contents.get(f)!;
  const concepts: Concept[] = [];
  const warnings: string[] = [];

  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    if (/(^|\/)(index|log)\.md$/.test(file)) continue; // §3.1
    const { concept, warning } = parseConcept(file, read(file));
    if (concept) concepts.push(concept);
    if (warning) warnings.push(warning);
  }

  const fileSet = new Set(files);
  const ids = new Set(concepts.map((c) => c.id));
  const edges = new Map<string, Edge>();
  const scanned = new Map(concepts.map((c) => [c.id, scanBody(c.body)]));
  for (const c of concepts) {
    const { links, articles, footnotes } = scanned.get(c.id)!;
    const warn = (message: string) => warnings.push(`${c.file}: ${message}`);

    const seen = new Set<string>();
    for (const { id } of articles) {
      if (seen.has(id)) warn(`同じ目印または条番号が重複しています（${id}）`);
      seen.add(id);
    }

    const refs = [
      ...links.map((l) => ({ value: l.url, written: l.text })),
      ...pathFields(c).map((f) => ({ value: f.value, written: "" })),
      // §5.1: 脚注のラベルは sources の id と対応する
      ...c.sources.map((s) => ({
        value: s.resource,
        written: (s.id && footnotes.get(s.id.toLowerCase())) ?? "",
      })),
    ];
    const found = new Set<string>();
    for (const { value, written } of refs) {
      const t = resolveTarget(value, c.file, fileSet, ids);
      if (t.kind !== "concept") continue;
      if (t.id !== c.id) edges.set(`${c.id}\n${t.id}`, { from: c.id, to: t.id });
      if (!t.fragment) continue;

      const targets = scanned.get(t.id)!.articles;
      const article = findArticle(targets, t.fragment);
      if (!article) {
        if (targets.length > 0 || t.fragment.startsWith("article-")) {
          found.add(`参照先の条がありません（${value}）`);
        }
        continue;
      }
      if (article.id !== article.number && t.fragment === article.number) {
        found.add(`目印のある条を、条番号で参照しています（${value} → #${article.id}）`);
      }
      const numbers = writtenNumbers(written);
      if (article.number && numbers.length > 0 && !numbers.includes(article.number)) {
        found.add(`文中の条番号が現在と違います（「${written.trim()}」→ ${article.heading}）`);
      }
    }
    found.forEach(warn);

    for (const value of new Set(links.map((l) => l.url))) {
      const t = resolveTarget(value, c.file, fileSet, ids);
      if (t.kind === "missing" || t.kind === "outside") {
        warn(`リンク先がバンドル内にありません（${value}）`);
      }
    }
  }

  const index = fileSet.has("index.md")
    ? splitFrontmatter(read("index.md"))
    : undefined;
  if (index?.error) warnings.push(`index.md: ${index.error}`);
  return {
    title: text(index?.data?.title) ?? name,
    description: text(index?.data?.description),
    okfVersion: text(index?.data?.okf_version),
    license: text(index?.data?.license),
    concepts,
    files,
    edges: [...edges.values()],
    articles: Object.fromEntries([...scanned].map(([id, x]) => [id, x.articles])),
    warnings,
  };
}
