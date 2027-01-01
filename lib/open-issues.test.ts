import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { loadBundleFrom } from "./okf.ts";
import { countIssues, FILTERS, filterIssues, openIssues, readIssues } from "./open-issues.ts";

const { concepts } = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
const groups = openIssues(concepts);

test("表は1行を1件とし、案の有無を読み取る", () => {
  const issues = readIssues(`# 決めること <a id="open-issues"></a>

| 番号 | 論点 | 案 |
|---|---|---|
| 1 | [役職](a.md)の範囲 | 課長以上[^x] |
| 2 | 期限 | 未定。次回に決める |
| 3 | 人数 | 1人とし、決める人は未定 |

# 別の見出し

| 番号 | 論点 | 案 |
|---|---|---|
| 1 | 拾わない | 案 |
`);
  assert.deepEqual(
    issues.map((i) => [i.kind, i.question, i.proposal, i.progress]),
    [
      ["decide", "[役職](a.md)の範囲", "課長以上", "full"],
      ["decide", "期限", "未定。次回に決める", "none"],
      ["decide", "人数", "1人とし、決める人は未定", "partial"],
    ],
  );
});

test("箇条書きは1項目を1件とし、前置きの段落は拾わない。段落だけなら段落を拾う", () => {
  assert.deepEqual(
    readIssues(`# 論点 <a id="open-issues"></a>\n\n前置き。\n\n- 一つ目\n- 二つ目\n`).map((i) => i.question),
    ["一つ目", "二つ目"],
  );
  const [only] = readIssues(`# 確認 <a id="legal"></a>\n\n専門家に確かめる。\n`);
  assert.equal(only.kind, "confirm");
  assert.equal(only.question, "専門家に確かめる。");
});

test("目印のない見出しは拾わない", () => {
  assert.deepEqual(readIssues("# 決めること\n\n- 一つ目\n"), []);
});

test("規程サンプル: 絞り込みは重ならず、漏れもない", () => {
  const count = (key: string) =>
    countIssues(filterIssues(groups, FILTERS.find((f) => f.key === key)!.match));
  assert.ok(count("none") > 0 && count("proposed") > 0);
  assert.equal(count("none") + count("proposed"), count("decide"));
  assert.equal(count("decide") + count("confirm"), countIssues(groups));
});

test("規程サンプル: 論点をまとめた見出しには、すべて目印がある", () => {
  for (const c of concepts) {
    for (const [line] of c.body.matchAll(/^#+ (決めること|話し合うこと|検討中の論点|確認が必要な点).*$/gm)) {
      assert.match(line, /<a id="(open-issues|legal)"><\/a>$/, `${c.file}: ${line}`);
    }
  }
});

test("規程サンプル: 同じ論点を2つの文書に書いていない", () => {
  const questions = groups.flatMap((g) => g.issues.map((i) => i.question));
  assert.equal(new Set(questions).size, questions.length);
});
