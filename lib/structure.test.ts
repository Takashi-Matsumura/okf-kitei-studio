import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { loadBundleFrom, relationsOf } from "./okf.ts";
import { parentsOf } from "./parents.ts";
import { byType, structureOf, TERM } from "./structure.ts";

const bundle = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
const parents = parentsOf(bundle);
const node = (id: string, type: string, parent?: string) => ({ id, title: id, type, parent });
const flat = (s: ReturnType<typeof structureOf>) =>
  s.map((x) => [x.label, x.rows.map((r) => `${r.depth}:${r.item.id}`)]);

test("種類は上の文書から並べ、用語を最後に置く", () => {
  assert.deepEqual(["用語", "契約書", "手順", "分掌", "規程", "制度"].sort(byType), [
    "制度",
    "規程",
    "分掌",
    "手順",
    "契約書",
    "用語",
  ]);
});

test("制度ごとに並べ、途中の文書が絞り込みで消えても同じ制度の下に残す", () => {
  const all = [
    node("手順", "手順", "規程"),
    node("規程", "規程", "制度"),
    node("制度", "制度"),
    node("別の規程", "規程"),
  ];
  const ids = (...x: string[]) => new Set(x);
  assert.deepEqual(flat(structureOf(all, ids("制度", "規程", "手順", "別の規程"))), [
    ["制度", ["0:制度", "1:規程", "2:手順"]],
    ["制度とのつながりがないもの", ["0:別の規程"]],
  ]);
  assert.deepEqual(flat(structureOf(all, ids("手順"))), [["制度", ["0:手順"]]]);
});

test("上下が輪になっていても、文書は消えず、重複もしない", () => {
  const all = [node("a", "規程", "b"), node("b", "規程", "a"), node("c", "規程", "ない文書")];
  const rows = structureOf(all, new Set(["a", "b", "c"])).flatMap((s) =>
    s.rows.map((r) => r.item.id),
  );
  assert.deepEqual(rows.sort(), ["a", "b", "c"]);
});

test("規程サンプル: 制度、規程、手順の順につながる", () => {
  assert.deepEqual(parents["rules/pay"], ["systems/personnel"]);
  assert.deepEqual(parents["procedures/evaluation"], ["rules/evaluation", "rules/grade-system"]);
  assert.deepEqual(parents["faq/evaluation-and-pay"], ["rules/pay", "rules/bonus"]);
  assert.deepEqual(parents["duties/posts"], ["rules/organization"]);
  // 規程どうしの「根拠」は、上下とみなさない（情報セキュリティ規程も参照している）
  assert.deepEqual(parents["rules/generative-ai-draft"], ["systems/information"]);
  // 確認済みの規程は、制度に書かれた「下位」からつながる
  assert.deepEqual(parents["rules/work-rules"], ["systems/personnel"]);
  assert.deepEqual(parents["rules/travel-expenses"], ["systems/expenses"]);
  assert.deepEqual(parents["rules/authority"], ["systems/roles-and-decisions"]);
});

test("規程サンプル: 一覧にすべての文書が1回ずつ出る", () => {
  const docs = bundle.concepts
    .filter((c) => c.type !== TERM)
    .map((c) => ({ id: c.id, title: c.title, type: c.type, parent: parents[c.id][0] }));
  const rows = structureOf(docs, new Set(docs.map((d) => d.id))).flatMap((s) => s.rows);
  assert.deepEqual(rows.map((r) => r.item.id).sort(), docs.map((d) => d.id).sort());
});

test("規程サンプル: 「上位」「下位」と書いた文書は、本文からもリンクしている", () => {
  for (const c of bundle.concepts) {
    for (const r of relationsOf(c).filter((x) => x.type === "上位" || x.type === "下位")) {
      const to = path.posix.join(path.posix.dirname(c.file), r.to).replace(/\.md$/, "");
      assert.ok(
        bundle.edges.some((e) => e.from === c.id && e.to === to),
        `${c.id} → ${to}`,
      );
    }
  }
});
