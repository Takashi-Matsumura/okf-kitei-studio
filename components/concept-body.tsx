import Link from "next/link";
import Markdown, { type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { articleId, type Target } from "@/lib/okf";

type HastNode = NonNullable<ExtraProps["node"]>;
const nodeText = (n: HastNode | HastNode["children"][number]): string =>
  n.type === "text" ? n.value : "children" in n ? n.children.map(nodeText).join("") : "";
/** 「第3条」の見出しに #article-3 で移動できるようにする */
const headingId = (n?: HastNode) => (n ? articleId(nodeText(n)) : undefined);

export function TargetLink({
  target,
  hrefFor,
  children,
}: {
  target: Target;
  hrefFor: (id: string) => string;
  children: React.ReactNode;
}) {
  if (target.kind === "concept") {
    return (
      <Link className="link" href={
          hrefFor(target.id) +
          (target.fragment ? `#${encodeURIComponent(target.fragment)}` : "")
        }
      >
        {children}
      </Link>
    );
  }
  // バンドルの中身は信頼しない。http(s) 以外の URL はリンクにしない
  if (target.kind === "external" && /^https?:\/\//i.test(target.url)) {
    return (
      <a className="link" href={target.url} rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (target.kind === "file") {
    return <span title={`バンドル内のファイル: ${target.path}`}>{children}</span>;
  }
  return (
    <span>
      {children}
      <span className="text-sm text-muted">（リンク先なし）</span>
    </span>
  );
}

export function ConceptBody({
  body,
  resolve,
  hrefFor,
}: {
  body: string;
  resolve: (value: string) => Target;
  hrefFor: (id: string) => string;
}) {
  return (
    <div className="prose-okf">
      <Markdown
        remarkPlugins={[remarkGfm]}
        remarkRehypeOptions={{ footnoteLabel: "出典の注記", footnoteBackLabel: "本文に戻る" }}
        components={{
          // ページの h1 は概念名なので、本文の見出しを 1 段下げる
          h1: ({ children, node }) => <h2 id={headingId(node)}>{children}</h2>,
          h2: ({ children, id, className, node }) => (
            <h3 id={id ?? headingId(node)} className={className}>
              {children}
            </h3>
          ),
          h3: ({ children, node }) => <h4 id={headingId(node)}>{children}</h4>,
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
          // 外部画像を読み込むと閲覧が第三者に伝わるため、代替テキストだけ出す
          img: ({ alt }) => <span className="text-muted">［画像: {alt || "説明なし"}］</span>,
          a: ({ href = "", children, id, "aria-label": label }) =>
            href.startsWith("#") ? (
              <a className="link" href={href} id={id} aria-label={label}>
                {children}
              </a>
            ) : (
              <TargetLink target={resolve(href)} hrefFor={hrefFor}>
                {children}
              </TargetLink>
            ),
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}
