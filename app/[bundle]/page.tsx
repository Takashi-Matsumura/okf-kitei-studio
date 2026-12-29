import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Explorer } from "@/components/explorer";
import { conceptHref, impactHref, listBundles, loadBundle, reviewHref } from "@/lib/bundles";
import { attentionReasons } from "@/lib/labels";
import { layoutGraph } from "@/lib/layout";
import { requestTime } from "@/lib/now";
import { freshness } from "@/lib/okf";
import { reviewItems } from "@/lib/review";

const WIDTH = 640;
const HEIGHT = 520;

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

export default function Page({ params }: PageProps<"/[bundle]">) {
  return (
    <Suspense fallback={<p className="text-muted">バンドルを読み込んでいます…</p>}>
      <BundleView params={params} />
    </Suspense>
  );
}

async function BundleView({ params }: Pick<PageProps<"/[bundle]">, "params">) {
  const name = decodeURIComponent((await params).bundle);
  const bundle = loadBundle(name);
  if (!bundle) notFound();

  const now = await requestTime();

  const overdue = reviewItems(bundle.concepts, now).filter(
    (i) => i.group === "overdue",
  ).length;
  const positions = layoutGraph(
    bundle.concepts.map((c) => c.id),
    bundle.edges,
    WIDTH,
    HEIGHT,
  );
  const items = bundle.concepts.map((c) => ({
    id: c.id,
    href: conceptHref(name, c.id),
    title: c.title,
    type: c.type,
    description: c.description,
    tags: c.tags,
    trust: c.trust,
    attention: attentionReasons(c.status, c.trust, freshness(c.staleAfter, now)),
    ...positions[c.id],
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
      <Explorer items={items} edges={bundle.edges} width={WIDTH} height={HEIGHT} />
    </>
  );
}
