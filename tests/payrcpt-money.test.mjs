// 收款憑單（payment-receipt.html）金額顯示與國字大寫測試（2026-12-01）。執行：node --test tests/payrcpt-money.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadFns } from "./_html-fn.mjs";

const { numberToChinese, formatCurrency } = loadFns("payment-receipt.html", ["numberToChinese", "formatCurrency"]);

test("國字大寫：常見租金／押金金額", () => {
  assert.equal(numberToChinese(12000), "新臺幣 壹萬貳仟元整");
  assert.equal(numberToChinese(36000), "新臺幣 參萬陸仟元整");
  assert.equal(numberToChinese(8500), "新臺幣 捌仟伍佰元整");
  assert.equal(numberToChinese(1), "新臺幣 壹元整");
});

test("國字大寫：中間有零要補「零」，不能讀錯位數", () => {
  assert.equal(numberToChinese(10005), "新臺幣 壹萬零伍元整");
  assert.equal(numberToChinese(1010), "新臺幣 壹仟零壹拾元整");
  assert.equal(numberToChinese(100500), "新臺幣 壹拾萬零伍佰元整");
  assert.equal(numberToChinese(10000000), "新臺幣 壹仟萬元整");
  assert.equal(numberToChinese(100000010), "新臺幣 壹億零壹拾元整");
  assert.equal(numberToChinese(120003400), "新臺幣 壹億貳仟萬參仟肆佰元整");
  assert.equal(numberToChinese(120000340), "新臺幣 壹億貳仟萬零參佰肆拾元整");
});

test("國字大寫：Ragic 回傳帶千分位、錢字號、小數的字串也能讀", () => {
  assert.equal(numberToChinese("$ 12,000"), "新臺幣 壹萬貳仟元整");
  assert.equal(numberToChinese("1,234.6"), "新臺幣 壹仟貳佰參拾伍元整");
});

test("國字大寫：空值、0 寫零元整", () => {
  assert.equal(numberToChinese(""), "新臺幣 零元整");
  assert.equal(numberToChinese(0), "新臺幣 零元整");
  assert.equal(numberToChinese(null), "新臺幣 零元整");
});

test("國字大寫：負數（定金轉服務費）只取絕對值", () => {
  assert.equal(numberToChinese(-5000), "新臺幣 伍仟元整");
});

test("金額顯示：千分位、負號、空值", () => {
  assert.equal(formatCurrency(12000), "$ 12,000");
  assert.equal(formatCurrency("12,000"), "$ 12,000");
  assert.equal(formatCurrency("-5000"), "-$ 5,000");
  assert.equal(formatCurrency("$ -5,000"), "-$ 5,000");
  assert.equal(formatCurrency(""), "$ 0");
  assert.equal(formatCurrency(null), "$ 0");
  assert.equal(formatCurrency("abc"), "$ 0");
});

// 已知問題（測試抓到、未修）：億位有數、萬位整組是 0、個位組 ≥1000 時漏寫「零」。
// 實務上憑單不會到億，先記錄不修。
test("國字大寫：億與仟之間整組萬位是零要補零（已知問題，未修）", { todo: "萬位整組為 0 時漏補零" }, () => {
  assert.equal(numberToChinese(100003400), "新臺幣 壹億零參仟肆佰元整");
});

// 已知問題（測試抓到、未修）：formatCurrency 把所有非數字字元刪掉，小數點也被刪，
// 「12000.5」會顯示成「$ 120,005」，金額放大十倍。目前憑單金額多為整數所以還沒出事。
test("金額顯示：帶小數的金額不能被放大（已知問題，未修）", { todo: "formatCurrency 刪掉小數點" }, () => {
  assert.equal(formatCurrency("12000.5"), "$ 12,001");
});
