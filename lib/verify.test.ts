import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { applyVerify } from "./edit.ts";
import { loadBundleFrom, parseConcept } from "./okf.ts";

const at = Date.UTC(2027, 0, 1, 1);
const doc = (fields: string) => `---
type: 規程 # 種類
generated: { by: "human:sato", at: "2026-12-01T00:00:00Z" }
${fields}x-own: [1, a] # 独自項目
---

# 第1条

本文  
`;
const verify = (raw: string, name = "suzuki", when = at) => applyVerify("a.md", raw, { name, at: when });
const saved = (...args: Parameters<typeof verify>) => {
  const r = verify(...args);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.raw;
};
const NEW = '{ by: "human:suzuki", at: "2027-01-01T01:00:00Z" }';
const ITO = '{ by: "human:ito", at: "2026-06-01T00:00:00Z" }';

test("確認の記録だけが加わり、ほかは1文字も変わらず、確認済みになる", () => {
  const raw = doc("");
  const out = saved(raw);
  assert.equal(out, raw.replace("\n---\n\n#", `\nverified: ${NEW}\n---\n\n#`));
  assert.equal(parseConcept("a.md", raw).concept!.trust, "unverified");
  assert.equal(parseConcept("a.md", out).concept!.trust, "human");
  const crlf = raw.replace(/\n/g, "\r\n");
  assert.equal(saved(crlf), out.replace(/\n/g, "\r\n"));
});

test("同じ人の前の記録は置き換え、ほかの人の記録は残す", () => {
  assert.equal(
    saved(doc('verified: { by: "human:suzuki", at: "2026-01-01T00:00:00Z" } # メモ\n')),
    doc(`verified: ${NEW} # メモ\n`),
  );
  const both = doc(`verified:\n  - ${ITO}\n  - ${NEW}\n`);
  assert.equal(saved(doc(`verified: ${ITO}\n`)), both);
  assert.equal(saved(doc(`verified:\n  - ${ITO}\n`)), both);
  assert.equal(saved(both), both);
  assert.equal(saved(doc("verified:\n  by: human:ito\n  at: 2026-06-01T00:00:00Z\n")), both);
});

test("記録しても確認済みにならないときや、コメントが消えるときは断る", () => {
  assert.match((verify(doc(""), "suzuki", Date.UTC(2026, 10, 1)) as { error: string }).error, /今より先の日時/);
  assert.equal(verify(doc(`verified:\n  # 大事なメモ\n  - ${ITO}\n`)).ok, false);
  assert.equal(verify(doc(`verified:\n  - ${ITO} # 大事なメモ\n`)).ok, false);
  assert.equal(verify(doc(`verified: ${ITO} # 大事なメモ\n`)).ok, false);
  assert.equal(verify("本文だけ").ok, false);
  for (const name of ["", "a b", 'a"', "a\nb"]) assert.equal(verify(doc(""), name).ok, false);
});

test("同梱のすべての文書に、確認を記録できる", () => {
  // サンプルの最後の更新より後の日時にする
  const at = Date.UTC(2027, 0, 2);
  for (const name of ["acme_retail", "kitei_sample"]) {
    const root = path.join("bundles", name);
    for (const c of loadBundleFrom(root).concepts) {
      const r = applyVerify(c.file, fs.readFileSync(path.join(root, c.file), "utf8"), { name: "suzuki", at });
      assert.ok(r.ok, `${c.file}: ${r.ok ? "" : r.error}`);
      assert.equal(parseConcept(c.file, r.raw).concept!.trust, "human", c.file);
    }
  }
});
