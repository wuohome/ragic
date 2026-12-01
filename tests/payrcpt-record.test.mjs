// 收款憑單（payment-receipt.html）從 Worker 回傳資料挑出「正確那一筆」的測試（2026-12-01）。
// 挑錯筆＝客戶看到別人的金額與個資，所以鎖住比對規則。執行：node --test tests/payrcpt-record.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadFns } from "./_html-fn.mjs";

const FIELDS = { no: "1000781" }; // 與頁面 FIELDS.no（憑單編號）相同
const { findExactRecord, isSuspiciousCode, getValue } = loadFns(
  "payment-receipt.html",
  ["findExactRecord", "isMatch", "isSuspiciousCode", "getValue"],
  { FIELDS },
);

const recA = { _ragicId: 101, "1000781": "R20261101-001", "1003029": "AbCdEf123", 金額合計: "12000" };
const recB = { _ragicId: 202, "1000781": "R20261101-002", "1003029": "ZzYy999", 金額合計: "36000" };

test("用數字 ragicId 從外層 {rid: 紀錄} 挑出正確那筆", () => {
  assert.equal(findExactRecord({ 101: recA, 202: recB }, "202"), recB);
  assert.equal(findExactRecord({ 101: recA, 202: recB }, 101), recA);
});

test("用憑單編號挑", () => {
  assert.equal(findExactRecord({ 101: recA, 202: recB }, "R20261101-002"), recB);
});

test("token 連結：外層 key 是數字 rid，仍能用 token 找到（不分大小寫）", () => {
  assert.equal(findExactRecord({ 101: recA, 202: recB }, "zzyy999"), recB);
});

test("Worker 直接回單筆紀錄（不包外層）也認得", () => {
  assert.equal(findExactRecord(recA, "AbCdEf123"), recA);
});

test("找不到就回 null，絕不退而給第一筆", () => {
  assert.equal(findExactRecord({ 101: recA, 202: recB }, "303"), null);
  assert.equal(findExactRecord({ 101: recA }, "NoSuchToken"), null);
  assert.equal(findExactRecord(null, "101"), null);
  assert.equal(findExactRecord("error", "101"), null);
});

test("token 部分相符不算", () => {
  assert.equal(findExactRecord({ 101: recA }, "AbCdEf"), null);
});

test("可疑代碼攔截：空值、1、{RAGIC_ID} 樣板沒被替換", () => {
  assert.equal(isSuspiciousCode(""), true);
  assert.equal(isSuspiciousCode(null), true);
  assert.equal(isSuspiciousCode("1"), true);
  assert.equal(isSuspiciousCode("{RAGIC_ID}"), true);
  assert.equal(isSuspiciousCode("101"), false);
  assert.equal(isSuspiciousCode("AbCdEf123"), false);
});

test("取欄位值：依序 fallback，空字串與 null 跳過，0 保留", () => {
  assert.equal(getValue({ a: "", b: "x" }, ["a", "b"]), "x");
  assert.equal(getValue({ a: null, b: 0 }, ["a", "b"]), 0);
  assert.equal(getValue({}, ["a"]), "");
  assert.equal(getValue({ a: "v" }, "a"), "v");
});
