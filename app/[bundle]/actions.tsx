"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConceptBody } from "@/components/concept-body";
import { conceptSource, docHref, EDITABLE, type Screen, store } from "@/lib/bundles";
import { applyEdit, type Draft, fingerprint } from "@/lib/edit";
import { linkResolver, readBundle } from "@/lib/okf";
import { isLocalHost } from "@/lib/request";
import { saveFile } from "@/lib/store";

export type EditState = {
  error?: string;
  /** この編集で増える警告 */
  warnings?: string[];
  preview?: React.ReactNode;
};

/** 引数はどれもブラウザから届く値なので、信用せずに確かめる */
export async function submitEdit(
  name: string,
  id: string,
  opened: string,
  from: Screen,
  _: EditState,
  form: FormData,
): Promise<EditState> {
  if (!EDITABLE) return { error: "編集は開発サーバでだけ使えます。" };
  // proxy.ts でも確かめているが、書き換える処理は単独でも守る
  if (!isLocalHost((await headers()).get("host"))) {
    return { error: "localhost か 127.0.0.1 で開いてください。" };
  }
  // 移動先は決まった2通りだけにする
  const screen: Screen = from === "full" ? "full" : "studio";
  const source = conceptSource(name, id);
  if (!source) return { error: "文書が見つかりません。移動または削除された可能性があります。" };
  const { bundle, concept, contents, raw } = source;
  const stale = {
    error:
      "編集を始めたあとに、文書が変更されました。上書きを避けるため、処理を止めました。必要な部分を控えてから、ページを読み込み直してください。",
  };
  if (fingerprint(raw) !== opened) return stale;

  const field = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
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
  const editor = field("editor").trim();
  if (saving && !editor) return { error: "編集者の名前を入力してください。" };
  const message = field("message").trim();
  if (saving && (!message || message.length > 200 || /\p{Cc}/u.test(message))) {
    return { error: "変更の理由を、改行なしの200文字以内で入力してください。" };
  }
  const at = Date.now();
  const result = applyEdit(concept.file, raw, draft, { name: saving ? editor : "preview", at });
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
    const edit = { bundle: name, path: concept.file, before: raw, after: result.raw, editor, message, at };
    let saved: ReturnType<typeof saveFile>;
    try {
      saved = saveFile(store(), edit);
    } catch (e) {
      console.error(e);
      return { error: "変更履歴（Git）に記録できなかったため、保存を取り消しました。詳しい原因は開発サーバのログにあります。" };
    }
    if (saved === "stale") return stale;
    if (saved === "diverged") {
      return {
        error:
          "data/repo のファイルが直接変更されています。変更をコミットし、npm run db:sync で反映してから編集してください。",
      };
    }
    // 参照元の文書や一覧の表示も変わる
    revalidatePath("/", "layout");
  }
  redirect(docHref(screen, name, id));
}
