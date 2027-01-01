import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { createImpact } from "./impact.ts";
import { loadBundleFrom } from "./okf.ts";

const bundle = loadBundleFrom(path.join(import.meta.dirname, "../bundles/kitei_sample"));
const impact = createImpact(bundle);
const ids = (xs: { concept: { id: string } }[]) => xs.map((x) => x.concept.id).sort();

test("「所属長」を直接参照する概念を、条文とともに挙げる", () => {
  const r = impact.of("terms/department-head");
  assert.deepEqual(ids(r.direct), [
    "duties/organization-list",
    "faq/hotel-limit",
    "procedures/approval-request",
    "procedures/business-trip",
    "rules/information-security",
    "rules/leave-of-absence",
    "rules/remote-work",
    "rules/rule-management",
    "rules/travel-expenses",
    "rules/work-rules",
    "systems/compliance",
    "terms/affiliation",
    "terms/manager",
    "terms/organization",
    "terms/positions",
    "terms/senior",
    "terms/superior",
  ]);
  const travel = r.direct.find((a) => a.concept.id === "rules/travel-expenses")!;
  assert.deepEqual(travel.passages, [
    {
      heading: "第3条（宿泊費）",
      text: "やむを得ず上限を超える場合は、事前に所属長の承認を受ける。",
      article: "lodging",
      targets: [undefined],
    },
  ]);
});

test("リンクのない言及を拾う", () => {
  const r = impact.of("terms/department-head");
  assert.deepEqual(ids(r.unlinked), ["rules/condolence"]);
  assert.equal(r.unlinked[0].passages[0].heading, "第3条（届出）");
  // 題名の「（抜粋）」を除いて照合する
  assert.deepEqual(ids(impact.of("rules/work-rules").unlinked), ["rules/condolence"]);
});

test("リンクのある文書の中でも、リンクのない条文を拾う", () => {
  const r = impact.of("terms/department-head");
  const security = r.direct.find((a) => a.concept.id === "rules/information-security")!;
  assert.deepEqual(
    security.passages.map((p) => [p.heading, p.unlinked ?? false]),
    [
      ["第2条（情報の区分）", false],
      ["第4条（事故の報告）", true],
    ],
  );
});

test("「部長」を調べるとき、「本部長」「副本部長」だけの箇所は拾わない", () => {
  const r = impact.of("terms/director");
  assert.deepEqual(ids(r.unlinked), ["duties/departments", "rules/authority", "terms/department-head"]);
  const found = [...r.direct, ...r.unlinked].flatMap((a) => a.passages).filter((p) => p.unlinked);
  assert.ok(found.length > 0);
  for (const p of found) assert.match(p.text, /(?<!本)部長/);
  // 「副本部長」だけが出てくる箇所も、「本部長」には含めない
  for (const a of impact.of("terms/general-manager").direct) {
    for (const p of a.passages) if (p.unlinked) assert.match(p.text, /(?<!副)本部長/);
  }
});

test("「社員」を調べると、定義にリンクしていない規程を拾い、「契約社員」などだけの箇所は拾わない", () => {
  const r = impact.of("terms/employee");
  assert.deepEqual(ids(r.unlinked).filter((id) => id.startsWith("rules/")), [
    "rules/condolence",
    "rules/expense-claims",
    "rules/information-security",
    "rules/remote-work",
    "rules/travel-expenses",
    "rules/work-rules",
  ]);
  const found = [...r.direct, ...r.unlinked].flatMap((a) => a.passages).filter((p) => p.unlinked);
  for (const p of found) assert.match(p.text, /(?<!契約|一般)社員/);
});

test("廃止済みの規程は対象にしない", () => {
  const r = impact.of("rules/travel-expenses");
  assert.ok(![...ids(r.direct), ...ids(r.indirect)].includes("rules/travel-expenses-2023"));
});

test("参照の種類で間接参照を絞り込む", () => {
  // 職務権限規程からの参照は「手続き」なので、その先には伝わらない
  assert.deepEqual(impact.count("procedures/approval-request"), {
    direct: 1,
    indirect: 0,
    before: 66,
  });
  assert.deepEqual(ids(createImpact(bundle, { articles: false }).of("rules/authority").indirect), [
    "faq/evaluation-and-pay",
    "faq/hotel-limit",
    "procedures/business-trip",
    "procedures/evaluation",
    "procedures/evaluation-example",
    "rules/bonus",
    "rules/pay",
    "rules/travel-expenses",
  ]);
});

test("種類で絞り込んでも、直接の参照は減らさない", () => {
  const plain = createImpact(
    { ...bundle, concepts: bundle.concepts.map((c) => ({ ...c, frontmatter: {} })) },
    { articles: false },
  );
  for (const c of bundle.concepts) {
    assert.equal(impact.count(c.id).direct, plain.count(c.id).direct);
    // 種類がなければ、絞り込みは起こらない
    assert.equal(plain.count(c.id).indirect, plain.count(c.id).before);
  }
});

test("frontmatter だけの参照も挙げ、循環しても終わる", () => {
  const r = impact.of("rules/information-security");
  const draft = r.direct.find((a) => a.concept.id === "rules/generative-ai-draft")!;
  assert.ok(draft.passages.some((p) => p.text === "出典として記載"));
  for (const c of bundle.concepts) impact.of(c.id);
});

test("条を選ぶと、その条か文書全体への参照だけを挙げる", () => {
  const at = (article: string) => impact.of("rules/travel-expenses", article);
  assert.deepEqual(ids(at("lodging").direct), ["duties/departments", "faq/hotel-limit", "procedures/business-trip", "systems/expenses", "terms/employment-types", "terms/general-employee", "terms/grades", "terms/positions"]);
  assert.deepEqual(ids(at("allowance").direct), ["duties/departments", "systems/expenses"]);
  assert.deepEqual(ids(at("allowance").otherArticles), ["faq/hotel-limit", "procedures/business-trip", "terms/employment-types", "terms/general-employee", "terms/grades", "terms/positions"]);
});

test("使っている用語を、文書全体か条ごとに挙げる", () => {
  const used = (article?: string) => ids(impact.termsUsedBy("rules/information-security", article));
  assert.deepEqual(used(), ["terms/department-head"]);
  assert.deepEqual(used("classification"), ["terms/department-head"]);
  assert.deepEqual(used("removal"), []);
});

test("制度を変えると、その制度に属する規程が候補になる", () => {
  const direct = ids(impact.of("systems/personnel").direct);
  for (const id of ["bonus", "evaluation", "grade-system", "managers", "pay"]) {
    assert.ok(direct.includes(`rules/${id}`), id);
  }
});

test("間接参照は、条のつながりだけをたどる", () => {
  // 経費精算規程の第4条が根拠。出張手順が参照するのは第2条なので、伝わらない
  assert.deepEqual(ids(impact.of("rules/authority", "approvers").indirect), [
    "rules/travel-expenses",
  ]);
});
