import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptDetail } from "@/components/concept-detail";
import { EditPane } from "@/components/edit-pane";
import { IconLink } from "@/components/icon";
import {
  bundleHref,
  conceptHref,
  docHref,
  EDITABLE,
  listBundles,
  loadBundle,
  studioHref,
} from "@/lib/bundles";
import { requestTime } from "@/lib/now";
import { decodeParam } from "@/lib/request";

type Params = PageProps<"/[bundle]/[...id]">["params"];

export function generateStaticParams() {
  const all = listBundles().flatMap((bundle) =>
    loadBundle(bundle)!.concepts.map((c) => ({ bundle, id: c.id.split("/") })),
  );
  return all.length ? all : [{ bundle: "__placeholder__", id: ["_"] }];
}

async function find(params: Params) {
  const { bundle: rawName, id: segments } = await params;
  const name = decodeParam(rawName);
  const id = segments.map(decodeParam).join("/");
  const bundle = loadBundle(name);
  const concept = bundle?.concepts.find((c) => c.id === id);
  return bundle && concept ? { name, bundle, concept } : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[bundle]/[...id]">): Promise<Metadata> {
  return { title: (await find(params))?.concept.title };
}

export default function Page({ params, searchParams }: PageProps<"/[bundle]/[...id]">) {
  return (
    <Suspense fallback={<p className="text-muted">概念を読み込んでいます…</p>}>
      <ConceptView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ConceptView({ params, searchParams }: PageProps<"/[bundle]/[...id]">) {
  const found = await find(params);
  if (!found) notFound();
  const { name, bundle, concept } = found;
  const editing = EDITABLE && (await searchParams).view === "edit";
  const back = (
    <IconLink icon="back" label="二分割の画面に戻る" href={studioHref(name, "doc", concept.id)} />
  );

  return (
    <>
      <nav aria-label="パンくず" className="mb-3 text-sm">
        <Link className="link" href={bundleHref(name)}>
          {bundle.title}
        </Link>
      </nav>
      {editing ? (
        <>
          <div className="flex items-start gap-3">
            {back}
            <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">{concept.title}</h1>
          </div>
          <p className="mt-1 text-sm text-muted">
            <code>{concept.file}</code>
          </p>
          <EditPane name={name} bundle={bundle} id={concept.id} screen="full" />
        </>
      ) : (
        <ConceptDetail
          name={name}
          bundle={bundle}
          concept={concept}
          now={await requestTime()}
          screen="full"
          hrefFor={(id) => conceptHref(name, id)}
          heading="h1"
          back={back}
          action={
            EDITABLE && (
              <IconLink
                icon="edit"
                label="編集する"
                href={docHref("full", name, concept.id, "edit")}
              />
            )
          }
        />
      )}
    </>
  );
}
