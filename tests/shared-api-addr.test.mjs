// 共用模組：地址拆解與 Worker 錯誤處理（2026-12-01）。執行：node --test tests/shared-api-addr.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { splitTwAddress, workerGet, workerPost } from "../js/shared.js";

test("地址：縣市、區都在清單內，照常拆三段", () => {
  assert.deepEqual(splitTwAddress("新北市三重區重新路一段1號"),
    { city: "新北市", dist: "三重區", street: "重新路一段1號" });
});

test("地址：區不在清單內（臺中市大里區），路名門牌不能被丟掉", () => {
  const r = splitTwAddress("臺中市大里區中興路二段5號");
  assert.equal(r.city, "臺中市");
  assert.equal(r.dist, "");
  assert.equal(r.street, "大里區中興路二段5號");
  // 欄位拼回去要等於原地址，存檔才不會只剩縣市
  assert.equal(r.city + r.dist + r.street, "臺中市大里區中興路二段5號");
});

test("地址：縣市對不到（台北市用「台」字），整段放進路街欄", () => {
  assert.deepEqual(splitTwAddress("台北市大安區信義路1號"),
    { city: "", dist: "", street: "台北市大安區信義路1號" });
});

test("地址：空值不出錯", () => {
  assert.deepEqual(splitTwAddress(""), { city: "", dist: "", street: "" });
  assert.deepEqual(splitTwAddress(undefined), { city: "", dist: "", street: "" });
});

function fakeFetch(status, statusText, bodyText) {
  return async () => new Response(bodyText, { status, statusText });
}

test("Worker GET 回 502 HTML 錯誤頁：錯誤訊息要帶狀態碼，不是 JSON 解析錯誤", async (t) => {
  t.mock.method(globalThis, "fetch", fakeFetch(502, "Bad Gateway", "<html>502</html>"));
  await assert.rejects(workerGet("listStaff"), /Worker listStaff 502: Bad Gateway/);
});

test("Worker POST 回 500 HTML：錯誤訊息要帶狀態碼", async (t) => {
  t.mock.method(globalThis, "fetch", fakeFetch(500, "Internal Server Error", "oops"));
  await assert.rejects(workerPost("bindOperator", { a: "1" }), /Worker POST bindOperator 500: Internal Server Error/);
});

test("Worker GET 回 JSON 錯誤：仍顯示後端的 error 欄", async (t) => {
  t.mock.method(globalThis, "fetch", fakeFetch(400, "Bad Request", '{"error":"缺欄位"}'));
  await assert.rejects(workerGet("x"), /Worker x 400: 缺欄位/);
});

test("Worker GET 成功：照常回資料", async (t) => {
  t.mock.method(globalThis, "fetch", fakeFetch(200, "OK", '{"1":{"姓名":"甲"}}'));
  assert.deepEqual(await workerGet("x"), { 1: { 姓名: "甲" } });
});

test("Worker GET 回 200 但不是 JSON：照舊丟錯，不默默回 null", async (t) => {
  t.mock.method(globalThis, "fetch", fakeFetch(200, "OK", "not json"));
  await assert.rejects(workerGet("x"), SyntaxError);
});
