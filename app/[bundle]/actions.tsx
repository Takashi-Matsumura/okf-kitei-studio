"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConceptBody } from "@/components/concept-body";
import {
  conceptSource,
  docHref,
  EDITABLE,
  historyHref,
  restoreOf,
  type Screen,
  store,
} from "@/lib/bundles";
import { applyEdit, applyVerify, type Draft, fingerprint } from "@/lib/edit";
import { linkResolver, readBundle } from "@/lib/okf";
import { isLocalHost } from "@/lib/request";
import { saveFile } from "@/lib/store";
import { formatTime } from "@/lib/time";

export type EditState = {
  error?: string;
  /** この編集で増える警告 */
  warnings?: string[];
  preview?: React.ReactNode;
};

const STALE = {
  error:
    "画面を開いたあとに、文書が変更されました。上書きを避けるため、処理を止めました。必要な部分を控えてから、ページを読み込み直してください。",
};

const textOf = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** 書き換えてよい環境か。proxy.ts でも確かめているが、書き換える処理は単独でも守る */
async function refusal(): Promise<EditState | undefined> {
  if (!EDITABLE) return { error: "編集は開発サーバでだけ使えます。" };
  if (!isLocalHost((await headers()).get("host"))) {
    return { error: "localhost か 127.0.0.1 で開いてください。" };
  }
}

/** 編集者と変更の理由。足りなければ error を返す */
function signature(form: FormData) {
  const editor = textOf(form, "editor").trim();
  const message = textOf(form, "message").trim();
  if (!editor) return { error: "編集者の名前を入力してください。" };
  if (!message || message.length > 200 || /\p{Cc}/u.test(message)) {
    return { error: "変更の理由を、改行なしの200文字以内で入力してください。" };
  }
  return { editor, message };
}

/** データベースと Git に保存する。保存できなければ、画面に出す内容を返す */
function save(edit: Parameters<typeof saveFile>[1]): EditState | undefined {
  let saved: ReturnType<typeof saveFile>;
  try {
    saved = saveFile(store(), edit);
  } catch (e) {
    console.error(e);
    return { error: "更新履歴（Git）に記録できなかったため、保存を取り消しました。詳しい原因は開発サーバのログにあります。" };
  }
  if (saved === "stale") return STALE;
  if (saved === "diverged") {
    return {
      error:
        "data/repo のファイルが直接変更されています。変更をコミットし、npm run db:sync で反映してから編集してください。",
    };
  }
  // 参照元の文書や一覧の表示も変わる
  revalidatePath("/", "layout");
}

/** 引数はどれもブラウザから届く値なので、信用せずに確かめる */
export async function submitEdit(
  name: string,
  id: string,
  opened: string,
  from: Screen,
  _: EditState,
  form: FormData,
): Promise<EditState> {
  const refused = await refusal();
  if (refused) return refused;
  // 移動先は決まった2通りだけにする
  const screen: Screen = from === "full" ? "full" : "studio";
  const source = conceptSource(name, id);
  if (!source) return { error: "文書が見つかりません。移動または削除された可能性があります。" };
  const { bundle, concept, contents, raw } = source;
  if (fingerprint(raw) !== opened) return STALE;

  const field = (key: string) => textOf(form, key);
  const draft: Draft = {
    title: field("title"),
    type: field("type"),
    description: field("description"),
    status: field("status"),
    staleAfter: field("staleAfter"),
    tags: field("tags"),
    body: field("body"),
  };
  const saving = field("intent") === "save";
  const signed = saving ? signature(form) : { editor: "preview", message: "" };
  if (signed.error !== undefined) return { error: signed.error };
  const { editor, message } = signed;
  const at = Date.now();
  const result = applyEdit(concept.file, raw, draft, { name: editor, at });
  if (!result.ok) return { error: result.error };

  const known = new Set(bundle.warnings);
  const after = readBundle(name, new Map(contents).set(concept.file, result.raw));
  const warnings = after.warnings.filter((w) => !known.has(w));

  if (!saving) {
    return {
      warnings,
      preview: (
        <ConceptBody
          body={draft.body}
          resolve={linkResolver(after, concept.file)}
          hrefFor={(to) => docHref(screen, name, to)}
        />
      ),
    };
  }
  // 画面で見せた警告と同じ場合だけ、承知のうえの保存とみなす
  if (warnings.length > 0 && field("accepted") !== JSON.stringify(warnings)) {
    return { warnings };
  }
  if (result.changed) {
    const failed = save({ bundle: name, path: concept.file, before: raw, after: result.raw, editor, message, at });
    if (failed) return failed;
  }
  redirect(docHref(screen, name, id));
}

/** 文書を rev の版の内容に戻す。履歴は消さず、新しい更新として記録する */
export async function submitRestore(
  name: string,
  id: string,
  opened: string,
  rev: string,
  _: EditState,
  form: FormData,
): Promise<EditState> {
  const refused = await refusal();
  if (refused) return refused;
  const signed = signature(form);
  if (signed.error !== undefined) return { error: signed.error };
  const { editor, message } = signed;
  const at = Date.now();
  const target = restoreOf(name, id, rev, { name: editor, at });
  if (!target) return { error: "戻す版が見つかりません。ページを読み込み直してください。" };
  const { raw, version, plan } = target;
  if (fingerprint(raw) !== opened) return STALE;
  if (plan.kind === "same") return { error: "今の内容は、この版と同じです。" };
  if (plan.kind === "error") return { error: plan.error };
  // 画面で見せた警告と同じ場合だけ、承知のうえで戻すとみなす
  if (plan.warnings.length > 0 && textOf(form, "accepted") !== JSON.stringify(plan.warnings)) {
    return { warnings: plan.warnings };
  }
  const failed = save({
    bundle: name,
    path: conceptSource(name, id)!.concept.file,
    before: raw,
    after: plan.raw,
    editor,
    message: `${formatTime(version.at)}の版に戻す: ${message}`,
    at,
  });
  if (failed) return failed;
  redirect(historyHref(name, id));
}

/** 文書の内容を人が確かめたことを記録する。本文は変えない */
export async function submitVerify(
  name: string,
  id: string,
  opened: string,
  from: Screen,
  _: EditState,
  form: FormData,
): Promise<EditState> {
  const refused = await refusal();
  if (refused) return refused;
  const checker = textOf(form, "checker").trim();
  const comment = textOf(form, "comment").trim();
  if (!checker) return { error: "確認者の名前を入力してください。" };
  if (comment.length > 200 || /\p{Cc}/u.test(comment)) {
    return { error: "コメントは、改行なしの200文字以内で入力してください。" };
  }
  const source = conceptSource(name, id);
  if (!source) return { error: "文書が見つかりません。移動または削除された可能性があります。" };
  const { concept, raw } = source;
  // 確認者が見た内容と、記録を付ける内容が同じ場合だけ受け付ける
  if (fingerprint(raw) !== opened) return STALE;
  const at = Date.now();
  const result = applyVerify(concept.file, raw, { name: checker, at });
  if (!result.ok) return { error: result.error };
  const failed = save({
    bundle: name,
    path: concept.file,
    before: raw,
    after: result.raw,
    editor: checker,
    message: `内容を確認${comment && `: ${comment}`}`,
    at,
  });
  if (failed) return failed;
  redirect(docHref(from === "full" ? "full" : "studio", name, id));
}
