// 文書の取り込みと、Git で直した内容の反映。使い方は README を参照。
import path from "node:path";
import { parseArgs } from "node:util";
import { bundleFolders, importFolder, openStore, seed, syncFromRepo } from "../lib/store.ts";

const root = path.join(import.meta.dirname, "..");
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { force: { type: "boolean", default: false } },
});
const [command, ...targets] = positionals;
function open() {
  const store = openStore(path.join(root, "data/okf.db"), path.join(root, "data/repo"));
  seed(store, path.join(root, "bundles"));
  return store;
}

function runImport() {
  const folders = targets.length
    ? targets.map((t) => ({ name: path.basename(path.resolve(t)), dir: path.resolve(t) }))
    : ["bundles", "private-data"].flatMap((d) => bundleFolders(path.join(root, d)));
  const names = folders.map((f) => f.name);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(`同じ名前のフォルダが2つあります: ${twice}`);

  const store = open();
  for (const { name, dir } of folders) {
    const r = importFolder(store, name, dir, values.force);
    if (r.conflicts.length > 0 && !values.force) {
      process.exitCode = 1;
      console.log(`${name}: 取り込んだあとに直した文書が失われるため、取り込みませんでした`);
      for (const f of r.conflicts) console.log(`  - ${f}`);
      console.log("  上書きするには --force を付けてください（今の内容は更新履歴に残ります）");
    } else {
      console.log(`${name}: 追加 ${r.added}、更新 ${r.updated}、削除 ${r.removed}`);
    }
  }
}

function runSync() {
  for (const r of syncFromRepo(open())) {
    console.log(`${r.name}: 追加 ${r.added}、更新 ${r.updated}、削除 ${r.removed}`);
  }
}

try {
  if (command === "import") runImport();
  else if (command === "sync") runSync();
  else throw new Error("import か sync を指定してください");
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
