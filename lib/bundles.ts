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

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export const bundleHref = (name: string) => `/${encodeURIComponent(name)}`;
/** `-` を挟み、バンドル内の概念の URL と衝突しないようにする */
export const reviewHref = (name: string) => `${bundleHref(name)}/-/review`;
export const impactHref = (name: string, id?: string) =>
  `${bundleHref(name)}/-/impact${id ? `/${encodePath(id)}` : ""}`;
export const conceptHref = (name: string, id: string) =>
  `${bundleHref(name)}/${encodePath(id)}`;
