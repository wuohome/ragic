// 服務費簽收（service-fee.html）扣繳稅額、二代健保補充保費、實付金額測試（2026-12-01）。
// 曾發生 $16,994 被誤扣 $1,699 的事故，鎖住門檻。執行：node --test tests/service-fee-tax.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadFns } from "./_html-fn.mjs";

// 假的 $()：只模擬 calcTax 用到的輸入框與顯示欄位，不碰真畫面
const els = {};
const $ = (id) => (els[id] ??= { value: "", innerText: "" });
const ctx = loadFns("service-fee.html", ["calcTax", "fmtMoney"], { $ });
const calc = (amount) => { $("f_amount").value = String(amount); return ctx.calcTax(); };

test("2 萬以下：不扣稅、不扣健保", () => {
  assert.deepEqual({ ...calc(16994) }, { amount: 16994, tax: 0, health: 0, net: 16994 });
});

test("剛好 2 萬：免扣繳稅（給付額不超過 2 萬），但健保補充保費要扣", () => {
  assert.deepEqual({ ...calc(20000) }, { amount: 20000, tax: 0, health: 422, net: 19578 });
});

test("20,001～20,009 這段不能被誤判免扣（2026-07-14 修過的門檻）", () => {
  assert.deepEqual({ ...calc(20001) }, { amount: 20001, tax: 2000, health: 422, net: 17579 });
  assert.equal(calc(20009).tax, 2001);
});

test("一般金額：稅 10%、健保 2.11%，四捨五入", () => {
  assert.deepEqual({ ...calc(30000) }, { amount: 30000, tax: 3000, health: 633, net: 26367 });
  assert.deepEqual({ ...calc(45678) }, { amount: 45678, tax: 4568, health: 964, net: 40146 });
});

test("空白或亂填：全部 0", () => {
  assert.deepEqual({ ...calc("") }, { amount: 0, tax: 0, health: 0, net: 0 });
  assert.deepEqual({ ...calc("abc") }, { amount: 0, tax: 0, health: 0, net: 0 });
});

test("畫面顯示：扣項前面帶負號、千分位", () => {
  calc(30000);
  assert.equal(els.calc_amount.innerText, "$30,000");
  assert.equal(els.calc_tax.innerText, "-$3,000");
  assert.equal(els.calc_health.innerText, "-$633");
  assert.equal(els.calc_net.innerText, "$26,367");
});
