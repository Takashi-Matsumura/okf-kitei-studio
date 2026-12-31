import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { applyEdit, type Draft, draftOf } from "./edit.ts";
import { loadBundleFrom, parseConcept } from "./okf.ts";

const editor = { name: "tanaka", at: Date.UTC(2026, 11, 31, 1) };
const RAW = `---
# 先頭のコメント
type: 用語
title: 所属長 # 題名のコメント
description: >
  折り返した
  説明
tags: [総務, 用語]
generated: { by: "human:sato", at: "2026-04-01T01:00:00Z" }
verified: { by: "human:ito", at: "2026-04-02T01:00:00Z" }
stale_after: "2027-04-01"
x-sample-relations:
  - { to: ../rules/authority.md, type: 参考 }
---

# 定義

本文
`;
const edit = (change: Partial<Draft>, raw = RAW, name = editor.name) =>
  applyEdit("a.md", raw, { ...draftOf(parseConcept("a.md", raw).concept!), ...change }, { ...editor, name });
const saved = (...args: Parameters<typeof edit>) => {
  const r = edit(...args);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.raw;
};
const GENERATED = 'generated: { by: "human:tanaka", at: "2026-12-31T01:00:00Z" }';
const withGenerated = (s: string) => s.replace(/^generated: .*$/m, GENERATED);

test("直した項目と generated だけが変わり、ほかは1文字も変わらない", () => {
  assert.equal(
    saved({ title: "所属の長" }),
    withGenerated(RAW).replace("title: 所属長", "title: 所属の長"),
  );
  assert.equal(saved({ body: "新しい本文" }), withGenerated(RAW).replace("# 定義\n\n本文", "新しい本文"));
  assert.equal(
    saved({ description: "短い説明" }),
    withGenerated(RAW).replace("description: >\n  折り返した\n  説明", "description: 短い説明"),
  );
  assert.equal(
    saved({ tags: "総務, 経理、a: b", staleAfter: "2028-04-01" }),
    withGenerated(RAW)
      .replace("[総務, 用語]", '[総務, 経理, "a: b"]')
      .replace("2027-04-01", "2028-04-01"),
  );
});

test("空にした項目は消え、なかった項目は末尾に加わる", () => {
  assert.equal(saved({ staleAfter: "" }), withGenerated(RAW).replace('stale_after: "2027-04-01"\n', ""));
  assert.match(saved({ status: "draft" }), /参考 }\nstatus: draft\n---\n/);
});

test("編集すると、確認の記録は残るが信頼度は未確認に戻る", () => {
  const before = parseConcept("a.md", RAW).concept!;
  const after = parseConcept("a.md", saved({ body: "x" })).concept!;
  assert.equal(before.trust, "human");
  assert.equal(after.trust, "unverified");
  assert.equal(after.verified.length, 1);
});

test("変更がなければ書き換えない。改行コードは元のまま", () => {
  assert.deepEqual(edit({}), { ok: true, raw: RAW, changed: false });
  const crlf = RAW.replace(/\n/g, "\r\n");
  assert.deepEqual(edit({ body: "# 定義\r\n\r\n本文" }, crlf), { ok: true, raw: crlf, changed: false });
  assert.equal(saved({ title: "x" }, crlf), saved({ title: "x" }).replace(/\n/g, "\r\n"));
});

test("不正な入力と、項目の追加につながる入力を防ぐ", () => {
  assert.equal(edit({ type: " " }).ok, false);
  assert.equal(edit({ title: "" }).ok, false);
  assert.equal(edit({ staleAfter: "2027-02-30" }).ok, false);
  for (const name of ["", "a b", "a\nb", 'a"']) assert.equal(edit({ title: "x" }, RAW, name).ok, false);
  const title = "x\n---\nstatus: stable # 'y' \"z\"";
  assert.equal(parseConcept("a.md", saved({ title })).concept!.title, title);
});

test("同梱のすべての文書を編集できる", () => {
  for (const name of fs.readdirSync("bundles")) {
    const root = path.join("bundles", name);
    if (!fs.statSync(root).isDirectory()) continue;
    for (const c of loadBundleFrom(root).concepts) {
      const raw = fs.readFileSync(path.join(root, c.file), "utf8");
      const all = { title: "新", type: "種", description: "説: 明", status: "draft", staleAfter: "2030-01-01", tags: "a、b", body: "# x" };
      const r = applyEdit(c.file, raw, all, editor);
      assert.ok(r.ok, `${c.file}: ${r.ok ? "" : r.error}`);
    }
  }
});

test("保存前の内容で読むと、ほかの文書に出る警告もわかる", () => {
  const root = "bundles/kitei_sample";
  const file = "rules/authority.md";
  const raw = fs.readFileSync(path.join(root, file), "utf8");
  const draft = raw.replace('<a id="approvers"></a>', "");
  assert.notEqual(draft, raw);
  const before = new Set(loadBundleFrom(root).warnings);
  const added = loadBundleFrom(root, new Map([[file, draft]])).warnings.filter((w) => !before.has(w));
  assert.ok(added.some((w) => w.startsWith("terms/department-head.md: 参照先の条がありません")));
});

test("改行が大量に続く本文でも、すぐに処理が終わる", () => {
  const body = `a${"\n".repeat(150_000)}b`;
  const start = performance.now();
  const r = edit({ body });
  assert.ok(performance.now() - start < 1000, `${Math.round(performance.now() - start)}ms かかった`);
  assert.ok(r.ok);
});

test("本文の前後の改行だけを取り除く", () => {
  assert.match(saved({ body: "\n\n一行目\n\n二行目\n\n\n" }), /---\n\n一行目\n\n二行目\n$/);
});

test("長すぎる入力は保存しない", () => {
  assert.ok(!edit({ body: "あ".repeat(200_001) }).ok);
  assert.ok(!edit({ title: "あ".repeat(201) }).ok);
  assert.ok(edit({ title: "あ".repeat(200) }).ok);
});

test("もとから長い項目があっても、ほかの項目は直せる", () => {
  const raw = RAW.replace("title: 所属長 #", `title: ${"あ".repeat(300)} #`);
  assert.ok(edit({ type: "規程" }, raw).ok);
});

test("frontmatter の先頭の空行も残す", () => {
  const raw = RAW.replace("---\n#", "---\n\n#");
  assert.equal(saved({ title: "所属の長" }, raw).slice(0, 8), raw.slice(0, 8));
});
