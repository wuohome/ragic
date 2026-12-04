// 租客需求表「長按複製到 LINE 轉傳」文字（2026-12-04）。執行：node --test tests/tenant-line-copy.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { loadFns } from "./_html-fn.mjs";

function build(note) {
  const values = { field_city: "新北市", field_area: "三重區", occupant_relation: "夫妻" };
  const document = {
    getElementById: (id) => ({ value: values[id] ?? "" }),
    querySelector: (sel) => (sel === 'textarea[name="1000648"]' && note !== undefined ? { value: note } : null),
  };
  const ctx = loadFns("from.html", ["generateLineCopyText"], {
    document,
    updateOccupantListFromDOM: () => {},
    selectedType: ["電梯"],
    selectedLayout: ["2房"],
    selectedHabits: ["養貓"],
    selectedNeeds: ["租屋補助"],
    selectedBudget: ["20,000 ~ 25,000"],
    occupantList: [{ name: "王小明", job: "工程師", age: "30" }],
  });
  return ctx.generateLineCopyText();
}

test("租客有填備註，轉傳文字最後帶出備註", () => {
  const text = build("  希望近捷運，\n晚上才方便看屋  ");
  assert.ok(text.endsWith("預算：20,000 – 25,000 元\n\n備註：希望近捷運，\n晚上才方便看屋"), text);
});

test("備註沒填或只有空白，不多出備註那一行", () => {
  for (const note of ["", "   \n ", undefined]) {
    const text = build(note);
    assert.ok(!text.includes("備註"), text);
    assert.ok(text.endsWith("預算：20,000 – 25,000 元"), text);
  }
});

test("原本的基本資料照舊", () => {
  const text = build("");
  assert.ok(text.startsWith("區域：新北市 三重區\n類型：電梯\n房型：2房\n\n入住人數：1 位\n關係：夫妻（王小明 / 工程師 / 30歲）"), text);
  assert.ok(text.includes("⭕️養寵物\n⭕️租屋補助\n❌入籍"), text);
});
