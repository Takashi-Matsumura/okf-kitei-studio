"use client";

import Link from "next/link";
import { useState } from "react";
import { statusLabel, TRUST_LABEL } from "@/lib/labels";
import type { ReviewGroup, ReviewItem } from "@/lib/review";

type Item = ReviewItem & { href: string };

const groups = (soonDays: number): { key: ReviewGroup; title: string }[] => [
  { key: "overdue", title: "期限切れ" },
  { key: "soon", title: `${soonDays}日以内` },
  { key: "later", title: `${soonDays + 1}日以上先` },
  { key: "unset", title: "期限の指定なし" },
];
const NO_OWNER = "主管部署の記載なし";

const day = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeZone: "Asia/Tokyo",
});

function remaining(i: Item): string {
  if (i.malformed) return "期限の書式が不正";
  if (i.daysLeft === undefined) return "";
  if (i.daysLeft === 0) return "本日";
  return i.daysLeft < 0 ? `${-i.daysLeft}日超過` : `あと${i.daysLeft}日`;
}

export function ReviewList({ items, soonDays }: { items: Item[]; soonDays: number }) {
  const [owner, setOwner] = useState("");
  const owners = [...new Set(items.map((i) => i.owner ?? NO_OWNER))].sort((a, b) =>
    a.localeCompare(b, "ja"),
  );
  const visible = items.filter((i) => !owner || (i.owner ?? NO_OWNER) === owner);

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <select
          aria-label="主管部署で絞り込む"
          className="control"
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="">すべての部署</option>
          {owners.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <p className="text-sm text-muted" role="status">
          {items.length}件中 {visible.length}件
        </p>
      </div>

      {groups(soonDays).map(({ key, title }) => {
        const rows = visible.filter((i) => i.group === key);
        const urgent = key === "overdue" && rows.length > 0;
        return (
          <section key={key} className="mt-8">
            <h2
              className={`border-b border-rule pb-2 font-semibold ${urgent ? "text-attention" : ""}`}
            >
              {urgent && "⚠ "}
              {title}（{rows.length}件）
            </h2>
            {rows.length === 0 ? (
              <p className="py-3 text-sm text-muted">該当なし</p>
            ) : (
              <ul>
                {rows.map((i) => (
                  <li
                    key={i.id}
                    className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,4fr)]"
                  >
                    <div className="min-w-0">
                      <Link href={i.href} className="link font-medium wrap-anywhere">
                        {i.title}
                      </Link>
                      <p className="text-sm text-muted">
                        {i.type}・{i.owner ?? NO_OWNER}
                      </p>
                    </div>
                    <div>
                      <p className={urgent ? "text-attention" : ""}>
                        {remaining(i) || "期限なし"}
                      </p>
                      <p className="text-sm text-muted">
                        {i.malformed ?? (i.due !== undefined && `期限 ${day.format(i.due)}`)}
                      </p>
                    </div>
                    <div className="text-sm">
                      <p className={i.trust === "unverified" ? "text-attention" : ""}>
                        {i.trust === "unverified" && "⚠ "}
                        {i.status !== "stable" && `${statusLabel(i.status)}・`}
                        {TRUST_LABEL[i.trust]}
                      </p>
                      <p className="text-muted wrap-anywhere">
                        {i.lastVerified
                          ? `最終確認 ${day.format(i.lastVerified.at)} ${i.lastVerified.by}`
                          : "確認の記録なし"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
