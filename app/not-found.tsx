import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold">ページが見つかりません</h1>
      <p className="mt-2 text-muted">
        概念が移動または削除されたか、URLが間違っている可能性があります。
      </p>
      <Link href="/" className="link mt-4 inline-block">
        バンドル一覧を開く
      </Link>
    </>
  );
}
