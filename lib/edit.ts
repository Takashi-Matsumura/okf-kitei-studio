// 文書の編集。直した項目だけを書き換え、独自項目・コメント・書式は元のまま残す。
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { isMap, isScalar, parseDocument, stringify } from "yaml";
import { type Concept, parseConcept, parseTimestamp } from "./okf.ts";

export type Draft = {
  title: string;
  type: string;
  description: string;
  status: string;
  staleAfter: string;
  /** 「、」または「,」区切り */
  tags: string;
  body: string;
};

const lf = (s: string) => s.replace(/\r\n?/g, "\n");
/** 末尾の改行を取り除く。/\n+$/ は、改行が続く長い入力で極端に遅くなるので使わない */
function trimEndLines(s: string) {
  let end = s.length;
  while (s[end - 1] === "\n") end--;
  return s.slice(0, end);
}
const trimLines = (s: string) => trimEndLines(s.replace(/^\n+/, ""));

/** 1回の編集で受け付ける文字数 */
const LIMITS: Record<keyof Draft, [label: string, max: number]> = {
  title: ["題名", 200],
  type: ["種類", 200],
  description: ["説明", 2_000],
  status: ["状態", 200],
  staleAfter: ["再確認の期限", 200],
  tags: ["タグ", 2_000],
  body: ["本文", 200_000],
};

/** 編集を始めたときの内容と、保存するときの内容が同じかを確かめる値 */
export const fingerprint = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");

export const draftOf = (c: Concept): Draft => ({
  title: c.title,
  type: c.type,
  description: c.description ?? "",
  status: c.status,
  staleAfter: c.staleAfter ?? "",
  tags: c.tags.join("、"),
  body: trimLines(lf(c.body)),
});

/** トップレベルの項目だけを文字列のまま差し替える。値が undefined なら項目を消す */
function replaceFields(yaml: string, fields: Map<string, string | undefined>) {
  const { contents } = parseDocument(yaml, { version: "1.2", schema: "core" });
  if (!isMap(contents) || contents.flow) return undefined;
  const rest = new Map(fields);
  const edits: { from: number; to: number; text: string }[] = [];
  for (const { key, value } of contents.items) {
    if (!isScalar(key) || !key.range) continue;
    const name = String(key.value);
    if (!rest.has(name)) continue;
    const next = rest.get(name);
    rest.delete(name);
    const range = (value as { range?: [number, number, number] } | null)?.range;
    if (!range) return undefined;
    // 項目を消すときは、行末のコメントと改行も消す
    const to = next === undefined ? range[2] : range[1];
    const newline = next !== undefined && yaml.slice(0, to).endsWith("\n") ? "\n" : "";
    edits.push({ from: key.range[0], to, text: (next ?? "") + newline });
  }
  let out = yaml;
  for (const e of edits.reverse()) out = out.slice(0, e.from) + e.text + out.slice(e.to);
  const added = [...rest.values()].filter((v) => v !== undefined);
  return [trimEndLines(out), ...added].join("\n");
}

const line = (key: string, value: unknown) =>
  stringify(
    { [key]: value },
    // 複数行のブロック形式にすると、元の行末コメントが値に混ざる
    { version: "1.2", schema: "core", lineWidth: 0, blockQuote: false },
  ).trimEnd();

const validName = (name: string) =>
  name.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name);
const NAME_ERROR = "名前は、空白や記号（. _ - 以外）を使わずに、100文字以内で入力してください。";
/** 秒までの日時。文書の中の日時はこの形でそろえる */
const timestamp = (at: number) => new Date(at).toISOString().replace(/\.\d+Z$/, "Z");

export type EditResult =
  | { ok: true; raw: string; changed: boolean }
  | { ok: false; error: string };

/**
 * 編集を反映したファイルの内容を作る。
 * §5.3: generated を更新するので、それより前の verified は信頼度に数えられなくなる。
 */
export function applyEdit(
  file: string,
  original: string,
  input: Draft,
  /** always: 項目に変更がなくても generated を更新する */
  editor: { name: string; at: number; always?: boolean },
): EditResult {
  const fail = (error: string): EditResult => ({ ok: false, error });
  const raw = lf(original);
  const before = parseConcept(file, raw).concept;
  const head = raw.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!before || !head) return fail("この文書の書式は、画面から編集できません。");

  const old = draftOf(before);
  const draft = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, k === "body" ? trimLines(lf(v)) : lf(v).trim()]),
  ) as Draft;
  for (const key of Object.keys(LIMITS) as (keyof Draft)[]) {
    const [label, max] = LIMITS[key];
    if (draft[key] !== old[key] && draft[key].length > max) {
      return fail(`${label}は${max.toLocaleString("ja-JP")}文字以内で入力してください。`);
    }
  }
  if (!draft.type) return fail("種類を入力してください。");
  if (!draft.title) return fail("題名を入力してください。");
  if (draft.staleAfter && parseTimestamp(draft.staleAfter) === undefined) {
    return fail("再確認の期限は、2027-04-01 のような実在する日付で入力してください。");
  }
  if (!validName(editor.name)) return fail(NAME_ERROR);
  if (!editor.always && isDeepStrictEqual(draft, old)) return { ok: true, raw: original, changed: false };

  const fields = new Map<string, string | undefined>();
  const set = (key: string, field: keyof Draft, text: (v: string) => string) => {
    if (draft[field] !== old[field]) {
      fields.set(key, draft[field] ? text(draft[field]) : undefined);
    }
  };
  for (const key of ["type", "title", "description", "status"] as const) {
    set(key, key, (v) => line(key, v));
  }
  const tags = draft.tags.split(/[、,\n]/).map((t) => t.trim()).filter(Boolean);
  set("tags", "tags", () =>
    // JSON は YAML としても読める。記号を含まないタグは引用符を省く
    `tags: [${tags.map((t) => (/^[\p{L}][\p{L}\p{N}_-]*$/u.test(t) && !/^(true|false|null)$/i.test(t) ? t : JSON.stringify(t))).join(", ")}]`,
  );
  // 引用符がないと、日付型として読むツールがある
  set("stale_after", "staleAfter", (v) => `stale_after: ${JSON.stringify(v)}`);
  fields.set(
    "generated",
    `generated: { by: ${JSON.stringify(`human:${editor.name}`)}, at: ${JSON.stringify(timestamp(editor.at))} }`,
  );

  const yaml = replaceFields(head[1], fields);
  if (yaml === undefined) return fail("この文書の書式は、画面から編集できません。");
  let body = raw.slice(head[0].length);
  if (draft.body !== old.body) {
    body = `${body.match(/^\n*/)![0] || "\n"}${draft.body}\n`;
  }
  const next = `---\n${yaml}\n---\n${body}`;

  // 書き換えた結果を読み直し、意図した項目だけが変わったことを確かめる
  const after = parseConcept(file, next).concept;
  const others = (c: Concept) =>
    Object.fromEntries(Object.entries(c.frontmatter).filter(([k]) => !fields.has(k)));
  if (
    !after ||
    !isDeepStrictEqual(draftOf(after), { ...draft, status: draft.status || "stable", tags: draft.tags === old.tags ? old.tags : tags.join("、") }) ||
    !isDeepStrictEqual(others(after), others(before))
  ) {
    return fail("この内容では正しく保存できません。項目の書き方を確認してください。");
  }
  return {
    ok: true,
    raw: original.includes("\r\n") ? next.replace(/\n/g, "\r\n") : next,
    changed: true,
  };
}

/**
 * 人が内容を確かめた記録（verified）を加える。本文とほかの項目は1文字も変えない。
 * generated を変えないので、最終更新より後の確認として信頼度に数えられる（§5.3）。
 * 同じ人の前の記録は置き換え、ほかの人の記録は残す。
 */
export function applyVerify(
  file: string,
  original: string,
  checker: { name: string; at: number },
): EditResult {
  const fail = (error: string): EditResult => ({ ok: false, error });
  const unsupported = "この文書の書式には、画面から確認の記録を付けられません。";
  if (!validName(checker.name)) return fail(NAME_ERROR);
  const raw = lf(original);
  const before = parseConcept(file, raw).concept;
  const head = raw.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!before || !head) return fail(unsupported);

  const { contents } = parseDocument(head[1], { version: "1.2", schema: "core" });
  const pair = isMap(contents)
    ? contents.items.find((i) => isScalar(i.key) && i.key.value === "verified")
    : undefined;
  const range = (pair?.value as { range?: [number, number, number] } | null | undefined)?.range;
  const old = before.frontmatter.verified;
  const by = `human:${checker.name}`;
  const records = [
    ...(Array.isArray(old) ? old : old ? [old] : []).filter((v) => v?.by !== by),
    { by, at: timestamp(checker.at) },
  ];
  // 書き直すとコメントが消えたり、別の人の記録に付いたりするときは、手で直してもらう
  if (range && isScalar(pair?.key) && pair.key.range) {
    const text = head[1].slice(pair.key.range[1], range[records.length === 1 ? 1 : 2]);
    if (/\s#/.test(text)) return fail(unsupported);
  }
  const write = (v: unknown) =>
    stringify(v, {
      version: "1.2",
      schema: "core",
      collectionStyle: "flow",
      defaultStringType: "QUOTE_DOUBLE",
      defaultKeyType: "PLAIN",
      lineWidth: 0,
    }).trimEnd();
  const text =
    records.length === 1
      ? `verified: ${write(records[0])}`
      : `verified:\n${records.map((r) => `  - ${write(r)}`).join("\n")}`;
  const yaml = replaceFields(head[1], new Map([["verified", text]]));
  if (yaml === undefined) return fail(unsupported);
  const next = `---\n${yaml}\n---\n${raw.slice(head[0].length)}`;

  // 読み直して、確認の記録だけが意図どおりに変わったことを確かめる
  const after = parseConcept(file, next).concept;
  if (
    !after ||
    !isDeepStrictEqual(after.frontmatter, { ...before.frontmatter, verified: records.length === 1 ? records[0] : records })
  ) {
    return fail(unsupported);
  }
  if (!after.verified.some((v) => v.by === by && v.current)) {
    return fail("最終更新の日時（generated）が読み取れないか、今より先の日時のため、確認を記録しても「未確認」のままになります。先に文書を直してください。");
  }
  return {
    ok: true,
    raw: original.includes("\r\n") ? next.replace(/\n/g, "\r\n") : next,
    changed: true,
  };
}
