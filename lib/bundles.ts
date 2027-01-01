import path from "node:path";
import { cache } from "react";
import { readBundle } from "./okf";
import { changedFiles, contentAt, diffAgainst, diffOf, history } from "./repo";
import { planRestore } from "./restore";
import { listNames, openStore, readFiles, seed } from "./store";

// 開発サーバがこのファイルを読み込み直しても、接続を増やさない
const shared = globalThis as { okfStore?: ReturnType<typeof openStore> };

/** 文書の保存先。最初に開いたときだけ、同梱のサンプルを取り込む */
export function store() {
  if (!shared.okfStore) {
    const data = path.join(process.cwd(), "data");
    const opened = openStore(path.join(data, "okf.db"), path.join(data, "repo"));
    seed(opened, path.join(process.cwd(), "bundles"));
    shared.okfStore = opened;
  }
  return shared.okfStore;
}

export const listBundles = cache(() => listNames(store()));

const contentsOf = cache((name: string) => readFiles(store(), name));

/** name は URL 由来。取り込まれている名前と一致しなければ null になる */
export const loadBundle = cache((name: string) => {
  const contents = contentsOf(name);
  return contents.size > 0 ? readBundle(name, contents) : null;
});

/**
 * ログインの仕組みがないため、編集できるのは開発サーバだけにする。
 * 画面だけでなく、保存処理でも必ず確かめる。
 */
export const EDITABLE = process.env.NODE_ENV === "development";

/** name と id は利用者から届く値なので、読み込んだ概念と一致した場合だけ返す */
export function conceptSource(name: string, id: string) {
  const bundle = loadBundle(name);
  const concept = bundle?.concepts.find((c) => c.id === id);
  if (!bundle || !concept) return null;
  const contents = contentsOf(name);
  return { bundle, concept, contents, raw: contents.get(concept.file)! };
}

/** 更新履歴。file を渡すと、その文書だけの履歴になる */
export const historyOf = (name: string, file?: string) =>
  history(store().repo, file ? `${name}/${file}` : name);

/** 1回の更新で差分まで出す文書の数。取り込みでは数百件になり、表示に時間がかかるため */
const DIFF_LIMIT = 20;

/**
 * 1回の変更で変わったファイルと差分。多いときは、残りのファイル名だけを rest に返す。
 * rev は historyOf が返した値だけを渡す
 */
export function diffsOf(name: string, rev: string, file?: string) {
  const files = changedFiles(store().repo, rev, file ? `${name}/${file}` : name);
  const short = (f: string) => f.slice(name.length + 1);
  return {
    diffs: files.slice(0, DIFF_LIMIT).map((f) => ({
      file: short(f),
      lines: diffOf(store().repo, rev, f),
    })),
    rest: files.slice(DIFF_LIMIT).map(short),
  };
}

/** rev の版に戻したときの結果。rev は URL 由来なので、この文書の履歴にあるものだけを使う */
export function restoreOf(name: string, id: string, rev: string, editor: { name: string; at: number }) {
  const source = conceptSource(name, id);
  const version = source && historyOf(name, source.concept.file).find((c) => c.rev === rev);
  if (!source || !version) return null;
  const { bundle, contents, concept, raw } = source;
  const old = contentAt(store().repo, rev, `${name}/${concept.file}`);
  return { raw, version, plan: planRestore(name, bundle, contents, concept.file, old, editor) };
}

/** 今の文書を next に置き換えたときの差分 */
export const diffTo = (name: string, file: string, next: string) =>
  diffAgainst(store().repo, `${name}/${file}`, next);

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export const bundleHref = (name: string) => `/${encodeURIComponent(name)}`;
/** `-` を挟み、バンドル内の概念の URL と衝突しないようにする */
export const reviewHref = (name: string) => `${bundleHref(name)}/-/review`;
export const issuesHref = (name: string, show?: string, doc?: string) => {
  const query = new URLSearchParams({ ...(show && { show }), ...(doc && { doc }) });
  return `${bundleHref(name)}/-/issues${query.size > 0 ? `?${query}` : ""}`;
};
export const impactHref = (name: string, id?: string) =>
  `${bundleHref(name)}/-/impact${id ? `/${encodePath(id)}` : ""}`;
export const historyHref = (name: string, id?: string) =>
  `${bundleHref(name)}/-/history${id ? `/${encodePath(id)}` : ""}`;
export const conceptHref = (name: string, id: string) =>
  `${bundleHref(name)}/${encodePath(id)}`;
/** スタジオの左側に出すもの。list: 一覧 / doc: ビューア / edit: エディタ */
export type StudioView = "list" | "doc" | "edit";
export const studioHref = (name: string, view: StudioView, id?: string, category?: string) => {
  const query = new URLSearchParams({ view, ...(id && { doc: id }), ...(category && { category }) });
  return `${bundleHref(name)}?${query}`;
};
/** 文書を表示する画面。studio: 左右に分けた画面の左側 / full: 全画面 */
export type Screen = "studio" | "full";
/** 文書の表示や編集を、いまの画面のまま開く */
export const docHref = (
  screen: Screen,
  name: string,
  id: string,
  view: "doc" | "edit" = "doc",
) =>
  screen === "studio"
    ? studioHref(name, view, id)
    : `${conceptHref(name, id)}${view === "edit" ? "?view=edit" : ""}`;
