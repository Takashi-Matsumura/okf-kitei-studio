import Link from "next/link";
import { stringify } from "yaml";
import { submitVerify } from "@/app/[bundle]/actions";
import { ConceptBody, TargetLink } from "@/components/concept-body";
import { ScrollToHash } from "@/components/scroll-to-hash";
import { VerifyForm } from "@/components/verify-form";
import {
  conceptSource,
  EDITABLE,
  historyHref,
  historyOf,
  impactHref,
  type Screen,
  studioHref,
} from "@/lib/bundles";
import { fingerprint } from "@/lib/edit";
import {
  attentionReasons,
  FRESHNESS_LABEL,
  statusLabel,
  TRUST_LABEL,
} from "@/lib/labels";
import { sectionsOf } from "@/lib/category";
import { parentsOf } from "@/lib/parents";
import { TERM } from "@/lib/structure";
import { type Bundle, categoryOf, type Concept, freshness, linkResolver } from "@/lib/okf";
import { formatTime } from "@/lib/time";

/** 文書の内容。単独のページと、スタジオの左側で共用する */
export function ConceptDetail({
  name,
  bundle,
  concept: c,
  now,
  screen,
  hrefFor,
  heading: Title,
  back,
  action,
}: {
  name: string;
  bundle: Bundle;
  concept: Concept;
  now: number;
  /** 表示している画面。確認を記録したあとも、同じ画面に戻る */
  screen: Screen;
  /** ほかの文書へのリンク先 */
  hrefFor: (id: string) => string;
  heading: "h1" | "h2";
  /** 題名の左に置くボタン */
  back?: React.ReactNode;
  /** 題名の右に置くボタン */
  action?: React.ReactNode;
}) {
  const fresh = freshness(c.staleAfter, now);
  const attention = attentionReasons(c.status, c.trust, fresh);
  const source = EDITABLE ? conceptSource(name, c.id) : null;
  const resolve = linkResolver(bundle, c.file);
  const updates = historyOf(name, c.file);
  const related = (pick: string[]) =>
    bundle.concepts.filter((x) => pick.includes(x.id));
  const outgoing = related(bundle.edges.filter((e) => e.from === c.id).map((e) => e.to));
  const incoming = related(bundle.edges.filter((e) => e.to === c.id).map((e) => e.from));
  const parents = parentsOf(bundle);
  const upper = related(parents[c.id]);
  const lower = bundle.concepts.filter((x) => parents[x.id].includes(c.id));
  const category = categoryOf(c);
  const siblings = category
    ? sectionsOf(
        bundle.concepts
          .filter((x) => categoryOf(x) === category)
          .map((concept) => ({ id: concept.id, title: concept.title, type: "", category, concept })),
      ).flatMap((s) => s.items.map((i) => i.concept))
    : [];

  return (
    // 置かれた場所の幅に合わせて、項目を右か下に置く
    <div className="@container">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {back}
          <Title className="min-w-0 text-2xl font-semibold wrap-anywhere">{c.title}</Title>
        </div>
        {action}
      </div>
      <p className="mt-1 text-sm text-muted">
        {c.type}・
        {category && (
          <>
            <Link className="link" href={studioHref(name, "list", c.id, category)}>
              {category}
            </Link>
            ・
          </>
        )}
        <code>{c.file}</code>
      </p>
      {c.description && <p className="mt-3">{c.description}</p>}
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
          {source && c.trust === "unverified" && (
            <>
              {" "}
              <a className="link" href="#verify">
                確認を記録する
              </a>
            </>
          )}
        </p>
      )}

      <div className="mt-8 grid gap-10 @[60rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="min-w-0">
          <ScrollToHash key={c.id} />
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
            {source && (
              // 記録すると文書が変わるので、欄を閉じた状態に作り直される
              <VerifyForm
                key={fingerprint(source.raw)}
                author={c.generated?.by}
                action={submitVerify.bind(null, name, c.id, fingerprint(source.raw), screen)}
              />
            )}
          </Section>
          {updates.length > 0 && (
            <Section title="更新履歴">
              <ol className="space-y-3">
                {updates.slice(0, 3).map((u) => (
                  <li key={u.rev}>
                    <Link className="link" href={`${historyHref(name, c.id)}?rev=${u.rev}`}>
                      {u.message}
                    </Link>
                    <p className="text-muted">
                      {u.author}（{formatTime(u.at)}）
                    </p>
                  </li>
                ))}
              </ol>
              {updates.length > 3 && (
                <p className="mt-3">
                  <Link className="link" href={historyHref(name, c.id)}>
                    すべての更新を見る（{updates.length}件）
                  </Link>
                </p>
              )}
            </Section>
          )}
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
          <Related title="上位の文書" items={upper} hrefFor={hrefFor} />
          <Related title="下位の文書" items={lower} hrefFor={hrefFor} />
          {siblings.length > 1 && (
            <Related
              title={`同じカテゴリ（${category}）`}
              items={siblings}
              current={c.id}
              hrefFor={hrefFor}
            />
          )}
          <Related
            title="参照先の文書"
            items={outgoing.filter((x) => x.type !== TERM)}
            hrefFor={hrefFor}
          />
          <Related
            title="使っている用語"
            items={outgoing.filter((x) => x.type === TERM)}
            hrefFor={hrefFor}
          />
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
    </div>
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
  current,
  hrefFor,
}: {
  title: string;
  items: Concept[];
  /** いま開いている文書。リンクにせず、現在地として示す */
  current?: string;
  hrefFor: (id: string) => string;
}) {
  if (items.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="space-y-2">
        {items.map((x) => (
          <li key={x.id}>
            {x.id === current ? (
              <span className="font-semibold" aria-current="page">
                {x.title}
              </span>
            ) : (
              <Link className="link" href={hrefFor(x.id)}>
                {x.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
