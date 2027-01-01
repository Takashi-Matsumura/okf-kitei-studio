import { parseTimestamp } from "./okf.ts";

const jst = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

export function formatTime(value: string | undefined) {
  const at = parseTimestamp(value);
  return at === undefined ? (value ?? "日時の記載なし") : `${jst.format(at)} JST`;
}
