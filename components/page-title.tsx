import { IconLink } from "@/components/icon";
import { studioHref } from "@/lib/bundles";
import type { Bundle } from "@/lib/okf";

/** 規程集のメニューから開く画面の題名。左の矢印で二分割の画面に戻る */
export function PageTitle({
  name,
  bundle,
  doc,
  children,
}: {
  name: string;
  bundle: Bundle;
  /** 戻ったときに開く文書。なければ一覧に戻る */
  doc?: string | string[];
  children: React.ReactNode;
}) {
  const concept = bundle.concepts.find((c) => c.id === doc);
  return (
    <div className="mt-3 flex items-start gap-3">
      <IconLink
        icon="back"
        label="二分割の画面に戻る"
        href={studioHref(name, concept ? "doc" : "list", concept?.id)}
      />
      <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">{children}</h1>
    </div>
  );
}
