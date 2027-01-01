import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  articleId,
  freshness,
  loadBundleFrom,
  parseConcept,
  parseTimestamp,
  resolveTarget,
} from "./okf.ts";

const concept = (yaml: string) =>
  parseConcept("a/b.md", `---\n${yaml}\n---\n本文`).concept;

test("type だけで概念になり、無ければ警告付きで読み飛ばす", () => {
  assert.equal(concept("type: Metric")?.title, "b");
  assert.equal(concept("type: Metric")?.body, "本文");
  assert.match(parseConcept("README.md", "# x").warning ?? "", /type/);
  assert.match(parseConcept("x.md", "---\ntype: [\n---\n").warning ?? "", /YAML/);
});

test("単一値はリストとして扱い、カンマで分割しない", () => {
  assert.deepEqual(concept("type: M\ntags: a, b")?.tags, ["a, b"]);
});

test("更新後に再確認していない verified は信頼度に数えない", () => {
  const at = (g: string, by = "human:x") =>
    concept(
      `type: M\ngenerated: { by: a/1, at: "${g}" }\nverified: { by: "${by}", at: "2026-06-10T00:00:00Z" }`,
    )?.trust;
  assert.equal(at("2026-06-01T00:00:00Z"), "human");
  assert.equal(at("2026-06-11T00:00:00Z"), "unverified");
  assert.equal(at("2026-06-01T00:00:00Z", "team:x"), "machine");
});

test("タイムスタンプと鮮度", () => {
  assert.equal(parseTimestamp("2026-06-30"), Date.UTC(2026, 5, 30));
  assert.equal(parseTimestamp("2026-06-30T00:00:00"), undefined);
  assert.equal(parseTimestamp("2026-02-30"), undefined);
  assert.equal(freshness("2026-06-30", Date.UTC(2026, 5, 30)), "stale");
  assert.equal(freshness("2026-06-30", Date.UTC(2026, 5, 29)), "fresh");
  assert.equal(freshness("来月", 0), "malformed");
});

test("リンクはファイル基準または bundle root 基準で解決し、外へは出ない", () => {
  const r = (v: string) =>
    resolveTarget(v, "a/b.md", new Set(["a/c.md", "x y.md", "r/s.py"]), new Set(["a/c", "x y"]));
  assert.deepEqual(r("./c.md#h"), { kind: "concept", id: "a/c", fragment: "h" });
  assert.deepEqual(r("/x%20y.md"), { kind: "concept", id: "x y" });
  assert.deepEqual(r("../r/s.py"), { kind: "file", path: "r/s.py" });
  assert.deepEqual(r("../r/"), { kind: "file", path: "r/" });
  assert.equal(r("nope.md").kind, "missing");
  assert.equal(r("../../etc/passwd").kind, "outside");
  assert.equal(r("/../etc/passwd").kind, "outside");
  assert.equal(r("/%2e%2e/etc/passwd").kind, "outside");
  assert.equal(r("https://example.com/").kind, "external");
});

test("公式サンプルを読める", () => {
  const b = loadBundleFrom(path.join(import.meta.dirname, "../bundles/acme_retail"));
  assert.equal(b.okfVersion, "0.3");
  assert.equal(b.concepts.length, 9);
  assert.ok(
    b.edges.some(
      (e) => e.from === "metrics/gross-margin-legacy" && e.to === "metrics/gross-margin",
    ),
  );
  assert.deepEqual(b.warnings, []);
});

test("規程サンプルは、確認すべき状態をひととおり含む", () => {
  const b = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
  const get = (id: string) => b.concepts.find((c) => c.id === id)!;
  const now = Date.UTC(2026, 11, 30);
  assert.equal(b.concepts.length, 58);
  assert.deepEqual(b.warnings, []);
  assert.equal(get("rules/travel-expenses-2023").status, "deprecated");
  assert.equal(get("rules/generative-ai-draft").status, "draft");
  assert.equal(get("terms/general-manager").status, "draft");
  assert.equal(get("rules/remote-work").trust, "unverified");
  assert.equal(get("faq/hotel-limit").trust, "machine");
  assert.equal(get("rules/travel-expenses").trust, "human");
  assert.equal(freshness(get("rules/information-security").staleAfter, now), "stale");
});

test("見出しから条を読み取る", () => {
  assert.equal(articleId("第3条（宿泊費）"), "article-3");
  assert.equal(articleId("第１２条の２"), "article-12-2");
  assert.equal(articleId("附則"), undefined);
});

/** 規程 a と、それを参照する b だけのバンドルを読む */
function withArticles(a: string, b: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "okf-"));
  try {
    fs.writeFileSync(path.join(dir, "a.md"), `---\ntype: 規程\n---\n${a}\n`);
    fs.writeFileSync(path.join(dir, "b.md"), b);
    return loadBundleFrom(dir);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}
const link = (url: string, label = "a") => `---\ntype: 規程\n---\n[${label}](${url})\n`;

test("参照先の条がなくなると警告する", () => {
  assert.deepEqual(withArticles("# 第1条", link("a.md#article-1")).warnings, []);
  assert.deepEqual(withArticles("# 第1条", link("a.md#article-2")).warnings, [
    "b.md: 参照先の条がありません（a.md#article-2）",
  ]);
  assert.deepEqual(withArticles("# 第1条", link("a.md#lodging")).warnings, [
    "b.md: 参照先の条がありません（a.md#lodging）",
  ]);
});

test("目印は条番号より優先し、番号での参照や重複を警告する", () => {
  const a = '# 第3条（宿泊費） <a id="lodging"></a>';
  const ok = withArticles(a, link("a.md#lodging"));
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(ok.articles.a, [
    { id: "lodging", number: "article-3", heading: "第3条（宿泊費）" },
  ]);
  assert.match(withArticles(a, link("a.md#article-3")).warnings[0], /条番号で参照/);
  assert.match(withArticles(`${a}\n\n${a}`, link("a.md")).warnings[0], /重複/);
});

test("文中や脚注に書かれた条番号が古いと警告する", () => {
  const a = '# 第4条（宿泊費） <a id="lodging"></a>';
  assert.deepEqual(withArticles(a, link("a.md#lodging", "旅費規程第4条")).warnings, []);
  assert.match(
    withArticles(a, link("a.md#lodging", "旅費規程第3条")).warnings[0],
    /「旅費規程第3条」→ 第4条（宿泊費）/,
  );
  const footnote = `---
type: 規程
sources: [{ id: travel, resource: "a.md#lodging" }]
---
上限がある。[^travel]

[^travel]: 旅費規程 第3条
`;
  assert.match(withArticles(a, footnote).warnings[0], /条番号が現在と違います/);
});
