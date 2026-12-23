// 國定假日標示（CARD-972，2026-12-23）：平日的國定假日底色跟六日一樣、日期旁寫假日名稱；
// 見紅休的人紅日沒紀錄時，真的取消過才寫「改上班」，還沒預排的寫「還沒預排見紅休」。
// 執行：node tests/holiday-mark.test.mjs（不連 Ragic、不連網路）
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadFns } from "./_html-fn.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sc = vm.createContext({ console, window: {}, document: {} });
vm.runInContext(["schedule-common.js", "schedule-duty-v2.js", "schedule-next-core.js"].map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n") + "\n;globalThis.SC = SC;", sc);
const SC = sc.SC;
const F = SC.F_LEAVE;
const RED = SC.GOV_REST_NAMES[0];

const page = (year, month, raw = {}) => {
    const M = SC.nextBuildMonth(SC.nextParse(raw), year, month);
    const S = { year, month, M, who: "", openRest: {}, groups: [{ people: [{ name: RED }] }], byName: {} };
    return loadFns("schedule.html", ["esc", "ds", "isTodayD", "isPastD", "fmtMD", "isWE", "holName", "isOffDay", "hasTruck", "isRedDay", "hiredBy", "fText", "fShort", "fCell", "cellView", "isRedRest", "restTag", "cellInner", "cellLabel", "rowHTML", "dayHTML"],
        { SC, S, WEEK: ["日", "一", "二", "三", "四", "五", "六"], TODAY: "2026/12/23", IC: { caret: "", noTruck: "" }, PILL_C: "" });
};
const rowCls = (h) => h.match(/^<tr class="([^"]*)"/)[1].split(" ");
const cardCls = (h) => h.match(/^<article class="([^"]*)"/)[1].split(" ");
const tests = [];
const test = (n, f) => tests.push({ n, f });

for (const [y, m, d, name] of [[2027, 1, 1, "元旦"], [2026, 12, 25, "行憲"], [2027, 3, 1, "228"]]) {
    test(`${y}/${m}/${d} ${name}：逐日卡和大表都有底色和名稱`, () => {
        const p = page(y, m);
        assert.ok(cardCls(p.dayHTML(d)).includes("we"));
        assert.ok(p.dayHTML(d).includes(`<span class="hol">${name}</span>`));
        assert.ok(rowCls(p.rowHTML(d)).includes("we"));
        assert.ok(p.rowHTML(d).includes(`<span class="hol">${name}</span>`));
    });
}
test("一般平日沒有底色也沒有名稱；六日有底色沒有名稱", () => {
    const p = page(2027, 1);
    for (const [d, on] of [[4, false], [2, true], [3, true]]) {
        assert.equal(cardCls(p.dayHTML(d)).includes("we"), on);
        assert.equal(rowCls(p.rowHTML(d)).includes("we"), on);
        assert.ok(!(p.dayHTML(d) + p.rowHTML(d)).includes('class="hol"'));
    }
});
test("isWE 本身只看六日，元旦不算（給規則用時不會被底色帶歪）", () => {
    assert.equal(page(2027, 1).isWE(1), false);
});
test("還沒預排：寫「還沒預排見紅休」，不寫改上班", () => {
    const s = page(2027, 1).cellLabel(RED, 1);
    assert.ok(s.includes("還沒預排見紅休"), s);
    assert.ok(!s.includes("改上班"), s);
});
test("真的取消過見紅休：寫「正職休假改上班」", () => {
    const raw = { 1: { [F.EMP]: RED, [F.DATE]: "2027/01/01", [F.YEAR]: "2027", [F.MONTH]: "1", [F.TYPE]: "見紅休", [F.IS_AUTO]: SC.GOV_REST_CANCELLED } };
    assert.ok(page(2027, 1, raw).cellLabel(RED, 1).includes("正職休假改上班"));
});
test("一般平日照樣寫「未排」", () => {
    assert.ok(page(2027, 1).cellLabel(RED, 5).endsWith("未排"));
});

let bad = 0;
for (const { n, f } of tests) { try { f(); console.log("ok  " + n); } catch (e) { bad++; console.log("FAIL " + n + "\n     " + e.message); } }
console.log(`${tests.length - bad}/${tests.length}`);
process.exit(bad ? 1 : 0);
