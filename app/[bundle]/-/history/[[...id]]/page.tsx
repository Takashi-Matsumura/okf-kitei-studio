import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { submitRestore } from "@/app/[bundle]/actions";
import { Icon } from "@/components/icon";
import { PageTitle } from "@/components/page-title";
import { RestoreForm } from "@/components/restore-form";
import {
  bundleHref,
  conceptHref,
  diffsOf,
  diffTo,
  EDITABLE,
  historyHref,
  historyOf,
  listBundles,
  loadBundle,
  restoreOf,
} from "@/lib/bundles";
import { fingerprint } from "@/lib/edit";
import { requestTime } from "@/lib/now";
import { type DiffLine, LOG_LIMIT } from "@/lib/repo";
import { decodeParam } from "@/lib/request";
import { formatTime } from "@/lib/time";

type Props = PageProps<"/[bundle]/-/history/[[...id]]">;

export const metadata: Metadata = { title: "更新履歴" };

export function generateStaticParams() {
  const all = listBundles().map((bundle) => ({ bundle, id: [] as string[] }));
  return all.length ? all : [{ bundle: "__placeholder__", id: [] }];
}

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">更新履歴を読んでいます…</p>}>
      <HistoryView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function HistoryView({ params, searchParams }: Props) {
  const { bundle: rawName, id: segments = [] } = await params;
  const { rev, doc, restore } = await searchParams;
  const name = decodeParam(rawName);
  const bundle = loadBundle(name);
  if (!bundle) notFound();
  const id = segments.map(decodeParam).join("/");
  const concept = bundle.concepts.find((c) => c.id === id);
  if (id && !concept) notFound();

  const commits = historyOf(name, concept?.file);
  // rev は URL 由来。履歴にあるものだけを Git に渡す
  const selected = commits.find((c) => c.rev === rev) ?? commits[0];
  const { diffs, rest } = selected
    ? diffsOf(name, selected.rev, concept?.file)
    : { diffs: [], rest: [] };
  // 名前は、保存するときに入力された編集者に置き換わる
  const target =
    EDITABLE && concept && selected
      ? restoreOf(name, concept.id, selected.rev, { name: "戻した人", at: await requestTime() })
      : null;
  const plan = target?.plan;
  const restoring = restore === "1" && rev === selected?.rev && plan?.kind === "ready";
  const back = concept?.id ?? (typeof doc === "string" ? doc : undefined);
  const hrefOf = (to: string) =>
    `${historyHref(name, concept?.id)}?${new URLSearchParams({ rev: to, ...(!concept && back && { doc: back }) })}`;

  return (
    <>
      <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
        {concept && (
          <>
            <span aria-hidden>/</span>
            <Link className="link" href={historyHref(name)}>
              更新履歴
            </Link>
          </>
        )}
      </nav>
      <PageTitle name={name} bundle={bundle} doc={back}>
        {concept ? `「${concept.title}」の更新履歴` : "更新履歴"}
      </PageTitle>
      <p className="mt-2 text-muted">
        新しい順です。選ぶと、そのときの差分を表示します。
        {commits.length === LOG_LIMIT && `最近の${LOG_LIMIT}件だけを表示しています。`}
      </p>

      {!selected ? (
        <p className="mt-6">変更の記録はまだありません。</p>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <ol className="border-t border-rule lg:max-h-[75vh] lg:overflow-y-auto">
            {commits.map((c) => {
              const current = c.rev === selected.rev;
              return (
                <li key={c.rev} className="border-b border-rule">
                  <Link
                    href={hrefOf(c.rev)}
                    scroll={false}
                    aria-current={current ? "true" : undefined}
                    className={`block border-l-4 px-3 py-3 wrap-anywhere hover:bg-surface ${
                      current ? "border-accent bg-surface" : "border-transparent"
                    }`}
                  >
                    <span className="block font-medium">{c.message}</span>
                    <span className="block text-sm text-muted">
                      {c.author}・{formatTime(c.at)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <section aria-label="差分" className="min-w-0">
            <h2 className="font-semibold wrap-anywhere">{selected.message}</h2>
            <p className="mt-1 text-sm text-muted">
              {selected.author}・{formatTime(selected.at)}・<code>{selected.rev.slice(0, 7)}</code>
            </p>
            {concept && target && plan?.kind === "ready" && restoring && (
              <>
                <h3 className="mt-6 text-lg font-semibold">
                  {formatTime(selected.at)}の版に戻しますか？
                </h3>
                <p className="mt-2 text-muted">
                  この更新をした直後の内容に戻します。履歴は消えず、新しい更新として記録します。信頼度は「未確認」になります。
                </p>
                <RestoreForm
                  key={`${selected.rev} ${fingerprint(target.raw)}`}
                  warnings={plan.warnings}
                  cancelHref={hrefOf(selected.rev)}
                  action={submitRestore.bind(null, name, concept.id, fingerprint(target.raw), selected.rev)}
                />
                <h3 className="mt-8 font-semibold">今の内容から変わるところ</h3>
                <Diff lines={diffTo(name, concept.file, plan.raw)} />
              </>
            )}
            {plan && !restoring && (
              <div className="mt-4">
                {plan.kind === "ready" && (
                  <Link
                    className="chip inline-flex items-center gap-1.5"
                    href={`${hrefOf(selected.rev)}&restore=1`}
                    scroll={false}
                  >
                    <Icon name="restore" />
                    この版に戻す
                  </Link>
                )}
                {plan.kind === "same" && (
                  <p className="text-sm text-muted">今の本文と項目は、この版と同じです。</p>
                )}
                {plan.kind === "error" && <p className="text-sm text-muted">{plan.error}</p>}
              </div>
            )}
            {!restoring && diffs.map(({ file, lines }) => {
              const changed = bundle.concepts.find((c) => c.file === file);
              const count = (kind: DiffLine["kind"]) => lines.filter((l) => l.kind === kind).length;
              return (
                // 取り込みのように多くの文書が変わったときは、閉じておく
                <details key={`${selected.rev} ${file}`} open={diffs.length <= 3} className="mt-5">
                  <summary className="cursor-pointer wrap-anywhere">
                    <span className="font-medium">{changed?.title ?? file}</span>
                    <span className="ml-3 text-sm text-muted">
                      追加 {count("add")}行・削除 {count("remove")}行
                    </span>
                  </summary>
                  {changed && !concept && (
                    <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
                      <Link className="link" href={conceptHref(name, changed.id)}>
                        今の文書を開く
                      </Link>
                      <Link className="link" href={`${historyHref(name, changed.id)}?rev=${selected.rev}`}>
                        この文書だけの履歴{EDITABLE && "・前の版に戻す"}
                      </Link>
                    </p>
                  )}
                  <Diff lines={lines} />
                </details>
              );
            })}
            {!restoring && rest.length > 0 && (
              <details className="mt-5">
                <summary className="cursor-pointer font-medium">
                  ほかに変わった文書（{rest.length}件）
                </summary>
                <p className="mt-2 text-sm text-muted">
                  数が多いため、差分を省いています。文書を選ぶと表示します。
                </p>
                <ul className="mt-2 space-y-1 text-sm wrap-anywhere">
                  {rest.map((file) => {
                    const changed = bundle.concepts.find((c) => c.file === file);
                    return (
                      <li key={file}>
                        {changed ? (
                          <Link
                            className="link"
                            href={`${historyHref(name, changed.id)}?rev=${selected.rev}`}
                            prefetch={false}
                          >
                            {changed.title}
                          </Link>
                        ) : (
                          file
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </section>
        </div>
      )}
    </>
  );
}

const STYLE: Record<DiffLine["kind"], { mark: string; label?: string; className: string }> = {
  same: { mark: " ", className: "" },
  add: { mark: "+", label: "追加: ", className: "diff-add" },
  remove: { mark: "−", label: "削除: ", className: "diff-remove" },
  gap: { mark: "…", className: "text-muted" },
};

function Diff({ lines }: { lines: DiffLine[] }) {
  if (lines.length === 0) {
    return <p className="mt-3 text-sm text-muted">表示できる行の差分はありません。</p>;
  }
  return (
    <div className="mt-3 rounded-[var(--radius)] border border-rule py-2 font-mono text-sm leading-6">
      {lines.map(({ kind, text }, i) => (
        <div key={i} className={`flex gap-3 px-3 ${STYLE[kind].className}`}>
          <span aria-hidden className="w-3 shrink-0 select-none">
            {STYLE[kind].mark}
          </span>
          {STYLE[kind].label && <span className="sr-only">{STYLE[kind].label}</span>}
          <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{text}</span>
        </div>
      ))}
    </div>
  );
}
