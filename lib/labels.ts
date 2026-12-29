import type { Freshness, Trust } from "./okf";

export const TRUST_LABEL: Record<Trust, string> = {
  human: "人が確認済み",
  machine: "機械のみ確認",
  unverified: "未確認",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  stable: "現行",
  deprecated: "廃止",
};
/** §5.4: 未知の値は現行とみなさず、そのまま見せる */
export const statusLabel = (status: string) =>
  Object.hasOwn(STATUS_LABEL, status)
    ? STATUS_LABEL[status]
    : `不明な状態: ${status}`;

export const FRESHNESS_LABEL: Record<Freshness, string> = {
  none: "期限の指定なし",
  fresh: "期限内",
  stale: "要再確認",
  malformed: "期限の書式が不正",
};

/** 利用前に人が見るべき理由。空なら問題なし */
export function attentionReasons(
  status: string,
  trust: Trust,
  fresh: Freshness,
): string[] {
  return [
    ...(status === "stable" ? [] : [statusLabel(status)]),
    ...(trust === "unverified" ? [TRUST_LABEL.unverified] : []),
    ...(fresh === "stale" || fresh === "malformed"
      ? [FRESHNESS_LABEL[fresh]]
      : []),
  ];
}
