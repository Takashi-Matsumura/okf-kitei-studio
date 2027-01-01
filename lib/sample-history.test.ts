import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { listFiles, parseConcept, parseTimestamp } from "./okf.ts";
import { diffOf, history } from "./repo.ts";
import { historySteps } from "./sample-history.ts";
import { importFolder, openStore, seed } from "./store.ts";

const root = "bundles/kitei_sample";
const yaml = fs.readFileSync(`${root}.history.yaml`, "utf8");
const current = new Map(listFiles(root).map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")]));

test("更新記録は時刻の順に並び、どの時点の文書も読める", () => {
  let last = 0;
  for (const { at, author, message, changes } of historySteps(yaml, current)) {
    assert.ok(Date.parse(at) > last, message);
    last = Date.parse(at);
    for (const [file, { before, after }] of changes) {
      if (/^(index|log)\.md$/.test(file)) continue;
      const { concept, warning } = parseConcept(file, after as string);
      assert.equal(warning, undefined, `${message}: ${file}`);
      // 文書の「作成」「確認」の日時は、記録した時刻より後にならない
      for (const x of [concept!.generated, ...concept!.verified]) {
        if (x) assert.ok(parseTimestamp(x.at)! <= last, `${message}: ${file}`);
      }
      const old = before === undefined ? undefined : parseConcept(file, before as string).concept;
      if (old && old.generated?.at !== concept!.generated?.at) {
        assert.ok(concept!.generated!.by.includes(author), `${message}: ${file}`);
      }
    }
  }
});

test("記録と文書が食い違うときは、取り込む前に止まる", () => {
  const without = (f: string) => new Map([...current].filter(([k]) => k !== f));
  assert.throws(() => historySteps(yaml, without("rules/authority.md")), /文書がありません/);
  assert.throws(() => historySteps(yaml, new Map(current).set("new.md", "x")), /追加した記録のない文書/);
  const edited = new Map(current).set("faq/hotel-limit.md", "---\ntype: x\n---\n");
  assert.throws(() => historySteps(yaml, edited), /1つに決まりません/);
});

test("サンプルを取り込むと更新記録が Git に入り、最後の内容は今の文書と一致する", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "okf-"));
  const store = openStore(":memory:", path.join(dir, "repo"));
  t.after(() => {
    store.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  seed(store, "bundles");
  const repo = path.join(store.repo, "kitei_sample");
  assert.deepEqual(listFiles(repo), [...current.keys()]);
  for (const [f, text] of current) assert.equal(fs.readFileSync(path.join(repo, f), "utf8"), text, f);
  assert.equal(history(store.repo, "kitei_sample").length, 19);
  const travel = history(store.repo, "kitei_sample/rules/travel-expenses.md");
  assert.deepEqual(travel.map((c) => c.author), ["suzuki", "yamada", "yamada"]);
  const lines = diffOf(store.repo, travel[1].rev, "kitei_sample/rules/travel-expenses.md");
  assert.ok(lines.some((l) => l.kind === "remove" && l.text === "| 一般社員 | 9,000円 |"));
  assert.ok(lines.some((l) => l.kind === "add" && l.text === "| 一般社員 | 13,000円 | 11,000円 |"));
  // 取り込み直しても、記録は増えない
  assert.deepEqual(importFolder(store, "kitei_sample", root), { added: 0, updated: 0, removed: 0, conflicts: [] });
  assert.equal(history(store.repo, "kitei_sample").length, 19);
});
