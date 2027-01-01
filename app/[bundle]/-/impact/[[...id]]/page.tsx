import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/components/page-title";
import {
  bundleHref,
  conceptHref,
  impactHref,
  listBundles,
  loadBundle,
} from "@/lib/bundles";
import { createImpact, type Passage } from "@/lib/impact";
import { type Article, type Bundle, type Concept, ownerOf } from "@/lib/okf";
import { decodeParam } from "@/lib/request";
import { TERM } from "@/lib/structure";

type Props = PageProps<"/[bundle]/-/impact/[[...id]]">;

export const metadata: Metadata = { title: "変更の影響範囲" };

export function generateStaticParams() {
  const all = listBundles().flatMap((bundle) => [
    { bundle, id: [] as string[] },
    ...loadBundle(bundle)!.concepts.map((c) => ({ bundle, id: c.id.split("/") })),
  ]);
  return all.length ? all : [{ bundle: "__placeholder__", id: [] }];
}

export default function Page({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">参照関係を調べています…</p>}>
      <ImpactView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ImpactView({ params, searchParams }: Props) {
  const { bundle: rawName, id: segments = [] } = await params;
  const name = decodeParam(rawName);
  const bundle = loadBundle(name);
  if (!bundle) notFound();
  if (segments.length === 0) {
    return <Ranking name={name} bundle={bundle} doc={(await searchParams).doc} />;
  }

  const id = segments.map(decodeParam).join("/");
  const target = bundle.concepts.find((c) => c.id === id);
  if (!target) notFound();
  const impact = createImpact(bundle);
  const articles = bundle.articles[id];
  const { article: wanted } = await searchParams;
  const article = articles.find((a) => a.id === wanted);
  const { direct, otherArticles, indirect, excluded, unlinked } = impact.of(
    id,
    article?.id,
  );

  const terms = impact.termsUsedBy(id, article?.id);

  return (
    <>
      <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
        <span aria-hidden>/</span>
        <Link className="link" href={impactHref(name)}>
          変更の影響範囲
        </Link>
      </nav>
      <PageTitle name={name} bundle={bundle} doc={id}>
        「{target.title}」{article && `の${article.heading}`}を変更すると
      </PageTitle>
      <p className="mt-2 text-muted">
        <Link className="link" href={conceptHref(name, id)}>
          {target.title}
        </Link>
        を参照している箇所です。直す必要があるかは、条文を読んで判断してください。
      </p>

      {articles.length > 0 && (
        <nav aria-label="変更する条" className="mt-5 flex flex-wrap gap-2">
          {[undefined, ...articles].map((a) => {
            const current = a?.id === article?.id;
            return (
              <Link
                key={a?.id ?? "all"}
                href={`${impactHref(name, id)}${a ? `?article=${a.id}` : ""}`}
                aria-current={current ? "page" : undefined}
                className={`rounded-[var(--radius)] border px-3 py-1.5 text-sm ${
                  current ? "border-accent bg-surface font-medium" : "border-control"
                }`}
              >
                {a?.heading ?? "全体"} {impact.count(id, a?.id).direct}件
              </Link>
            );
          })}
        </nav>
      )}

      <Section title="直接参照している" count={direct.length}>
        {direct.map((a) => (
          <Row key={a.concept.id} name={name} concept={a.concept} passages={a.passages} types={a.types} articles={articles} />
        ))}
      </Section>
      <Section
        title="名前は出てくるが、リンクがない"
        count={unlinked.length}
        note="題名と同じ文字列を探した結果です。リンクの張り忘れかもしれません。"
        attention
      >
        {unlinked.map((u) => (
          <Row key={u.concept.id} name={name} concept={u.concept} passages={u.passages} />
        ))}
      </Section>
      <Section
        title="間接的につながっている"
        count={indirect.length}
        note="ほかの文書を経由した参照のうち、影響が伝わりうるものです。種類や条の指定がない参照も含みます。"
      >
        {indirect.map((a) => (
          <Row
            key={a.concept.id}
            name={name}
            concept={a.concept}
            types={a.types}
            via={`${a.via.title}を経由（${a.distance}段階）`}
          />
        ))}
      </Section>
      {target.type !== TERM && (
        <Section
          title={article ? "この条で使っている用語" : "この文書で使っている用語"}
          count={terms.length}
          note="言葉の意味や範囲を変えるときは、用語の説明も直す必要がないか確かめてください。"
        >
          {terms.map((t) => (
            <Row
              key={t.concept.id}
              name={name}
              concept={t.concept}
              passages={t.passages}
              articles={bundle.articles[t.concept.id]}
            />
          ))}
        </Section>
      )}
      {otherArticles.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-semibold">
            別の条だけを参照しているもの（{otherArticles.length}件）
          </summary>
          <ul>
            {otherArticles.map((a) => (
              <Row
                key={a.concept.id}
                name={name}
                concept={a.concept}
                passages={a.passages}
                types={a.types}
                articles={articles}
              />
            ))}
          </ul>
        </details>
      )}
      {excluded.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-semibold">
            影響しないとみなしたもの（{excluded.length}件）
          </summary>
          <p className="pt-3 text-sm text-muted">
            つながってはいますが、途中の参照が別の条を指しているか、種類が「手続き」「参考」「下位」のいずれかです。
          </p>
          <ul>
            {excluded.map((a) => (
              <Row
                key={a.concept.id}
                name={name}
                concept={a.concept}
                types={a.types}
                via={`${a.via.title}を経由（${a.distance}段階）`}
              />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Section({
  title,
  count,
  note,
  attention,
  children,
}: {
  title: string;
  count: number;
  note?: string;
  attention?: boolean;
  children: React.ReactNode;
}) {
  const alert = attention && count > 0;
  return (
    <section className="mt-8">
      <h2
        className={`border-b border-rule pb-2 font-semibold ${alert ? "text-attention" : ""}`}
      >
        {alert && "⚠ "}
        {title}（{count}件）
      </h2>
      {count === 0 ? (
        <p className="py-3 text-sm text-muted">該当なし</p>
      ) : (
        <>
          {note && <p className="pt-3 text-sm text-muted">{note}</p>}
          <ul>{children}</ul>
        </>
      )}
    </section>
  );
}

function Row({
  name,
  concept,
  passages = [],
  types = [],
  articles = [],
  via,
}: {
  name: string;
  concept: Concept;
  passages?: Passage[];
  types?: string[];
  /** 参照先の文書にある条。いまの条番号で表示するために使う */
  articles?: Article[];
  via?: string;
}) {
  return (
    <li className="grid gap-x-6 gap-y-2 border-b border-rule py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <Link
          href={conceptHref(name, concept.id)}
          className="link font-medium wrap-anywhere"
        >
          {concept.title}
        </Link>
        <p className="text-sm text-muted">
          {[concept.type, ownerOf(concept)].filter(Boolean).join("・")}
        </p>
      </div>
      <div className="min-w-0 space-y-2 wrap-anywhere">
        {types.length > 0 && <p className="text-sm">参照の種類: {types.join("、")}</p>}
        {via && <p className="text-sm text-muted">{via}</p>}
        {passages.map((p, i) => (
          <div key={i}>
            {(p.heading || p.unlinked) && (
              <p className="text-sm text-muted">
                {p.heading}
                {p.unlinked && <span className="text-attention">（リンクなし）</span>}
              </p>
            )}
            <p>{p.text}</p>
            {!p.unlinked && p.targets.some(Boolean) && (
              <p className="text-sm text-muted">
                参照先: {p.targets
                  .map((t) => articles.find((a) => a.id === t)?.heading ?? "全体")
                  .join("、")}
              </p>
            )}
          </div>
        ))}
      </div>
    </li>
  );
}

function Ranking({
  name,
  bundle,
  doc,
}: {
  name: string;
  bundle: Bundle;
  doc?: string | string[];
}) {
  const impact = createImpact(bundle);
  const rows = bundle.concepts
    .filter((c) => c.status !== "deprecated")
    .map((c) => ({ c, ...impact.count(c.id) }))
    .sort((a, b) => b.direct - a.direct || b.before - a.before);
  return (
    <>
      <nav aria-label="パンくず" className="text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      <PageTitle name={name} bundle={bundle} doc={doc}>
        変更の影響範囲
      </PageTitle>
      <p className="mt-2 text-muted">
        参照の多い順です。選ぶと、変更したときに確認が必要な箇所を表示します。
      </p>
      <p className="mt-1 text-sm text-muted">
        参照{impact.coverage.total}本のうち{impact.coverage.typed}
        本に種類（根拠、用語など）があります。間接の件数は、種類と条で絞り込む前と後です。
      </p>
      <ul className="mt-6 border-t border-rule">
        {rows.map(({ c, direct, indirect, before }) => (
          <li
            key={c.id}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule py-3"
          >
            <div className="min-w-0">
              <Link href={impactHref(name, c.id)} className="link font-medium wrap-anywhere">
                {c.title}
              </Link>
              <p className="text-sm text-muted">{c.type}</p>
            </div>
            <p className="tabular-nums">
              直接 {direct}件
              <span className="ml-3 text-muted">間接 {before === indirect ? `${before}件` : `${before} → ${indirect}件`}</span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
