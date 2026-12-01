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

// 2026-12-01 修：億位有數、萬位整組是 0、個位組 ≥1000 時原本漏寫「零」（壹億參仟肆佰，讀起來像少一截）。
test("國字大寫：億與仟之間整組萬位是零要補零", () => {
  assert.equal(numberToChinese(100003400), "新臺幣 壹億零參仟肆佰元整");
  assert.equal(numberToChinese(300009999), "新臺幣 參億零玖仟玖佰玖拾玖元整");
  assert.equal(numberToChinese(100000000), "新臺幣 壹億元整");
});

// 2026-12-01 修：原本把所有非數字字元刪掉，小數點也被刪，「12000.5」顯示成「$ 120,005」，金額放大十倍。
// 現在跟國字大寫一樣四捨五入到整數元。
test("金額顯示：帶小數的金額不能被放大", () => {
  assert.equal(formatCurrency("12000.5"), "$ 12,001");
  assert.equal(formatCurrency(12000.4), "$ 12,000");
  assert.equal(formatCurrency("$ 1,234.50"), "$ 1,235");
  assert.equal(formatCurrency("-5000.0"), "-$ 5,000");
  assert.equal(formatCurrency("12000.00"), "$ 12,000");
  assert.equal(formatCurrency("0.4"), "$ 0");
  assert.equal(formatCurrency("-0.4"), "$ 0");
});

// 定金單（earnest.html）有自己的一份 formatCurrency，同一個毛病一起顧。退款單那份本來就保留小數，沒這個問題。
for (const file of ["earnest.html", "earnest-test.html"]) {
  test(`金額顯示（${file}）：帶小數的金額不能被放大`, () => {
    const { formatCurrency: f } = loadFns(file, ["formatCurrency"]);
    assert.equal(f("12000.5"), "$ 12,001");
    assert.equal(f("36,000.00"), "$ 36,000");
    assert.equal(f("36,000"), "$ 36,000");
    assert.equal(f(8500), "$ 8,500");
    assert.equal(f(""), "$ 0");
    assert.equal(f("abc"), "$ 0");
  });
}
