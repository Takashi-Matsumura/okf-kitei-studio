import { submitEdit } from "@/app/[bundle]/-/edit/[...id]/actions";
import { Editor } from "@/components/editor";
import { conceptHref, conceptSource, studioHref } from "@/lib/bundles";
import { draftOf, fingerprint } from "@/lib/edit";
import type { Bundle } from "@/lib/okf";

/** 文書の編集欄。単独のページと、スタジオの左側で共用する */
export function EditPane({
  name,
  bundle,
  id,
  from,
}: {
  name: string;
  bundle: Bundle;
  id: string;
  /** 保存や取り消しのあとに戻る先 */
  from: "page" | "studio";
}) {
  const source = conceptSource(name, id);
  if (!source) return null;
  const opened = fingerprint(source.raw);
  return (
    // ファイルが変わったら、前の入力を残さず作り直す
    <Editor
      key={`${id} ${opened}`}
      draft={draftOf(source.concept)}
      types={[...new Set(bundle.concepts.map((c) => c.type))].sort()}
      cancelHref={from === "studio" ? studioHref(name, "doc", id) : conceptHref(name, id)}
      action={submitEdit.bind(null, name, id, opened, from)}
    />
  );
}
