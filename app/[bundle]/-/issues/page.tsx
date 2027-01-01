import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptBody } from "@/components/concept-body";
import { PageTitle } from "@/components/page-title";
import { bundleHref, conceptHref, issuesHref, listBundles, loadBundle } from "@/lib/bundles";
import { linkResolver } from "@/lib/okf";
import { countIssues, FILTERS, filterIssues, type OpenIssue, openIssues } from "@/lib/open-issues";
import { decodeParam } from "@/lib/request";

type Props = PageProps<"/[bundle]/-/issues">;

export const metadata: Metadata = { title: "決めることの一覧" };

const PROGRESS: Record<OpenIssue["progress"], string> = {
  none: "案なし",
  partial: "案あり（一部は未定）",
  full: "案あり",
};

export function generateStaticParams() {
  const names = listBundles();
  return (names.length ? names : ["__placeholder__"]).map((bundle) => ({ bundle }));
}

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">決めることを集めています…</p>}>
      <Issues params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Issues({ params, searchParams }: Props) {
  const name = decodeParam((await params).bundle);
  const bundle = loadBundle(name);
  if (!bundle) notFound();

  const query = await searchParams;
  const all = openIssues(bundle.concepts);
  // URL から届く値なので、用意した絞り込みと一致した場合だけ使う
  const filter = FILTERS.find((f) => f.key === query.show) ?? FILTERS[0];
  const groups = filterIssues(all, filter.match);
  const doc = bundle.concepts.find((c) => c.id === query.doc)?.id;

  return (
    <>
      <nav aria-label="パンくず" className="text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      <PageTitle name={name} bundle={bundle} doc={doc}>
        決めることの一覧
      </PageTitle>
      <p className="mt-2 text-muted">
        各文書の「決めること」と「確認が必要な点」を集めています。内容を直すときは、元の文書を編集します。
      </p>
      <nav aria-label="絞り込み" className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            className="chip inline-flex items-center"
            href={issuesHref(name, f.key, doc)}
            aria-current={f === filter || undefined}
            scroll={false}
          >
            {f.label} {countIssues(filterIssues(all, f.match))}
          </Link>
        ))}
      </nav>
      {groups.length === 0 && <p className="mt-8 text-muted">該当なし</p>}
      {groups.map((g) => {
        const resolve = linkResolver(bundle, g.file);
        const body = (text: string) => (
          <ConceptBody body={text} resolve={resolve} hrefFor={(id) => conceptHref(name, id)} />
        );
        const anchor = filter.key === "confirm" ? "legal" : "open-issues";
        return (
          <section key={g.id} className="mt-8">
            <h2 className="border-b border-rule pb-2 font-semibold">
              <Link className="link wrap-anywhere" href={`${conceptHref(name, g.id)}#${anchor}`}>
                {g.title}
              </Link>
              （{g.issues.length}件）
              {g.owner && <span className="text-sm font-normal text-muted">{g.owner}</span>}
            </h2>
            <ul>
              {g.issues.map((i, n) => (
                <li
                  key={n}
                  className={`gap-x-6 gap-y-1 border-b border-rule py-3 ${
                    i.kind === "decide" ? "grid md:grid-cols-2" : ""
                  }`}
                >
                  <div className="min-w-0">{body(i.question)}</div>
                  {i.kind === "decide" && (
                    <div className="min-w-0">
                      <p className={`text-sm ${i.progress === "none" ? "text-attention" : "text-muted"}`}>
                        {PROGRESS[i.progress]}
                      </p>
                      {i.proposal && i.proposal !== "未定" && body(i.proposal)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
