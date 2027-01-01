import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { parseConcept, readBundle } from "./okf.ts";
import { contentAt, diffAgainst, history } from "./repo.ts";
import { planRestore } from "./restore.ts";
import { openStore, readFiles, saveFile, seed } from "./store.ts";

const editor = { name: "tanaka", at: Date.UTC(2027, 0, 1) };
const name = "kitei_sample";
const travel = "rules/travel-expenses.md";

function setup(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "okf-"));
  const store = openStore(":memory:", path.join(dir, "repo"));
  t.after(() => {
    store.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  seed(store, "bundles");
  const plan = (file: string, version: string | undefined) => {
    const contents = readFiles(store, name);
    return planRestore(name, readBundle(name, contents), contents, file, version, editor);
  };
  const versions = (file: string) =>
    history(store.repo, `${name}/${file}`).map((c) => contentAt(store.repo, c.rev, `${name}/${file}`)!);
  return { store, plan, versions };
}

test("前の版に戻すと、generated 以外はその版と1文字も変わらず、未確認になる", (t) => {
  const { store, plan, versions } = setup(t);
  const first = versions(travel).at(-1)!;
  assert.match(first, /\| 一般社員 \| 9,000円 \|/);
  const r = plan(travel, first);
  assert.ok(r.kind === "ready");
  assert.equal(
    r.raw,
    first.replace(/^generated: .*$/m, 'generated: { by: "human:tanaka", at: "2027-01-01T00:00:00Z" }'),
  );
  assert.equal(parseConcept(travel, r.raw).concept!.trust, "unverified");

  const before = readFiles(store, name).get(travel)!;
  const lines = diffAgainst(store.repo, `${name}/${travel}`, r.raw);
  assert.ok(lines.some((l) => l.kind === "remove" && l.text === "| 一般社員 | 13,000円 | 11,000円 |"));
  assert.ok(lines.some((l) => l.kind === "add" && l.text === "| 一般社員 | 9,000円 |"));
  assert.deepEqual(diffAgainst(store.repo, `${name}/${travel}`, before), []);

  // 履歴は残り、戻したあとはその版と同じとみなす
  const edit = { bundle: name, path: travel, before, after: r.raw, editor: "tanaka", message: "戻す", at: editor.at };
  assert.equal(saveFile(store, edit), "saved");
  assert.equal(versions(travel).length, 4);
  assert.equal(plan(travel, first).kind, "same");
  // 戻す前の版にも、もう一度戻せる
  assert.equal(plan(travel, before).kind, "ready");
});

test("確認の記録だけが違う版は、同じ内容とみなす", (t) => {
  const { plan, versions } = setup(t);
  const [now, revised] = versions(travel);
  assert.notEqual(now, revised);
  assert.equal(plan(travel, now).kind, "same");
  assert.equal(plan(travel, revised).kind, "same");
});

test("戻すことで、ほかの文書のリンクが切れるときは知らせる", (t) => {
  const { plan } = setup(t);
  const file = "rules/authority.md";
  const now = fs.readFileSync(`bundles/${name}/${file}`, "utf8");
  const r = plan(file, now.replace('<a id="approvers"></a>', ""));
  assert.ok(r.kind === "ready");
  assert.ok(r.warnings.some((w) => w.startsWith("terms/department-head.md: 参照先の条がありません")));
});

test("文書として読めない版や、ない版には戻せない", (t) => {
  const { store, plan } = setup(t);
  assert.equal(plan(travel, undefined).kind, "error");
  assert.equal(plan(travel, "frontmatter のない文書").kind, "error");
  const [latest] = history(store.repo, name);
  assert.equal(contentAt(store.repo, latest.rev, `${name}/none.md`), undefined);
});
