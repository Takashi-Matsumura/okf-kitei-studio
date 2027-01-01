import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { groupByCategory, groupId, neighborsOf, sectionsOf } from "./category.ts";
import { categoryOf, loadBundleFrom } from "./okf.ts";

const node = (id: string, category?: string, type = "用語") => ({ id, title: id, type, category });

test("カテゴリごとに1つの点にまとめ、カテゴリの中の参照と重複を除く", () => {
  const nodes = [node("a", "役員"), node("b", "役員"), node("c", "組織"), node("r", undefined, "規程")];
  const g = groupByCategory(nodes, [
    { from: "a", to: "b" },
    { from: "a", to: "c" },
    { from: "b", to: "c" },
    { from: "r", to: "a" },
    { from: "r", to: "絞り込みで消えた文書" },
  ]);
  assert.deepEqual(g.groups.map((x) => [x.category, x.members]), [["役員", ["a", "b"]], ["組織", ["c"]]]);
  assert.deepEqual(g.edges, [
    { from: groupId("役員"), to: groupId("組織") },
    { from: "r", to: groupId("役員") },
  ]);
  assert.equal(g.shownAs.r, "r");
});

test("直接つながる文書だけを、向きを問わずに選ぶ", () => {
  const edges = [{ from: "a", to: "b" }, { from: "c", to: "a" }, { from: "b", to: "d" }];
  assert.deepEqual([...neighborsOf("a", edges)].sort(), ["a", "b", "c"]);
});

test("一覧をカテゴリで区切り、入口の文書を先頭に、付け忘れを最後に置く", () => {
  const items = [node("会長", "役員"), node("役員", "役員"), node("未分類"), node("x", undefined, "規程")];
  assert.deepEqual(
    sectionsOf(items).map((s) => [s.label, s.items.map((i) => i.id)]),
    [
      ["規程", ["x"]],
      ["用語：役員", ["役員", "会長"]],
      ["用語：カテゴリなし", ["未分類"]],
    ],
  );
  assert.deepEqual(sectionsOf([node("a")]), [{ items: [node("a")] }]);
});

test("規程サンプルの用語には、すべてカテゴリがある", () => {
  const { concepts } = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
  const terms = concepts.filter((c) => c.type === "用語");
  assert.deepEqual(terms.filter((c) => !categoryOf(c)).map((c) => c.id), []);
  assert.deepEqual([...new Set(terms.map(categoryOf))].sort(), ["会議体", "呼び方", "社内文書", "役員", "役職", "等級", "給与", "組織", "雇用区分"].sort());
});
