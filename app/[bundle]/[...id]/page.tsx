import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptDetail } from "@/components/concept-detail";
import {
  bundleHref,
  conceptHref,
  EDITABLE,
  editHref,
  listBundles,
  loadBundle,
} from "@/lib/bundles";
import { requestTime } from "@/lib/now";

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

async function ConceptView({ params }: { params: Params }) {
  const found = await find(params);
  if (!found) notFound();
  const { name, bundle, concept } = found;

  return (
    <>
      <nav aria-label="パンくず" className="mb-3 text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      <ConceptDetail
        name={name}
        bundle={bundle}
        concept={concept}
        now={await requestTime()}
        hrefFor={(id) => conceptHref(name, id)}
        heading="h1"
        action={
          EDITABLE && (
            <Link className="chip flex shrink-0 items-center" href={editHref(name, concept.id)}>
              編集する
            </Link>
          )
        }
      />
    </>
  );
}
