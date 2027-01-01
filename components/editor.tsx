"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useState } from "react";
import { Icon } from "@/components/icon";
import type { EditState } from "@/app/[bundle]/actions";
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
  const uid = useId();

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // 画面内のリンク（グラフの点も含む）で移るときは beforeunload が起きない
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element && e.target.closest("a[href]");
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (confirm("保存していない変更があります。破棄して移動しますか？")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const warnings = state.warnings ?? [];
  const showPreview = previewing && !state.error;

  return (
    <form
      className="@container mt-6"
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
      <div className="grid gap-10 @[60rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <div className="mb-3 flex min-h-9 items-center justify-between gap-4">
            <label htmlFor={`${uid}body`} className="font-semibold">
              {showPreview ? "本文のプレビュー" : "本文（Markdown）"}
            </label>
            {showPreview ? (
              <button
                key="edit"
                type="button"
                className="chip inline-flex items-center gap-1.5"
                onClick={() => setPreviewing(false)}
              >
                <Icon name="edit" />
                編集に戻る
              </button>
            ) : (
              <button
                key="preview"
                className="chip inline-flex items-center gap-1.5"
                name="intent"
                value="preview"
                formNoValidate
                disabled={pending}
              >
                <Icon name="preview" />
                プレビュー
              </button>
            )}
          </div>
          <textarea
            id={`${uid}body`}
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
              list={`${uid}types`}
              defaultValue={draft.type}
              required
            />
          </Field>
          <datalist id={`${uid}types`}>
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
          <Signature example="宿泊費の上限を改定" />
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
          <Warnings title="この編集で" items={warnings} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] bg-accent px-4 text-paper disabled:opacity-60"
            name="intent"
            value="save"
            disabled={pending}
          >
            <Icon name="save" />
            {pending ? "処理しています…" : warnings.length > 0 ? "警告を残したまま保存" : "保存"}
          </button>
          <Link
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius)] border border-control px-4 hover:bg-surface"
            href={cancelHref}
            scroll={false}
          >
            <Icon name="close" />
            キャンセル
          </Link>
        </div>
      </div>
    </form>
  );
}

export function Field({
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

/** 保存するときに必ず書く、編集者と変更の理由 */
export function Signature({ example }: { example: string }) {
  return (
    <>
      <Field label="編集者（必須）" note="例: tanaka。「作成」の欄に human:tanaka と記録します">
        <input className="control w-full" name="editor" autoComplete="username" required />
      </Field>
      <Field label="変更の理由（必須）" note={`例: ${example}。更新履歴に残ります`}>
        <input className="control w-full" name="message" maxLength={200} required />
      </Field>
    </>
  );
}

/** 保存すると増える警告 */
export function Warnings({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mb-4 max-h-[30vh] overflow-y-auto rounded-[var(--radius)] border border-attention px-4 py-3">
      <p className="text-attention">
        ⚠ {title}、警告が{items.length}件増えます
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm wrap-anywhere">
        {items.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </div>
  );
}
