import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptDetail } from "@/components/concept-detail";
import { EditPane } from "@/components/edit-pane";
import { Explorer } from "@/components/explorer";
import {
  conceptHref,
  EDITABLE,
  impactHref,
  listBundles,
  loadBundle,
  reviewHref,
  type StudioView,
  studioHref,
} from "@/lib/bundles";
import { attentionReasons } from "@/lib/labels";
import { layoutGraph } from "@/lib/layout";
import { requestTime } from "@/lib/now";
import { freshness, parseTimestamp } from "@/lib/okf";
import { reviewItems } from "@/lib/review";

export function generateStaticParams() {
  const names = listBundles();
  return (names.length ? names : ["__placeholder__"]).map((bundle) => ({ bundle }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[bundle]">): Promise<Metadata> {
  const { bundle } = await params;
  return { title: loadBundle(decodeURIComponent(bundle))?.title };
}

const day = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeZone: "Asia/Tokyo",
});

/** 読めない期限は、直せるようにそのまま見せる */
function formatDay(value: string) {
  const at = parseTimestamp(value);
  return at === undefined ? value : day.format(at);
}

export default function Page({ params, searchParams }: PageProps<"/[bundle]">) {
  return (
    <Suspense fallback={<p className="text-muted">バンドルを読み込んでいます…</p>}>
      <BundleView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BundleView({ params, searchParams }: PageProps<"/[bundle]">) {
  const name = decodeURIComponent((await params).bundle);
  const bundle = loadBundle(name);
  if (!bundle) notFound();

  const query = await searchParams;
  const concept = bundle.concepts.find((c) => c.id === query.doc);
  const view: StudioView =
    query.view === "doc" || (query.view === "edit" && EDITABLE) ? query.view : "list";
  const tabs = [
    { view: "list" as const, label: "一覧" },
    { view: "doc" as const, label: "ビューア" },
    ...(EDITABLE ? [{ view: "edit" as const, label: "エディタ" }] : []),
  ].map((t) => ({ ...t, href: studioHref(name, t.view, concept?.id) }));

  const now = await requestTime();

  const overdue = reviewItems(bundle.concepts, now).filter(
    (i) => i.group === "overdue",
  ).length;
  const positions = layoutGraph(
    bundle.concepts.map((c) => c.id),
    bundle.edges,
  );
  const items = bundle.concepts.map((c) => ({
    id: c.id,
    href: conceptHref(name, c.id),
    studioHref: studioHref(name, "doc", c.id),
    due: c.staleAfter && formatDay(c.staleAfter),
    title: c.title,
    type: c.type,
    description: c.description,
    tags: c.tags,
    trust: c.trust,
    attention: attentionReasons(c.status, c.trust, freshness(c.staleAfter, now)),
    position: positions[c.id],
  }));

  return (
    <>
      <h1 className="text-2xl font-semibold">{bundle.title}</h1>
      {bundle.description && (
        <p className="mt-2 max-w-3xl text-muted">{bundle.description}</p>
      )}
      <p className="mt-2 text-sm text-muted">
        OKF {bundle.okfVersion ?? "バージョン未記載"}
        {bundle.license && `・ライセンス ${bundle.license}`}
      </p>
      <p className="mt-4">
        <Link className="link" href={reviewHref(name)}>
          見直し期限の一覧
        </Link>
        {overdue > 0 && (
          <span className="ml-3 text-sm text-attention">⚠ 期限切れ {overdue}件</span>
        )}
        <Link className="link ml-6" href={impactHref(name)}>
          変更の影響範囲
        </Link>
      </p>
      {bundle.warnings.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-attention">
            読み込み時の警告 {bundle.warnings.length}件
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 wrap-anywhere">
            {bundle.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      <Explorer
        items={items}
        edges={bundle.edges}
        view={view}
        selected={concept?.id}
        tabs={tabs}
      >
        {!concept ? (
          <p className="text-muted">グラフか一覧で、文書を選んでください。</p>
        ) : view === "edit" ? (
          <>
            <h2 className="text-2xl font-semibold wrap-anywhere">{concept.title}</h2>
            <p className="mt-1 text-sm text-muted">
              <code>{concept.file}</code>
            </p>
            <EditPane name={name} bundle={bundle} id={concept.id} from="studio" />
          </>
        ) : view === "doc" ? (
          <ConceptDetail
            name={name}
            bundle={bundle}
            concept={concept}
            now={now}
            hrefFor={(id) => studioHref(name, "doc", id)}
            heading="h2"
            action={
              <Link className="link shrink-0 pt-1 text-sm" href={conceptHref(name, concept.id)}>
                全画面で開く
              </Link>
            }
          />
        ) : null}
      </Explorer>
    </>
  );
}
