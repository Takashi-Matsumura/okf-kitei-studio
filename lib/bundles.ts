import fs from "node:fs";
import path from "node:path";
import { cache } from "react";
import { loadBundleFrom } from "./okf";

const ROOT = path.join(process.cwd(), "bundles");

export const listBundles = cache(() =>
  fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort(),
);

/** name は URL 由来なので、実在するディレクトリ名と一致した場合だけ読む */
export const loadBundle = cache((name: string) =>
  listBundles().includes(name) ? loadBundleFrom(path.join(ROOT, name)) : null,
);

/**
 * ログインの仕組みがないため、編集できるのは開発サーバだけにする。
 * 画面だけでなく、保存処理でも必ず確かめる。
 */
export const EDITABLE = process.env.NODE_ENV === "development";

/** bundle と id は利用者から届く値なので、読み込んだ概念と一致した場合だけパスにする */
export function conceptSource(name: string, id: string) {
  const root = path.join(ROOT, name);
  const concept = loadBundle(name)?.concepts.find((c) => c.id === id);
  if (!concept) return null;
  const file = path.join(root, concept.file);
  return { root, file, concept, raw: fs.readFileSync(file, "utf8") };
}

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export const bundleHref = (name: string) => `/${encodeURIComponent(name)}`;
/** `-` を挟み、バンドル内の概念の URL と衝突しないようにする */
export const reviewHref = (name: string) => `${bundleHref(name)}/-/review`;
export const impactHref = (name: string, id?: string) =>
  `${bundleHref(name)}/-/impact${id ? `/${encodePath(id)}` : ""}`;
export const conceptHref = (name: string, id: string) =>
  `${bundleHref(name)}/${encodePath(id)}`;
/** スタジオの左側に出すもの。list: 一覧 / doc: ビューア / edit: エディタ */
export type StudioView = "list" | "doc" | "edit";
export const studioHref = (name: string, view: StudioView, id?: string) => {
  const query = new URLSearchParams({ view, ...(id && { doc: id }) });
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
