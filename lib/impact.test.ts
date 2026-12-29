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
    "faq/hotel-limit",
    "procedures/approval-request",
    "procedures/business-trip",
    "rules/information-security",
    "rules/remote-work",
    "rules/rule-management",
    "rules/travel-expenses",
    "rules/work-rules",
  ]);
  const travel = r.direct.find((a) => a.concept.id === "rules/travel-expenses")!;
  assert.deepEqual(travel.passages, [
    {
      heading: "第3条（宿泊費）",
      text: "やむを得ず上限を超える場合は、事前に所属長の承認を受ける。",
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

test("廃止済みの規程は対象にしない", () => {
  const r = impact.of("rules/travel-expenses");
  assert.ok(![...ids(r.direct), ...ids(r.indirect)].includes("rules/travel-expenses-2023"));
});

test("参照の種類で間接参照を絞り込む", () => {
  // 職務権限規程からの参照は「手続き」なので、その先には伝わらない
  assert.deepEqual(impact.count("procedures/approval-request"), {
    direct: 1,
    indirect: 0,
    before: 10,
  });
  assert.deepEqual(ids(impact.of("rules/authority").indirect), [
    "faq/hotel-limit",
    "procedures/business-trip",
    "rules/travel-expenses",
  ]);
});

test("種類で絞り込んでも、直接の参照は減らさない", () => {
  const plain = createImpact({
    ...bundle,
    concepts: bundle.concepts.map((c) => ({ ...c, frontmatter: {} })),
  });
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
