// 文書の保存先。今の内容は SQLite に、変更の履歴は Git に持つ。
// Markdown の原文を1文字も変えずに持ち、項目の読み取りは okf.ts に任せる。
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { listFiles } from "./okf.ts";
import {
  type Changes,
  commitChanges,
  type Content,
  hasCommits,
  initRepo,
  isDirty,
} from "./repo.ts";
import { historySteps } from "./sample-history.ts";

const SCHEMA = `
  create table if not exists files (
    bundle     text not null,
    path       text not null,
    content    any  not null, -- 原文。UTF-8 でないファイルだけ blob
    edited     integer not null default 0, -- 取り込んだあとに直したか
    updated_at text not null,
    primary key (bundle, path)
  ) strict;
`;

export type Store = { db: DatabaseSync; repo: string };
type Row = { path: string; content: Content; edited: number };

const asText = (v: Content) => (typeof v === "string" ? v : Buffer.from(v).toString("utf8"));
const same = (a: Content | undefined, b: Content | undefined) =>
  a === undefined || b === undefined
    ? a === b
    : typeof a === typeof b && Buffer.from(a as string).equals(Buffer.from(b as string));

/** 読み書きをまとめ、途中で失敗したらすべて元に戻す。Git への記録もこの中で行い、順番に処理する */
function transaction<T>({ db }: Store, run: () => T): T {
  db.exec("begin immediate");
  try {
    const result = run();
    db.exec("commit");
    return result;
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}

const rowsOf = ({ db }: Store, bundle: string) =>
  db
    .prepare("select path, content, edited from files where bundle = ?")
    .all(bundle) as unknown as Row[];

function readFolder(dir: string) {
  return new Map<string, Content>(
    listFiles(dir).map((f) => {
      const bytes = fs.readFileSync(path.join(dir, f));
      const text = bytes.toString("utf8");
      return [f, Buffer.from(text).equals(bytes) ? text : bytes];
    }),
  );
}

const inRepo = (bundle: string, file: string) => path.posix.join(bundle, file);

export function openStore(file: string, repo: string): Store {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  // ビルドでは複数のプロセスが同時に開くので、空くまで待つ
  const store = { db: new DatabaseSync(file, { timeout: 30_000 }), repo };
  transaction(store, () => {
    store.db.exec(SCHEMA);
    initRepo(repo);
    const names = listNames(store);
    if (names.length === 0 || hasCommits(repo)) return;
    // 履歴がまだないデータベースは、今の内容を最初の記録にする
    const all: Changes = new Map(
      names.flatMap((b) => rowsOf(store, b).map((r) => [inRepo(b, r.path), { after: r.content }] as const)),
    );
    commitChanges(repo, all, { message: "今の文書を登録", author: "取り込み", at: new Date().toISOString() });
  });
  return store;
}

export const listNames = ({ db }: Store) =>
  (db.prepare("select distinct bundle from files").all() as { bundle: string }[])
    .map((r) => r.bundle)
    .sort();

export const readFiles = (store: Store, bundle: string): Map<string, string> =>
  new Map(
    rowsOf(store, bundle)
      .map((r) => [r.path, asText(r.content)] as const)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

/**
 * 編集を始めたときの原文 before から変わっていない場合だけ保存し、履歴に残す。
 * stale: ほかの保存で変わっていた / diverged: Git 側のファイルが直接変更されていた
 */
export function saveFile(
  store: Store,
  edit: { bundle: string; path: string; before: string; after: string; editor: string; message: string; at: number },
): "saved" | "stale" | "diverged" {
  const at = new Date(edit.at).toISOString();
  return transaction(store, () => {
    const row = rowsOf(store, edit.bundle).find((r) => r.path === edit.path);
    if (!row || asText(row.content) !== edit.before) return "stale";
    const file = inRepo(edit.bundle, edit.path);
    const full = path.join(store.repo, file);
    if (!fs.existsSync(full) || fs.readFileSync(full, "utf8") !== edit.before) return "diverged";
    store.db
      .prepare("update files set content = ?, edited = 1, updated_at = ? where bundle = ? and path = ?")
      .run(edit.after, at, edit.bundle, edit.path);
    commitChanges(store.repo, new Map([[file, { before: row.content, after: edit.after }]]), {
      message: edit.message,
      author: edit.editor,
      at,
    });
    return "saved";
  });
}

export type Imported = { added: number; updated: number; removed: number; conflicts: string[] };

/** データベースの1つのバンドルを incoming に合わせ、変わったファイルを返す */
function replaceBundle(
  { db }: Store,
  bundle: string,
  rows: Row[],
  incoming: Map<string, Content>,
  edited: 0 | 1,
  at: string,
) {
  const current = new Map(rows.map((r) => [r.path, r.content]));
  const put = db.prepare(
    `insert into files (bundle, path, content, edited, updated_at) values (?, ?, ?, ?, ?)
     on conflict do update set content = excluded.content, edited = excluded.edited, updated_at = excluded.updated_at`,
  );
  const remove = db.prepare("delete from files where bundle = ? and path = ?");
  const changes: Changes = new Map();
  for (const file of new Set([...current.keys(), ...incoming.keys()])) {
    const before = current.get(file);
    const after = incoming.get(file);
    if (same(before, after)) continue;
    changes.set(file, { before, after });
    if (after === undefined) remove.run(bundle, file);
    else put.run(bundle, file, after, edited, at);
  }
  return changes;
}

const summary = (changes: Changes) => {
  const all = [...changes.values()];
  const added = all.filter((c) => c.before === undefined).length;
  const removed = all.filter((c) => c.after === undefined).length;
  return { added, updated: all.length - added - removed, removed };
};

function importInto(store: Store, bundle: string, dir: string, force: boolean): Imported {
  const incoming = readFolder(dir);
  // 指定の間違いで、取り込み済みの文書をすべて消さないようにする
  if (![...incoming.keys()].some((f) => f.endsWith(".md"))) {
    throw new Error(`Markdown のファイルがありません: ${dir}`);
  }
  const rows = rowsOf(store, bundle);
  const tracked = path.join(store.repo, bundle);
  const files = fs.existsSync(tracked) ? readFolder(tracked) : new Map<string, Content>();
  if (files.size !== rows.length || rows.some((r) => !same(r.content, files.get(r.path)))) {
    throw new Error(`${bundle}: data/repo が直接変更されています。先に npm run db:sync で反映してください`);
  }
  const conflicts = rows.filter((r) => r.edited && !same(r.content, incoming.get(r.path))).map((r) => r.path);
  if (conflicts.length > 0 && !force) return { added: 0, updated: 0, removed: 0, conflicts };

  const at = new Date().toISOString();
  const changes = replaceBundle(store, bundle, rows, incoming, 0, at);
  const n = summary(changes);
  commitChanges(
    store.repo,
    new Map([...changes].map(([f, c]) => [inRepo(bundle, f), c])),
    { message: `${bundle} を取り込み（追加 ${n.added}、更新 ${n.updated}、削除 ${n.removed}）`, author: "取り込み", at },
  );
  return { ...n, conflicts };
}

/**
 * フォルダの内容に合わせる。画面や Git で直した文書が失われるときは、force でない限り
 * 何も変えず、conflicts で知らせる。
 */
export const importFolder = (store: Store, bundle: string, dir: string, force = false) =>
  transaction(store, () => importInto(store, bundle, dir, force));

/** バンドルを置くフォルダの一覧 */
export const bundleFolders = (root: string) =>
  fs.existsSync(root)
    ? fs
        .readdirSync(root, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => ({ name: e.name, dir: path.join(root, e.name) }))
    : [];

function syncInto(store: Store) {
  if (isDirty(store.repo)) {
    throw new Error("data/repo にコミットしていない変更があります。コミットしてから実行してください");
  }
  const folders = new Map(bundleFolders(store.repo).map((f) => [f.name, f.dir]));
  const at = new Date().toISOString();
  return [...new Set([...listNames(store), ...folders.keys()])].map((name) => {
    const dir = folders.get(name);
    const changes = replaceBundle(store, name, rowsOf(store, name), dir ? readFolder(dir) : new Map(), 1, at);
    return { name, ...summary(changes) };
  });
}

/** Git 側で直接コミットした変更を、データベースに反映する */
export const syncFromRepo = (store: Store) => transaction(store, () => syncInto(store));

/** 更新記録（<名前>.history.yaml）のあるサンプルは、昔の内容から順に Git に記録して取り込む */
function importSample(store: Store, bundle: string, dir: string) {
  const log = `${dir}.history.yaml`;
  if (!fs.existsSync(log)) return void importInto(store, bundle, dir, false);
  const incoming = readFolder(dir);
  // 途中で止まらないよう、すべての記録を確かめてから書き込む
  const steps = historySteps(fs.readFileSync(log, "utf8"), incoming);
  replaceBundle(store, bundle, [], incoming, 0, new Date().toISOString());
  for (const { changes, ...info } of steps) {
    commitChanges(store.repo, new Map([...changes].map(([f, c]) => [inRepo(bundle, f), c])), info);
  }
}

/** まだ何も入っていなければ、履歴のリポジトリから戻す。それもなければ root のサンプルを取り込む */
export function seed(store: Store, root: string) {
  const isEmpty = () => !store.db.prepare("select 1 from files limit 1").get();
  if (!isEmpty()) return;
  transaction(store, () => {
    // 待っている間に、別のプロセスが取り込みを終えていることがある
    if (!isEmpty()) return;
    if (hasCommits(store.repo)) syncInto(store);
    else for (const { name, dir } of bundleFolders(root)) importSample(store, name, dir);
  });
}
