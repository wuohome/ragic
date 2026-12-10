// 共用模組：地址輸入元件 setAddress、員工清單快取壞掉（2026-12-10 體檢）。執行：node --test tests/shared-addr-input.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { renderAddressInput, fetchStaffList } from "../js/shared.js";

// 最小假 DOM：只做 renderAddressInput 用到的 value／innerHTML／disabled／change 事件
function fakeEl() {
  const handlers = [];
  return {
    value: "", innerHTML: "", disabled: false,
    addEventListener(type, fn) { if (type === "change") handlers.push(fn); },
    dispatchEvent() { handlers.forEach((fn) => fn()); },
  };
}
function fakeContainer() {
  const els = { ".addr-city": fakeEl(), ".addr-dist": fakeEl(), ".addr-street": fakeEl() };
  return { innerHTML: "", querySelector: (sel) => els[sel], els };
}

test("地址元件：初次預填拆成三欄", () => {
  const c = fakeContainer();
  const api = renderAddressInput(c, "新北市三重區重新路一段1號");
  assert.equal(c.els[".addr-city"].value, "新北市");
  assert.equal(c.els[".addr-dist"].value, "三重區");
  assert.equal(c.els[".addr-street"].value, "重新路一段1號");
  assert.equal(api.getAddress(), "新北市三重區重新路一段1號");
});

test("地址元件：setAddress 真的把新地址填進三欄（原本什麼都沒改）", () => {
  const c = fakeContainer();
  const api = renderAddressInput(c, "");
  api.setAddress("臺北市大安區信義路1號");
  assert.equal(api.getAddress(), "臺北市大安區信義路1號");
  assert.equal(c.els[".addr-dist"].disabled, false);
  // 換成縣市對不到的地址，舊縣市要被清掉，整段進路街欄
  api.setAddress("台北市大安區信義路1號");
  assert.equal(c.els[".addr-city"].value, "");
  assert.equal(api.getAddress(), "台北市大安區信義路1號");
});

test("員工清單：sessionStorage 快取壞掉時丟掉重抓，不丟錯", async (t) => {
  const store = new Map([["wuohome_staff_list", "{壞掉"]]);
  globalThis.sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  t.mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ 1: { 姓名: "王小明", 部門: "租賃部", 在職狀態: "在職" } }), { status: 200 }));
  const list = await fetchStaffList();
  assert.deepEqual(list, [{ name: "王小明", dept: "租賃部", isManager: false }]);
  assert.deepEqual(JSON.parse(store.get("wuohome_staff_list")), list);
});
