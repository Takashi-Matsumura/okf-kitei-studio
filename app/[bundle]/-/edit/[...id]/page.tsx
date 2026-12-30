import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Editor } from "@/components/editor";
import {
  bundleHref,
  conceptHref,
  conceptSource,
  EDITABLE,
  listBundles,
  loadBundle,
} from "@/lib/bundles";
import { draftOf, fingerprint } from "@/lib/edit";
import { submitEdit } from "./actions";

type Props = PageProps<"/[bundle]/-/edit/[...id]">;

export const metadata: Metadata = { title: "文書の編集" };

export function generateStaticParams() {
  const all = listBundles().flatMap((bundle) =>
    loadBundle(bundle)!.concepts.map((c) => ({ bundle, id: c.id.split("/") })),
  );
  return all.length ? all : [{ bundle: "__placeholder__", id: ["_"] }];
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">文書を読み込んでいます…</p>}>
      <EditView params={params} />
    </Suspense>
  );
}

async function EditView({ params }: Pick<Props, "params">) {
  const { bundle: rawName, id: segments } = await params;
  if (!EDITABLE) notFound();
  const name = decodeURIComponent(rawName);
  const id = segments.map(decodeURIComponent).join("/");
  const bundle = loadBundle(name);
  const source = conceptSource(name, id);
  if (!bundle || !source) notFound();
  const { concept, raw } = source;
  const opened = fingerprint(raw);

  return (
    <>
      <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
        <span aria-hidden>/</span>
        <Link className="link" href={conceptHref(name, id)}>
          {concept.title}
        </Link>
      </nav>
      <h1 className="mt-3 text-2xl font-semibold wrap-anywhere">「{concept.title}」を編集</h1>
      <p className="mt-1 text-sm text-muted">
        <code>{concept.file}</code>
      </p>
      {/* ファイルが変わったら、前の入力を残さず作り直す */}
      <Editor
        key={opened}
        draft={draftOf(concept)}
        types={[...new Set(bundle.concepts.map((c) => c.type))].sort()}
        cancelHref={conceptHref(name, id)}
        action={submitEdit.bind(null, name, id, opened)}
      />
    </>
  );
}
