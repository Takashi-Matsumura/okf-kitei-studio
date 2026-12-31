import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { listFiles, loadBundleFrom, readBundle } from "./okf.ts";
import { changedFiles, diffOf, history } from "./repo.ts";
import {
  importFolder,
  listNames,
  openStore,
  readFiles,
  saveFile,
  seed,
  type Store,
  syncFromRepo,
} from "./store.ts";

function setup(t: TestContext, files: Record<string, string | Uint8Array> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "okf-"));
  const store = openStore(":memory:", path.join(dir, "repo"));
  t.after(() => {
    store.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const src = path.join(dir, "src");
  fs.mkdirSync(src);
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(src, f), c);
  return { dir, src, store };
}
const edit = {
  bundle: "b",
  path: "a.md",
  before: "旧\n",
  after: "新\n",
  editor: "tanaka",
  message: "# 上限を改定",
  at: 0,
};
/** 人が data/repo を直接操作したときと同じように、Git を実行する */
const byHand = (store: Store, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=suzuki", "-c", "user.email=s@example.com", "-c", "commit.gpgSign=false", ...args], {
    cwd: store.repo,
    encoding: "utf8",
  });

test("同梱のサンプルは、取り込んでもファイルから読んだときと同じ内容になる", (t) => {
  const { store } = setup(t);
  seed(store, "bundles");
  assert.deepEqual(listNames(store), ["acme_retail", "kitei_sample"]);
  for (const name of listNames(store)) {
    assert.deepEqual(readBundle(name, readFiles(store, name)), loadBundleFrom(`bundles/${name}`));
  }
});

test("取り込むと、同じ内容が1バイトも変わらずに Git に入る", (t) => {
  const { dir, src, store } = setup(t, {
    "crlf.md": "\uFEFF---\r\ntype: 規程\r\n---\r\n本文 \r\n\r\n",
    "empty.md": "",
    "image.png": Uint8Array.from([0x89, 0x50, 0, 0xff, 0xfe]),
  });
  importFolder(store, "b", src);
  assert.equal(byHand(store, "status", "--porcelain"), "");
  const clone = path.join(dir, "clone");
  byHand(store, "-c", "core.autocrlf=false", "clone", "--quiet", store.repo, clone);
  assert.deepEqual(listFiles(path.join(clone, "b")), listFiles(src));
  for (const f of listFiles(src)) {
    assert.deepEqual(fs.readFileSync(path.join(clone, "b", f)), fs.readFileSync(path.join(src, f)), f);
  }
});

test("保存すると、編集者・理由・差分が Git に残る", (t) => {
  const { src, store } = setup(t, { "a.md": "見出し\n旧\n", "c.md": "1" });
  importFolder(store, "b", src);
  const change = { ...edit, before: "見出し\n旧\n", after: "見出し\n新\n" };
  assert.equal(saveFile(store, change), "saved");
  assert.equal(readFiles(store, "b").get("a.md"), change.after);
  const [latest, first, ...rest] = history(store.repo, "b/a.md");
  assert.deepEqual(rest, []);
  assert.equal(latest.author, "tanaka");
  assert.equal(latest.message, "# 上限を改定");
  assert.equal(Date.parse(latest.at), 0);
  assert.equal(first.message, "b を取り込み（追加 2、更新 0、削除 0）");
  assert.deepEqual(changedFiles(store.repo, latest.rev, "b"), ["b/a.md"]);
  assert.deepEqual(diffOf(store.repo, latest.rev, "b/a.md"), [
    { kind: "same", text: "見出し" },
    { kind: "remove", text: "旧" },
    { kind: "add", text: "新" },
  ]);
  assert.equal(history(store.repo, "b/c.md").length, 1);
});

test("古い内容からの保存は断り、何も記録しない", (t) => {
  const { src, store } = setup(t, { "a.md": "旧\n" });
  importFolder(store, "b", src);
  saveFile(store, edit);
  assert.equal(saveFile(store, { ...edit, after: "別の人の変更" }), "stale");
  assert.equal(saveFile(store, { ...edit, path: "none.md" }), "stale");
  assert.equal(history(store.repo, "b").length, 2);
});

test("Git に記録できないときは、データベースもファイルも元のままにする", (t) => {
  const { src, store } = setup(t, { "a.md": "旧\n" });
  importFolder(store, "b", src);
  const lock = path.join(store.repo, ".git/index.lock");
  fs.writeFileSync(lock, "");
  assert.throws(() => saveFile(store, edit));
  assert.equal(readFiles(store, "b").get("a.md"), "旧\n");
  assert.equal(fs.readFileSync(path.join(store.repo, "b/a.md"), "utf8"), "旧\n");
  fs.rmSync(lock);
  assert.equal(saveFile(store, edit), "saved");
});

test("Git で直接直した変更は、コミットして反映するまで上書きしない", (t) => {
  const { src, store } = setup(t, { "a.md": "旧\n" });
  importFolder(store, "b", src);
  fs.writeFileSync(path.join(store.repo, "b/a.md"), "手で直した\n");
  fs.writeFileSync(path.join(store.repo, "b/new.md"), "追加\n");
  assert.equal(saveFile(store, edit), "diverged");
  assert.throws(() => importFolder(store, "b", src, true), /db:sync/);
  assert.throws(() => syncFromRepo(store), /コミットしていない/);
  byHand(store, "add", "--all");
  byHand(store, "commit", "--quiet", "-m", "手で直した");
  assert.deepEqual(syncFromRepo(store), [{ name: "b", added: 1, updated: 1, removed: 0 }]);
  assert.equal(readFiles(store, "b").get("a.md"), "手で直した\n");
  assert.equal(history(store.repo, "b/a.md")[0].author, "suzuki");
  // 反映した変更も、取り込みで黙って消さない
  assert.deepEqual(importFolder(store, "b", src).conflicts.sort(), ["a.md", "new.md"]);
});

test("直した文書が失われる取り込みは、何も変えずに止まる", (t) => {
  const { src, store } = setup(t, { "a.md": "旧\n", "c.md": "1" });
  importFolder(store, "b", src);
  saveFile(store, edit);
  fs.writeFileSync(path.join(src, "c.md"), "2");
  assert.deepEqual(importFolder(store, "b", src), { added: 0, updated: 0, removed: 0, conflicts: ["a.md"] });
  assert.equal(readFiles(store, "b").get("c.md"), "1");
  assert.equal(importFolder(store, "b", src, true).updated, 2);
  assert.equal(readFiles(store, "b").get("a.md"), "旧\n");
  // 上書きした編集内容も、履歴から取り出せる
  const [, edited] = history(store.repo, "b/a.md");
  assert.equal(byHand(store, "show", `${edited.rev}:b/a.md`), "新\n");
});

test("フォルダにない文書は消え、ほかのバンドルには影響しない", (t) => {
  const { src, store } = setup(t, { "a.md": "旧\n", "c.md": "1" });
  importFolder(store, "b", src);
  importFolder(store, "other", src);
  fs.rmSync(path.join(src, "c.md"));
  assert.equal(importFolder(store, "b", src).removed, 1);
  assert.deepEqual([...readFiles(store, "b").keys()], ["a.md"]);
  assert.equal(readFiles(store, "other").size, 2);
  assert.equal(importFolder(store, "b", src).updated, 0);
  assert.equal(history(store.repo, "b").length, 2);
});

test("Markdown のないフォルダは取り込まず、文書を消さない", (t) => {
  const { dir, src, store } = setup(t, { "a.md": "旧\n" });
  importFolder(store, "b", src);
  const empty = path.join(dir, "empty");
  fs.mkdirSync(empty);
  assert.throws(() => importFolder(store, "b", empty), /Markdown のファイルがありません/);
  assert.equal(readFiles(store, "b").size, 1);
});

test("データベースとリポジトリは、片方が残っていれば元に戻せる", (t) => {
  const { dir, src, store } = setup(t, { "a.md": "旧\n" });
  const file = path.join(dir, "okf.db");
  const open = (repo: string) => {
    const s = openStore(file, repo);
    t.after(() => s.db.close());
    return s;
  };
  importFolder(store, "b", src);
  saveFile(store, edit);
  // データベースがない: リポジトリから戻し、サンプルは入れない
  const restored = open(store.repo);
  seed(restored, "bundles");
  assert.deepEqual([...readFiles(restored, "b")], [["a.md", "新\n"]]);
  assert.deepEqual(listNames(restored), ["b"]);
  // リポジトリがない: 今の内容を最初の記録にする
  const again = open(path.join(dir, "repo2"));
  assert.deepEqual(history(again.repo, "b").map((c) => c.message), ["今の文書を登録"]);
});
