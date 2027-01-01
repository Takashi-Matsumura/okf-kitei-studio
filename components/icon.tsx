import Link from "next/link";

/** 操作を表すアイコン。24×24 の線画 */
const PATHS = {
  // 箇条書き
  list: "M8 6h13M8 12h13M8 18h13M3.5 6v.01M3.5 12v.01M3.5 18v.01",
  // 目
  view: "M2 12c2.5-4.5 6-7 10-7s7.5 2.5 10 7c-2.5 4.5-6 7-10 7s-7.5-2.5-10-7zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  // 四隅へ広がる枠
  expand: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  // カレンダー
  calendar: "M4 5.5h16V21H4zM4 10.5h16M8 3v4M16 3v4M9 15.5l2 2 4-4",
  // 丸の中の疑問符
  issues: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9.5 9.7a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8M12 16.6v.01",
  // 1つの点から広がる枝
  impact: "M3 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M16 5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M16 19a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M7.8 10.7L16.2 6.3M7.8 13.3l8.4 4.4",
  // 時計と、左回りの矢印
  history: "M3.5 13a8.5 8.5 0 1 0 2.2-6.7L3 9M3 4v5h5M12 8v4.5l3 2",
  // 丸の中のチェック
  verify: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12.5l2.8 2.8L16 9.5",
  // 折り返して戻る矢印
  restore: "M8.5 4.5L4 9l4.5 4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H8",
  // 左向きの矢印
  back: "M20 12H4M10.5 5.5L4 12l6.5 6.5",
  // 鉛筆
  edit: "M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14 6.5l3.5 3.5",
  // 紙と虫眼鏡（保存前の仕上がりを確かめる）
  preview: "M19 8.5V3H4v18h6M8 7.5h7M8 11.5h3M12.5 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M18.5 17.5L22 21",
  // フロッピーディスク
  save: "M4 4h12l4 4v12H4zM8 4v5h7V4M7.5 20v-6.5h9V20",
  // バツ印
  close: "M6 6l12 12M18 6L6 18",
};
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** アイコンだけのリンク。label は読み上げと、マウスを重ねたときの説明に使う */
export function IconLink({
  icon,
  label,
  href,
  scroll,
}: {
  icon: IconName;
  label: string;
  href: string;
  scroll?: boolean;
}) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-label={label}
      title={label}
      className="grid size-9 shrink-0 place-items-center rounded-[var(--radius)] border border-control bg-paper hover:bg-surface"
    >
      <Icon name={icon} />
    </Link>
  );
}
