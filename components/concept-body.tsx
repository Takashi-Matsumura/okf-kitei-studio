import Link from "next/link";
import type { Root } from "mdast";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { visit } from "unist-util-visit";
import { isAnchorHtml, readArticle, type Target } from "@/lib/okf";

/** 見出しの目印を id に変え、`<a id>` の文字は表示しない */
const articleAnchors = () => (tree: Root) =>
  visit(tree, "heading", (node) => {
    const article = readArticle(node);
    if (!article) return;
    node.data = { ...node.data, hProperties: { id: article.id } };
    node.children = node.children.filter((c) => !isAnchorHtml(c));
  });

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
        remarkPlugins={[remarkGfm, articleAnchors]}
        remarkRehypeOptions={{ footnoteLabel: "出典の注記", footnoteBackLabel: "本文に戻る" }}
        components={{
          // ページの h1 は概念名なので、本文の見出しを 1 段下げる
          h1: ({ children, id }) => <h2 id={id}>{children}</h2>,
          h2: ({ children, id, className }) => (
            <h3 id={id} className={className}>
              {children}
            </h3>
          ),
          h3: ({ children, id }) => <h4 id={id}>{children}</h4>,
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
