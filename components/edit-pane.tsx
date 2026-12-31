import { submitEdit } from "@/app/[bundle]/actions";
import { Editor } from "@/components/editor";
import { conceptSource, docHref, type Screen } from "@/lib/bundles";
import { draftOf, fingerprint } from "@/lib/edit";
import type { Bundle } from "@/lib/okf";

/** 文書の編集欄。スタジオの左側と全画面で共用する */
export function EditPane({
  name,
  bundle,
  id,
  screen,
}: {
  name: string;
  bundle: Bundle;
  id: string;
  /** 編集している画面。保存や取り消しのあとも、同じ画面に戻る */
  screen: Screen;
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
      cancelHref={docHref(screen, name, id)}
      action={submitEdit.bind(null, name, id, opened, screen)}
    />
  );
}
