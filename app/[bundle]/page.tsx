import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptDetail } from "@/components/concept-detail";
import { EditPane } from "@/components/edit-pane";
import { Explorer } from "@/components/explorer";
import { Icon, IconLink } from "@/components/icon";
import {
  conceptHref,
  EDITABLE,
  historyHref,
  impactHref,
  issuesHref,
  listBundles,
  loadBundle,
  reviewHref,
  type StudioView,
  studioHref,
} from "@/lib/bundles";
import { groupByCategory } from "@/lib/category";
import { attentionReasons } from "@/lib/labels";
import { cachedLayout } from "@/lib/layout";
import { requestTime } from "@/lib/now";
import { categoryOf, freshness, parseTimestamp } from "@/lib/okf";
import { countIssues, FILTERS, filterIssues, openIssues } from "@/lib/open-issues";
import { decodeParam } from "@/lib/request";
import { reviewItems } from "@/lib/review";
import { parentsOf } from "@/lib/parents";
import { TERM } from "@/lib/structure";

export function generateStaticParams() {
  const names = listBundles();
  return (names.length ? names : ["__placeholder__"]).map((bundle) => ({ bundle }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[bundle]">): Promise<Metadata> {
  const { bundle } = await params;
  return { title: loadBundle(decodeParam(bundle))?.title };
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
  const name = decodeParam((await params).bundle);
  const bundle = loadBundle(name);
  if (!bundle) notFound();

  const query = await searchParams;
  const concept = bundle.concepts.find((c) => c.id === query.doc);
  const view: StudioView =
    query.view === "doc" || (query.view === "edit" && EDITABLE) ? query.view : "list";
  const categories = [...new Set(bundle.concepts.flatMap((c) => categoryOf(c) ?? []))].sort(
    (a, b) => a.localeCompare(b, "ja"),
  );
  // URL から届く値なので、実際にあるカテゴリと一致した場合だけ使う
  const category = categories.find((c) => c === query.category);
  const tabs = [
    { view: "list" as const, label: "一覧", icon: "list" as const },
    { view: "doc" as const, label: "ビューア", icon: "view" as const },
  ].map((t) => ({ ...t, href: studioHref(name, t.view, concept?.id, category) }));

  const now = await requestTime();

  const overdue = reviewItems(bundle.concepts, now).filter(
    (i) => i.group === "overdue",
  ).length;
  const toDecide = countIssues(filterIssues(openIssues(bundle.concepts), FILTERS[0].match));
  const positions = cachedLayout(
    bundle.concepts.map((c) => c.id),
    bundle.edges,
  );
  const termIds = new Set(bundle.concepts.filter((c) => c.type === TERM).map((c) => c.id));
  // 用語を除いて描くときは、用語に引かれて固まらないよう、文書だけで位置を決める
  const docPositions = cachedLayout(
    bundle.concepts.filter((c) => c.type !== TERM).map((c) => c.id),
    bundle.edges.filter((e) => !termIds.has(e.from) && !termIds.has(e.to)),
  );
  const parents = parentsOf(bundle);
  const items = bundle.concepts.map((c) => ({
    id: c.id,
    href: conceptHref(name, c.id),
    studioHref: studioHref(name, "doc", c.id, category),
    category: categoryOf(c),
    parent: parents[c.id][0],
    due: c.staleAfter && formatDay(c.staleAfter),
    title: c.title,
    type: c.type,
    description: c.description,
    tags: c.tags,
    trust: c.trust,
    attention: attentionReasons(c.status, c.trust, freshness(c.staleAfter, now)),
    position: positions[c.id],
  }));

  const grouped = groupByCategory(items, bundle.edges);
  const groupPositions = cachedLayout(
    [...new Set(Object.values(grouped.shownAs))],
    grouped.edges,
  );
  const categoryLinks = [undefined, ...categories].map((c) => ({
    category: c,
    href: studioHref(name, "list", concept?.id, c),
  }));

  // 移動先から戻ったときに同じ文書を開けるよう、表示中の文書を渡す
  const from = concept && view !== "list" ? `?doc=${encodeURIComponent(concept.id)}` : "";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">{bundle.title}</h1>
        <nav aria-label="規程集のメニュー" className="flex flex-wrap gap-2">
          <Link
            className="chip inline-flex items-center gap-1.5"
            href={`${reviewHref(name)}${from}`}
          >
            <Icon name="calendar" />
            見直し期限の一覧
            {overdue > 0 && (
              <span className="text-attention">⚠ 期限切れ {overdue}件</span>
            )}
          </Link>
          <Link
            className="chip inline-flex items-center gap-1.5"
            href={`${issuesHref(name)}${from}`}
          >
            <Icon name="issues" />
            決めることの一覧
            {toDecide > 0 && <span className="text-muted">{toDecide}件</span>}
          </Link>
          <Link
            className="chip inline-flex items-center gap-1.5"
            href={`${impactHref(name)}${from}`}
          >
            <Icon name="impact" />
            変更の影響範囲
          </Link>
          <Link
            className="chip inline-flex items-center gap-1.5"
            href={`${historyHref(name)}${from}`}
          >
            <Icon name="history" />
            更新履歴
          </Link>
        </nav>
      </div>
      {bundle.description && (
        <p className="mt-2 text-muted">{bundle.description}</p>
      )}
      {bundle.license && (
        <p className="mt-2 text-sm text-muted">ライセンス {bundle.license}</p>
      )}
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
        category={category}
        categoryLinks={categoryLinks}
        groupPositions={groupPositions}
        docPositions={docPositions}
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
            <EditPane name={name} bundle={bundle} id={concept.id} screen="studio" />
          </>
        ) : view === "doc" ? (
          <ConceptDetail
            name={name}
            bundle={bundle}
            concept={concept}
            now={now}
            screen="studio"
            hrefFor={(id) => studioHref(name, "doc", id)}
            heading="h2"
            action={
              <div className="flex shrink-0 gap-2">
                <IconLink
                  icon="expand"
                  label="全画面で開く"
                  href={conceptHref(name, concept.id)}
                />
                {EDITABLE && (
                  <IconLink
                    icon="edit"
                    label="編集する"
                    href={studioHref(name, "edit", concept.id)}
                    scroll={false}
                  />
                )}
              </div>
            }
          />
        ) : null}
      </Explorer>
    </>
  );
}
