import { type Concept, freshness, ownerOf, parseTimestamp } from "./okf.ts";

export type ReviewGroup = "overdue" | "soon" | "later" | "unset";

export type ReviewItem = {
  id: string;
  title: string;
  type: string;
  status: string;
  trust: Concept["trust"];
  owner?: string;
  group: ReviewGroup;
  /** 期限（ミリ秒）。指定なし、または書式不正なら undefined */
  due?: number;
  malformed?: string;
  /** 日本時間の暦日で数えた残り日数。負なら超過 */
  daysLeft?: number;
  lastVerified?: { by: string; at: number };
};

export const SOON_DAYS = 90;
const DAY = 86_400_000;
const jstDay = (t: number) => Math.floor((t + 9 * 3_600_000) / DAY);

/** 廃止済みを除き、期限の早い順に並べる */
export function reviewItems(concepts: Concept[], now: number): ReviewItem[] {
  return concepts
    .filter((c) => c.status !== "deprecated")
    .map((c): ReviewItem => {
      const fresh = freshness(c.staleAfter, now);
      const due = parseTimestamp(c.staleAfter);
      const daysLeft = due === undefined ? undefined : jstDay(due) - jstDay(now);
      const last = c.verified
        .map((v) => ({ by: v.by, at: parseTimestamp(v.at)! }))
        .sort((a, b) => b.at - a.at)[0];
      return {
        id: c.id,
        title: c.title,
        type: c.type,
        status: c.status,
        trust: c.trust,
        owner: ownerOf(c),
        group:
          fresh === "stale" || fresh === "malformed"
            ? "overdue"
            : daysLeft === undefined
              ? "unset"
              : daysLeft <= SOON_DAYS
                ? "soon"
                : "later",
        due,
        malformed: fresh === "malformed" ? c.staleAfter : undefined,
        daysLeft,
        lastVerified: last,
      };
    })
    .sort(
      (a, b) =>
        // 期限のないもの同士は差が NaN になり、題名順に進む
        (a.due ?? Infinity) - (b.due ?? Infinity) ||
        a.title.localeCompare(b.title, "ja"),
    );
}
