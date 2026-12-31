// 同梱のサンプルに付ける、架空の更新記録。書式は bundles/kitei_sample.history.yaml の先頭を参照。
import { parse } from "yaml";
import type { Changes, Content } from "./repo.ts";

type Entry = {
  at: string;
  author: string;
  message: string;
  new?: string[];
  edit?: Record<string, { was: string; now: string }[]>;
};
export type Step = Pick<Entry, "at" | "author" | "message"> & { changes: Changes };

/** 今の内容 current から逆にたどり、古い順の変更にする。記録と文書が食い違えば例外を投げる */
export function historySteps(yaml: string, current: ReadonlyMap<string, Content>): Step[] {
  const files = new Map(current);
  const steps = (parse(yaml) as Entry[]).toReversed().map(({ at, author, message, ...entry }) => {
    const changes: Changes = new Map();
    for (const [file, edits] of Object.entries(entry.edit ?? {})) {
      const after = files.get(file);
      if (typeof after !== "string") throw new Error(`${message}: 文書がありません（${file}）`);
      const before = edits.reduce((text, { was, now }) => {
        if (text.split(now).length !== 2) {
          throw new Error(`${message}: 書き換えた箇所が1つに決まりません（${file}: ${now.trim()}）`);
        }
        return text.replace(now, () => was);
      }, after);
      changes.set(file, { before, after });
      files.set(file, before);
    }
    for (const file of entry.new ?? []) {
      const after = files.get(file);
      if (after === undefined) throw new Error(`${message}: 文書がありません（${file}）`);
      changes.set(file, { after });
      files.delete(file);
    }
    return { at, author, message, changes };
  });
  if (files.size > 0) throw new Error(`追加した記録のない文書があります: ${[...files.keys()].join("、")}`);
  return steps.toReversed();
}
