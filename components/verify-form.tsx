"use client";

import { startTransition, useActionState, useState } from "react";
import type { EditState } from "@/app/[bundle]/actions";
import { Field } from "@/components/editor";
import { Icon } from "@/components/icon";

/** 内容を確かめた記録を付ける欄。ボタンを押すまでは閉じておく */
export function VerifyForm({
  author,
  action,
}: {
  /** 最後に更新した人（human:sato など） */
  author?: string;
  action: (state: EditState, form: FormData) => Promise<EditState>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [open, setOpen] = useState(false);
  const [checker, setChecker] = useState("");
  const same = author !== undefined && author === `human:${checker.trim()}`;

  return (
    <div id="verify" className="mt-5">
      {!open ? (
        <button
          type="button"
          className="chip inline-flex items-center gap-1.5"
          onClick={() => setOpen(true)}
        >
          <Icon name="verify" />
          確認を記録する
        </button>
      ) : (
        <form
          className="space-y-4 rounded-[var(--radius)] border border-rule p-4"
          // action 属性で送ると、エラーのときも入力が消える
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            startTransition(() => submit(form));
          }}
        >
          <p>
            表示中の内容を読んで、正しいと確かめたことを記録します。本文は変わりません。
          </p>
          <Field label="確認者（必須）" note="例: suzuki。「確認」の欄に human:suzuki と記録します">
            <input
              className="control w-full"
              name="checker"
              autoComplete="username"
              autoFocus
              required
              value={checker}
              onChange={(e) => setChecker(e.target.value)}
            />
          </Field>
          <Field label="コメント" note="例: 施行日と金額を議事録と照合。更新履歴に残ります">
            <input className="control w-full" name="comment" maxLength={200} />
          </Field>
          <p className="text-muted">
            名前は自己申告です。正式な承認の証明にはなりません。
          </p>
          <div role="alert">
            {state.error && <p className="text-attention">⚠ {state.error}</p>}
            {same && (
              <p className="text-attention">
                ⚠ 最後に更新した人と同じ名前です。できれば、別の人が確認してください。
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] bg-accent px-4 text-paper disabled:opacity-60"
              disabled={pending}
            >
              <Icon name="verify" />
              {pending ? "処理しています…" : "確認済みにする"}
            </button>
            <button
              type="button"
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] border border-control px-4 hover:bg-surface"
              onClick={() => setOpen(false)}
            >
              <Icon name="close" />
              キャンセル
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
