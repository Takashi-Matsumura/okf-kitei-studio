"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import type { EditState } from "@/app/[bundle]/actions";
import { Signature, Warnings } from "@/components/editor";
import { Icon } from "@/components/icon";

/** 前の版に戻す前の確認。差分は、この欄の下に表示する */
export function RestoreForm({
  warnings: initial,
  cancelHref,
  action,
}: {
  /** 戻すと増える警告 */
  warnings: string[];
  cancelHref: string;
  action: (state: EditState, form: FormData) => Promise<EditState>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const warnings = state.warnings ?? initial;
  return (
    <form
      className="mt-4"
      // action 属性で送ると、エラーのときも入力が消える
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => submit(form));
      }}
    >
      <div role="alert">
        {state.error && <p className="mb-4 text-attention">⚠ {state.error}</p>}
        <Warnings title="この版に戻すと" items={warnings} />
      </div>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <Signature example="改定を取り消すため" />
      </div>
      <input type="hidden" name="accepted" value={JSON.stringify(warnings)} />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] bg-accent px-4 text-paper disabled:opacity-60"
          disabled={pending}
        >
          <Icon name="restore" />
          {pending ? "処理しています…" : warnings.length > 0 ? "警告を残したまま戻す" : "この内容に戻す"}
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
    </form>
  );
}
