import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeParam, isLocalHost } from "./request.ts";

test("このパソコンを指す Host だけを受け付ける", () => {
  for (const h of ["localhost", "localhost:3000", "LOCALHOST:3001", "127.0.0.1:3000", "[::1]:3000"]) {
    assert.ok(isLocalHost(h), h);
  }
  for (const h of [
    null,
    "",
    "evil.example:3000",
    "localhost.evil.example",
    "127.0.0.1.evil.example:3000",
    "evil.example@localhost",
    "localhost:3000, evil.example",
    "localhost/evil",
    "192.168.1.15:3000",
  ]) {
    assert.ok(!isLocalHost(h), String(h));
  }
});

test("壊れた % 表記の URL でも例外を出さない", () => {
  assert.equal(decodeParam("%E8%A6%8F%E7%A8%8B"), "規程");
  assert.equal(decodeParam("%"), "%");
  assert.equal(decodeParam("%E0%A4%A"), "%E0%A4%A");
});
