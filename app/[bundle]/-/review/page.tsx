import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/components/page-title";
import { ReviewList } from "@/components/review-list";
import { bundleHref, conceptHref, listBundles, loadBundle } from "@/lib/bundles";
import { requestTime } from "@/lib/now";
import { decodeParam } from "@/lib/request";
import { reviewItems, SOON_DAYS } from "@/lib/review";

type Props = PageProps<"/[bundle]/-/review">;

export const metadata: Metadata = { title: "見直し期限の一覧" };

export function generateStaticParams() {
  const names = listBundles();
  return (names.length ? names : ["__placeholder__"]).map((bundle) => ({ bundle }));
}

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">期限を確認しています…</p>}>
      <Review params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Review({ params, searchParams }: Props) {
  const name = decodeParam((await params).bundle);
  const bundle = loadBundle(name);
  if (!bundle) notFound();

  const now = await requestTime();
  const items = reviewItems(bundle.concepts, now).map((i) => ({
    ...i,
    href: conceptHref(name, i.id),
  }));
  const excluded = bundle.concepts.length - items.length;
  const today = new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "long",
    timeZone: "Asia/Tokyo",
  }).format(now);

  return (
    <>
      <nav aria-label="パンくず" className="text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      <PageTitle name={name} bundle={bundle} doc={(await searchParams).doc}>
        見直し期限の一覧
      </PageTitle>
      <p className="mt-2 text-muted">
        {today}時点。
        {excluded > 0 && `廃止済みの${excluded}件は除いています。`}
      </p>
      <ReviewList items={items} soonDays={SOON_DAYS} />
    </>
  );
}
