"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import type { EditState } from "@/app/[bundle]/-/edit/[...id]/actions";
import type { Draft } from "@/lib/edit";
import { statusLabel } from "@/lib/labels";

const AREA =
  "block w-full rounded-[var(--radius)] border border-control bg-paper px-3 py-2";

export function Editor({
  draft,
  types,
  cancelHref,
  action,
}: {
  draft: Draft;
  /** 入力候補にする、バンドル内の種類 */
  types: string[];
  cancelHref: string;
  action: (state: EditState, form: FormData) => Promise<EditState>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [previewing, setPreviewing] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const warnings = state.warnings ?? [];
  const showPreview = previewing && !state.error;

  return (
    <form
      className="mt-8"
      onChange={() => setDirty(true)}
      // action 属性で送ると、エラーのときも入力が消える
      onSubmit={(e) => {
        e.preventDefault();
        const button = (e.nativeEvent as SubmitEvent).submitter;
        const form = new FormData(e.currentTarget, button);
        setPreviewing(form.get("intent") === "preview");
        startTransition(() => submit(form));
      }}
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <div className="mb-3 flex min-h-9 items-center justify-between gap-4">
            <label htmlFor="body" className="font-semibold">
              {showPreview ? "本文のプレビュー" : "本文（Markdown）"}
            </label>
            {showPreview ? (
              <button key="edit" type="button" className="chip" onClick={() => setPreviewing(false)}>
                編集に戻る
              </button>
            ) : (
              <button key="preview" className="chip" name="intent" value="preview" formNoValidate disabled={pending}>
                プレビュー
              </button>
            )}
          </div>
          <textarea
            id="body"
            name="body"
            hidden={showPreview}
            defaultValue={draft.body}
            spellCheck={false}
            className={`${AREA} min-h-[32rem] resize-y font-mono text-sm leading-7 field-sizing-content`}
          />
          {showPreview &&
            (pending ? <p className="text-muted">プレビューを作っています…</p> : state.preview)}
        </div>

        <div className="min-w-0 space-y-4 text-sm">
          <Field label="題名">
            <input className="control w-full" name="title" defaultValue={draft.title} required />
          </Field>
          <Field label="種類">
            <input
              className="control w-full"
              name="type"
              list="concept-types"
              defaultValue={draft.type}
              required
            />
          </Field>
          <datalist id="concept-types">
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <Field label="説明">
            <textarea className={AREA} name="description" rows={3} defaultValue={draft.description} />
          </Field>
          <Field label="状態">
            <select className="control w-full" name="status" defaultValue={draft.status}>
              {[...new Set(["draft", "stable", "deprecated", draft.status])].map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="再確認の期限" note="例: 2027-04-01。空にすると期限なし">
            <input className="control w-full" name="staleAfter" defaultValue={draft.staleAfter} />
          </Field>
          <Field label="タグ" note="「、」で区切る">
            <input className="control w-full" name="tags" defaultValue={draft.tags} />
          </Field>
          <Field label="編集者（必須）" note="例: tanaka。「作成」の欄に human:tanaka と記録します">
            <input className="control w-full" name="editor" autoComplete="username" required />
          </Field>
        </div>
      </div>

      <input type="hidden" name="accepted" value={JSON.stringify(warnings)} />
      <p className="mt-8 mb-5 text-sm text-muted">
        保存すると最終更新が変わり、信頼度は「未確認」に戻ります。これまでの確認の記録は残ります。
      </p>
      {/* 本来の位置が画面の外にある間だけ、画面の下に重ねて表示される */}
      <div className="editor-bar sticky bottom-0 z-10 -mx-2 border-t border-rule bg-paper px-2 py-4">
        <div role="alert">
          {state.error && <p className="mb-4 text-attention">⚠ {state.error}</p>}
          {warnings.length > 0 && (
            <div className="mb-4 max-h-[30vh] overflow-y-auto rounded-[var(--radius)] border border-attention px-4 py-3">
              <p className="text-attention">⚠ この編集で、警告が{warnings.length}件増えます</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm wrap-anywhere">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button
            className="min-h-10 cursor-pointer rounded-[var(--radius)] bg-accent px-4 text-paper disabled:opacity-60"
            name="intent"
            value="save"
            disabled={pending}
          >
            {pending ? "処理しています…" : warnings.length > 0 ? "警告を残したまま保存" : "保存する"}
          </button>
          <Link className="link" href={cancelHref}>
            保存せずに戻る
          </Link>
        </div>
      </div>
    </form>
  );
}

function Field({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {note && <span className="mt-1 block text-muted">{note}</span>}
    </label>
  );
}
