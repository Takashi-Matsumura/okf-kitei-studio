import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { loadBundleFrom, parseConcept } from "./okf.ts";
import { reviewItems } from "./review.ts";

const now = Date.UTC(2026, 11, 30, 3); // 日本時間 2026-12-30 12:00
const item = (yaml: string, at = now) =>
  reviewItems([parseConcept("a.md", `---\ntype: 規程\n${yaml}\n---\n`).concept!], at)[0];

test("期限までの日数で分類する", () => {
  assert.equal(item('stale_after: "2026-12-29"').group, "overdue");
  assert.equal(item('stale_after: "2026-12-29"').daysLeft, -1);
  assert.equal(item('stale_after: "2027-03-30"').daysLeft, 90);
  assert.equal(item('stale_after: "2027-03-30"').group, "soon");
  assert.equal(item('stale_after: "2027-03-31"').group, "later");
  assert.equal(item("title: x").group, "unset");
});

test("読めない期限は、見落とさないよう期限切れ側に入れる", () => {
  const i = item("stale_after: 来年春");
  assert.equal(i.group, "overdue");
  assert.equal(i.malformed, "来年春");
});

test("残り日数は日本時間の日付で数える", () => {
  // UTC では 12/30、日本時間では 12/31
  assert.equal(item('stale_after: "2027-01-01"', Date.UTC(2026, 11, 30, 16)).daysLeft, 1);
});

test("規程サンプル: 廃止を除き、期限の早い順に並ぶ", () => {
  const b = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
  const items = reviewItems(b.concepts, now);
  assert.equal(items.length, 69);
  assert.ok(!items.some((i) => i.id === "rules/travel-expenses-2023"));
  assert.equal(items[0].id, "rules/information-security");
  assert.equal(items[0].owner, "情報システム部");
  // 期限のない案は、最後にまとまる
  assert.deepEqual(items.slice(-57).map((i) => i.id).sort(), [
    "duties/departments",
    "duties/organization-list",
    "duties/posts",
    "faq/evaluation-and-pay",
    "procedures/evaluation",
    "procedures/evaluation-example",
    "rules/bonus",
    "rules/evaluation",
    "rules/generative-ai-draft",
    "rules/grade-system",
    "rules/harassment",
    "rules/health-and-safety",
    "rules/leave-of-absence",
    "rules/managers",
    "rules/organization",
    "rules/pay",
    "rules/whistleblowing",
    "systems/compliance",
    "systems/expenses",
    "systems/health",
    "systems/information",
    "systems/personnel",
    "systems/roles-and-decisions",
    "terms/affiliation",
    "terms/auditor",
    "terms/board-director",
    "terms/chairperson",
    "terms/concurrent-posts",
    "terms/contract-employee",
    "terms/deputy-general-manager",
    "terms/director",
    "terms/division-of-duties",
    "terms/employee",
    "terms/employment-types",
    "terms/general-employee",
    "terms/general-grade",
    "terms/general-manager",
    "terms/grades",
    "terms/management-grade",
    "terms/manager",
    "terms/managing-director",
    "terms/meeting-body",
    "terms/officer-in-charge",
    "terms/officers",
    "terms/organization",
    "terms/part-timer",
    "terms/pay",
    "terms/positions",
    "terms/president",
    "terms/senior",
    "terms/senior-managing-director",
    "terms/specialist-grade",
    "terms/superior",
    "terms/system",
    "terms/temporary-worker",
    "terms/transfer",
    "terms/worker",
  ]);
});
