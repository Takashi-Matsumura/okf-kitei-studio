/** 種類を表すアイコン。24×24 の線画 */
const ICONS: Record<string, string> = {
  // 疑問符
  よくある質問:
    "M7.5 8.5a4.5 4.5 0 1 1 6.6 4c-1.4.8-2.1 1.6-2.1 3.2M12 20v.01",
  // 柱のある建物（いくつもの決まりを支える仕組み）
  制度: "M3 20.5h18M5.5 17v-6M12 17v-6M18.5 17v-6M3 8l9-5 9 5z",
  // 上から分かれる図（仕事の割り当て）
  分掌: "M8.5 3h7v5h-7zM2.5 16h7v5h-7zM14.5 16h7v5h-7zM12 8v4M6 16v-4h12v4",
  // チェックリスト
  手順: "M3 7l2 2 4-4.5M13 7h8M3 17l2 2 4-4.5M13 17h8",
  // 開いた本（用語集）
  用語: "M12 6.5C10 5 7 4.5 3 4.5v13c4 0 7 .5 9 2 2-1.5 5-2 9-2v-13c-4 0-7 .5-9 2zM12 6.5v13",
  // フォルダ（用語をまとめた点）
  カテゴリ: "M3 6h6.5l2 3H21v10.5H3z",
  // 条文の書かれた文書
  規程: "M5 2.5h9l5 5v14H5zM14 2.5v5h5M9 12.5h6M9 17h6",
};

/** アイコンのない種類に使う形。足りなければ、残りの種類は最後の形を共用する */
const SHAPES = [
  "M5 12a7 7 0 1 1 14 0a7 7 0 1 1 -14 0z", // 丸
  "M5.5 5.5h13v13h-13z", // 四角
  "M12 4l8 14H4z", // 三角
  "M12 3l9 9l-9 9l-9 -9z", // ひし形
  "M12 20l-8 -14h16z", // 逆三角
  "M4 12l4 -7h8l4 7l-4 7h-8z", // 六角
  "M9 4h6v5h5v6h-5v5h-6v-5h-5v-6h5z", // 十字
];

/** 24×24 の座標で描く。allTypes はバンドル内の全種類（形の割り当てに使う） */
export function TypeIcon({ type, allTypes }: { type: string; allTypes: string[] }) {
  if (Object.hasOwn(ICONS, type)) {
    return (
      <path
        d={ICONS[type]}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  const index = allTypes.filter((t) => !Object.hasOwn(ICONS, t)).indexOf(type);
  return <path d={SHAPES[Math.min(index, SHAPES.length - 1)]} fill="currentColor" />;
}
