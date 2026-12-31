import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditPane } from "@/components/edit-pane";
import {
  bundleHref,
  conceptHref,
  EDITABLE,
  listBundles,
  loadBundle,
} from "@/lib/bundles";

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
  const concept = bundle?.concepts.find((c) => c.id === id);
  if (!bundle || !concept) notFound();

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
      <EditPane name={name} bundle={bundle} id={id} from="page" />
    </>
  );
}
