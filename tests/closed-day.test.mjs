// 全店連假（例如 2027/02/04–02/10 春節連假，全員統一標示不區分彼此）驗收測試：
// 1. 「春節連假」（及舊稱「公休」）days=0（不計入月休上限、不觸發多休）、evening=false（當天不排值班與打掃）
// 2. 見紅休 4 位在 2/4–2/10 統一標「春節連假」時，nextRestTarget 自動扣掉這 7 天（2 月剩 6 天週末紅日），
//    按「預排見紅休」只補其餘 6 天、應休 6/6 剛好不報少休
// 3. 檢查清單：春節連假日不報還沒排打掃／沒排值班；若硬排值班仍抓出衝突
// 4. 2027/02 預排值日與值班：2/4–2/10 不排任何人（含未寫連假的新人），其餘 21 天正常分配且無連假警告
// 5. 長期公平帳 computeFairnessLedger：春節連假日不累積應攤 expected
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const mkSC = () => {
    const ctx = { console: { log() {}, error() {} }, Math, Date, Object, Set, Array, String, JSON, parseInt, Promise, setTimeout, Error, Number, Map, RegExp };
    vm.createContext(ctx);
    vm.runInContext(read("schedule-common.js") + "\n;globalThis.SC = SC;", ctx);
    vm.runInContext(read("schedule-duty-v2.js"), ctx);
    vm.runInContext(read("schedule-next-core.js"), ctx);
    return ctx.SC;
};
const F = { EMP: "1000961", DATE: "1000963", YEAR: "1000964", MONTH: "1000965", TYPE: "1002025", DEPT: "1002026", NOTE: "1000967", IS_AUTO: "1000966" };
const pad = (n) => String(n).padStart(2, "0");
const ds = (y, m, d) => `${y}/${pad(m)}/${pad(d)}`;
let seq = 1;
const rec = (emp, date, type, extra = {}) => [String(seq++), { [F.EMP]: emp, [F.DATE]: date, [F.TYPE]: type, ...extra }];
const rawOf = (list) => Object.fromEntries(list);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("類型表：春節連假與公休皆算 0 天且傍晚不在", () => {
    const SC = mkSC();
    for (const k of ["春節連假", "公休"]) {
        assert.equal(SC.leaveDays(k), 0);
        assert.equal(SC.inForEvening(k), false);
        assert.equal(SC.isClosedRestType(k), true);
    }
    assert.equal(SC.isClosedRestType("排休"), false);
});

test("休假統計與月休上限：業務排 7 天春節連假＋9 天排休剛好 9 天；見紅休同仁 2 月應休自動扣春假 7 天剩 6 天", () => {
    const SC = mkSC();
    const springDays = [4, 5, 6, 7, 8, 9, 10];
    const biz = { name: "詹張傳", hire: "承攬" };
    const gov = { name: "張瓊安", hire: "正職" };
    const spring = [
        ...springDays.map((d) => rec("詹張傳", ds(2027, 2, d), "春節連假")),
        ...springDays.map((d) => rec("張瓊安", ds(2027, 2, d), "春節連假")),
    ];
    const nine = [1, 2, 13, 14, 18, 20, 21, 27, 28].map((d) => rec("詹張傳", ds(2027, 2, d), "排休"));
    const sixGov = [13, 14, 20, 21, 27, 28].map((d) => rec("張瓊安", ds(2027, 2, d), "見紅休"));

    const M1 = SC.nextBuildMonth(SC.nextParse(rawOf([...spring, ...nine, ...sixGov])), 2027, 2);
    const tBiz = SC.nextRestTally(M1)["詹張傳"];
    assert.equal(tBiz.paixiu, 9);
    assert.equal(tBiz.total, 9);
    assert.deepEqual({ ...SC.nextRestStatus(tBiz, SC.nextRestTarget(M1, biz)) }, { side: "ok", diff: 0 });

    // 見紅休同仁 2 月原本 13 個紅日，扣春節連假 7 天剩 6 個週末紅日；排了 6 天見紅休後應剛好 ok
    assert.equal(SC.nextRestTarget(M1, gov), 6);
    const tGov = SC.nextRestTally(M1)["張瓊安"];
    assert.equal(tGov.gov, 6);
    assert.deepEqual({ ...SC.nextRestStatus(tGov, SC.nextRestTarget(M1, gov)) }, { side: "ok", diff: 0 });

    // 預排見紅休只補其餘 6 天週末，不會重複補 2/4–2/10
    const govPlan = SC.nextPlanGovRest({ year: 2027, month: 2, todayStr: "2026/12/31", raw: rawOf(spring), noRest: {}, employees: [{ name: "張瓊安", hire: "正職", hireDate: "2020/01/01" }] });
    assert.equal(govPlan.creates.length, 6);
    assert.equal(govPlan.creates.some((c) => springDays.includes(Number(c[F.DATE].split("/")[2]))), false);
});

test("檢查清單：春節連假日不報還沒排打掃／沒排值班；若硬排值班仍提醒衝突", () => {
    const SC = mkSC();
    const list = [4, 5, 6, 7, 8, 9, 10].map((d) => rec("詹張傳", ds(2027, 2, d), "春節連假"));
    const M = SC.nextBuildMonth(SC.nextParse(rawOf(list)), 2027, 2);
    const chk = SC.nextChecks(M, "2026/12/31");
    for (const d of [4, 5, 6, 7, 8, 9, 10]) {
        assert.equal(chk.some((c) => c.d === d && (c.kind === "clean" || c.kind === "duty")), false, `2/${d} 不應報缺少打掃或值班`);
    }
    const M2 = SC.nextBuildMonth(SC.nextParse(rawOf([...list, rec("新人乙", ds(2027, 2, 5), "值班")])), 2027, 2);
    const chk2 = SC.nextChecks(M2, "2026/12/31").filter((c) => c.d === 5 && c.text.includes("春節連假"));
    assert.equal(chk2.length, 1);
});

test("2027/02 預排值日與值班：全體 2/4–2/10 統一標春節連假，這 7 天不排任何人（含未寫連假的新人）、其餘 21 天正常分配", () => {
    const SC = mkSC();
    const allEmployees = [
        { name: "張瓊安", hire: "正職", dept: "管理部", hireDate: "2020/01/01", birthday: "" },
        { name: "韓珊珊", hire: "正職", dept: "管理部", hireDate: "2020/01/01", birthday: "" },
        { name: "沈郁雯", hire: "正職", dept: "設計部", hireDate: "2020/01/01", birthday: "" },
        { name: "呂鴻墀", hire: "承攬", dept: "設計部", hireDate: "2020/01/01", birthday: "" },
        { name: "王芳瑜", hire: "正職", dept: "行銷部", hireDate: "2020/01/01", birthday: "" },
        ...["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛"].map((name) => ({ name, hire: "承攬", dept: "租賃部", hireDate: "2020/01/01", birthday: "" })),
        ...["兼1", "兼2", "兼3", "兼4"].map((name) => ({ name, hire: "兼職", dept: "租賃部", hireDate: "2020/01/01", birthday: "" })),
    ];
    const springDays = [4, 5, 6, 7, 8, 9, 10];
    const springSet = new Set(springDays.map((d) => ds(2027, 2, d)));
    const recs = [];
    for (const e of allEmployees) {
        if (e.name === "辛") continue;
        for (const d of springDays) recs.push(rec(e.name, ds(2027, 2, d), "春節連假"));
    }
    const raw = rawOf(recs);
    const dutyRes = SC.nextPlanDuty({ year: 2027, month: 2, todayStr: "2026/12/31", allEmployees, raw, noRest: {}, rand: () => 0.5 });
    const springDuty = dutyRes.creates.filter((c) => springSet.has(c[F.DATE]));
    assert.equal(springDuty.length, 0);
    assert.equal(new Set(dutyRes.creates.map((c) => c[F.DATE])).size, 21);
    assert.equal(dutyRes.warnings.filter((w) => /2027\/02\/(0[4-9]|10)/.test(w)).length, 0);
    const bizCount = new Set(dutyRes.creates.filter((c) => ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛"].includes(c[F.EMP])).map((c) => c[F.EMP])).size;
    assert.ok(bizCount >= 6, `業務應正常輪到打掃，實際僅 ${bizCount} 人`);

    const zbRes = SC.nextPlanZhiban({ year: 2027, month: 2, todayStr: "2026/12/31", employees: allEmployees, raw, noRest: {} });
    assert.equal(Object.keys(zbRes.newZhiban).filter((d) => springSet.has(d)).length, 0);
    assert.equal(Object.keys(zbRes.newZhiban).length, 21);
});

test("長期公平帳 computeFairnessLedger：春節連假日不累積應攤 expected", () => {
    const SC = mkSC();
    const emps = [{ name: "甲", hire: "承攬", dept: "租賃部", hireDate: "2020/01/01" }];
    const withClosed = SC.computeFairnessLedger(emps, rawOf([rec("甲", "2026/07/02", "春節連假")]), "2026/07/02");
    const withoutClosed = SC.computeFairnessLedger(emps, {}, "2026/07/01");
    assert.equal(withClosed["甲"].floor.post701.expected, withoutClosed["甲"].floor.post701.expected);
    assert.equal(withClosed["甲"].zhiban.post701.expected, withoutClosed["甲"].zhiban.post701.expected);
});

let fail = 0;
for (const t of tests) {
    try { await t.fn(); console.log("✅", t.name); }
    catch (e) { fail++; console.log("❌", t.name, "\n   ", e.message); }
}
console.log(fail ? `\n${fail} 項失敗` : "\n全部通過");
process.exit(fail ? 1 : 0);
