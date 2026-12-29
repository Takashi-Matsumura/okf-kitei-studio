import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { stringify } from "yaml";
import { ConceptBody, TargetLink } from "@/components/concept-body";
import { bundleHref, conceptHref, impactHref, listBundles, loadBundle } from "@/lib/bundles";
import {
  attentionReasons,
  FRESHNESS_LABEL,
  statusLabel,
  TRUST_LABEL,
} from "@/lib/labels";
import { requestTime } from "@/lib/now";
import { type Concept, findArticle, freshness, parseTimestamp, resolveTarget } from "@/lib/okf";

type Params = PageProps<"/[bundle]/[...id]">["params"];

export function generateStaticParams() {
  const all = listBundles().flatMap((bundle) =>
    loadBundle(bundle)!.concepts.map((c) => ({ bundle, id: c.id.split("/") })),
  );
  return all.length ? all : [{ bundle: "__placeholder__", id: ["_"] }];
}

async function find(params: Params) {
  const { bundle: rawName, id: segments } = await params;
  const name = decodeURIComponent(rawName);
  const id = segments.map(decodeURIComponent).join("/");
  const bundle = loadBundle(name);
  const concept = bundle?.concepts.find((c) => c.id === id);
  return bundle && concept ? { name, bundle, concept } : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[bundle]/[...id]">): Promise<Metadata> {
  return { title: (await find(params))?.concept.title };
}

export default function Page({ params }: PageProps<"/[bundle]/[...id]">) {
  return (
    <Suspense fallback={<p className="text-muted">概念を読み込んでいます…</p>}>
      <ConceptView params={params} />
    </Suspense>
  );
}

const jst = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});
function formatTime(value: string | undefined) {
  const at = parseTimestamp(value);
  return at === undefined ? (value ?? "日時の記載なし") : `${jst.format(at)} JST`;
}

async function ConceptView({ params }: { params: Params }) {
  const found = await find(params);
  if (!found) notFound();
  const { name, bundle, concept: c } = found;

  const fresh = freshness(c.staleAfter, await requestTime());
  const attention = attentionReasons(c.status, c.trust, fresh);

  const files = new Set(bundle.files);
  const ids = new Set(bundle.concepts.map((x) => x.id));
  const resolve = (value: string) => {
    const t = resolveTarget(value, c.file, files, ids);
    // 条番号で書かれたリンクも、見出しの id（目印）に合わせる
    const article = t.kind === "concept" && findArticle(bundle.articles[t.id], t.fragment);
    return article ? { ...t, fragment: article.id } : t;
  };
  const hrefFor = (id: string) => conceptHref(name, id);
  const related = (pick: string[]) =>
    bundle.concepts.filter((x) => pick.includes(x.id));
  const outgoing = related(bundle.edges.filter((e) => e.from === c.id).map((e) => e.to));
  const incoming = related(bundle.edges.filter((e) => e.to === c.id).map((e) => e.from));

  return (
    <>
      <nav aria-label="パンくず" className="text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      <h1 className="mt-3 text-2xl font-semibold wrap-anywhere">{c.title}</h1>
      <p className="mt-1 text-sm text-muted">
        {c.type}・<code>{c.file}</code>
      </p>
      {c.description && <p className="mt-3 max-w-3xl">{c.description}</p>}
      {attention.length > 0 && (
        <p className="mt-4 rounded-[var(--radius)] border border-attention px-4 py-3 text-attention">
          ⚠ 利用前に確認してください: {attention.join("・")}
          {c.supersededBy && c.status === "deprecated" && (
            <>
              {" "}
              後継:{" "}
              <TargetLink target={resolve(c.supersededBy)} hrefFor={hrefFor}>
                {c.supersededBy}
              </TargetLink>
            </>
          )}
        </p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="min-w-0">
          <ConceptBody body={c.body} resolve={resolve} hrefFor={hrefFor} />
        </article>
        <aside className="min-w-0 space-y-8 text-sm wrap-anywhere">
          <Section title="信頼と鮮度">
            <dl className="space-y-3">
              <Field label="信頼度">{TRUST_LABEL[c.trust]}</Field>
              <Field label="状態">{statusLabel(c.status)}</Field>
              <Field label="再確認の期限">
                {FRESHNESS_LABEL[fresh]}
                {c.staleAfter && `（${formatTime(c.staleAfter)}）`}
              </Field>
              {c.generated && (
                <Field label="作成">
                  {c.generated.by}（{formatTime(c.generated.at)}）
                </Field>
              )}
              {c.verified.map((v, i) => (
                <Field key={i} label={v.current ? "確認" : "確認（最終更新より前）"}>
                  {v.by}（{formatTime(v.at)}）
                </Field>
              ))}
            </dl>
          </Section>
          {c.sources.length > 0 && (
            <Section title="出典">
              <ul className="space-y-3">
                {c.sources.map((s, i) => {
                  const target = resolve(s.resource);
                  return (
                    <li key={i}>
                      {/* パスではなく範囲の説明文（§5.1）の場合は、そのまま表示する */}
                      {target.kind === "missing" ? (
                        <>
                          {s.title && <>{s.title}: </>}
                          {s.resource}
                        </>
                      ) : (
                        <TargetLink target={target} hrefFor={hrefFor}>
                          {s.title ?? s.resource}
                        </TargetLink>
                      )}
                      <p className="text-muted">
                        {[
                          s.author,
                          s.lastModified && `更新 ${formatTime(s.lastModified)}`,
                          s.usageCount !== undefined && `利用 ${s.usageCount}回`,
                        ]
                          .filter(Boolean)
                          .join("・")}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}
          <Related title="参照先" items={outgoing} hrefFor={hrefFor} />
          <Related title="参照元" items={incoming} hrefFor={hrefFor} />
          <p>
            <Link className="link" href={impactHref(name, c.id)}>
              変更したときの影響範囲を見る
            </Link>
          </p>
          {c.tags.length > 0 && <Section title="タグ">{c.tags.join("、")}</Section>}
          {c.resource && (
            <Section title="対象">
              <TargetLink target={resolve(c.resource)} hrefFor={hrefFor}>
                {c.resource}
              </TargetLink>
            </Section>
          )}
          <details>
            <summary className="cursor-pointer font-semibold">
              frontmatterの全項目
            </summary>
            <pre className="mt-3 overflow-x-auto rounded-[var(--radius)] border border-rule bg-surface p-3 text-xs">
              {stringify(c.frontmatter)}
            </pre>
          </details>
        </aside>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 border-b border-rule pb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Related({
  title,
  items,
  hrefFor,
}: {
  title: string;
  items: Concept[];
  hrefFor: (id: string) => string;
}) {
  if (items.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="space-y-2">
        {items.map((x) => (
          <li key={x.id}>
            <Link className="link" href={hrefFor(x.id)}>
              {x.title}
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
