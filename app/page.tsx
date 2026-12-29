import Link from "next/link";
import { bundleHref, listBundles, loadBundle } from "@/lib/bundles";

export default function Home() {
  return (
    <>
      <h1 className="text-2xl font-semibold">バンドル</h1>
      <ul className="mt-6 border-t border-rule">
        {listBundles().map((name) => {
          const bundle = loadBundle(name)!;
          return (
            <li key={name} className="border-b border-rule py-5">
              <Link href={bundleHref(name)} className="link text-lg font-medium">
                {bundle.title}
              </Link>
              {bundle.description && (
                <p className="mt-1 max-w-3xl text-muted">{bundle.description}</p>
              )}
              <p className="mt-2 text-sm text-muted">
                概念 {bundle.concepts.length}件・リンク {bundle.edges.length}本
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
