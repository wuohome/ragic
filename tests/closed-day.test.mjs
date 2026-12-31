// 店公休（例如 2027/02/04–02/10 春假不開門）驗收測試：
// 1. 「公休」days=0（不計入月休 9 天上限、不觸發多休、不吃掉額度），evening=false（當天不排值班、不排打掃）
// 2. 檢查清單：公休日不會誤報「還沒排打掃」「沒有值班的人」，但若誤排仍抓出衝突
// 3. 2027/02 全員 2/4–2/10 排公休／見紅休時，預排值日與預排值班在 2/4–2/10 都是 0 筆，其餘 21 天正常排滿
// 執行：node tests/closed-day.test.mjs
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

test("類型表：公休算 0 天且傍晚不在", () => {
    const SC = mkSC();
    assert.equal(SC.leaveDays("公休"), 0);
    assert.equal(SC.inForEvening("公休"), false);
});

test("休假統計與月休上限：2 月排了 7 天公休＋9 天排休，剛好 9 天不標多休；只排 2 天排休仍顯示未休 7 天", () => {
    const SC = mkSC();
    const emp = { name: "詹張傳", hire: "承攬" };
    const spring = [4, 5, 6, 7, 8, 9, 10].map((d) => rec("詹張傳", ds(2027, 2, d), "公休"));
    const nine = [1, 2, 13, 14, 18, 20, 21, 27, 28].map((d) => rec("詹張傳", ds(2027, 2, d), "排休"));
    const M1 = SC.nextBuildMonth(SC.nextParse(rawOf([...spring, ...nine])), 2027, 2);
    const t1 = SC.nextRestTally(M1)["詹張傳"];
    assert.equal(t1.paixiu, 9);
    assert.equal(t1.total, 9);
    assert.deepEqual({ ...SC.nextRestStatus(t1, SC.nextRestTarget(M1, emp)) }, { side: "ok", diff: 0 });

    const two = [13, 14].map((d) => rec("詹張傳", ds(2027, 2, d), "排休"));
    const M2 = SC.nextBuildMonth(SC.nextParse(rawOf([...spring, ...two])), 2027, 2);
    const t2 = SC.nextRestTally(M2)["詹張傳"];
    assert.equal(t2.total, 2);
    assert.deepEqual({ ...SC.nextRestStatus(t2, SC.nextRestTarget(M2, emp)) }, { side: "short", diff: 7 });
});

test("檢查清單：公休日不報還沒排打掃／沒排值班；若硬排值班仍提醒衝突", () => {
    const SC = mkSC();
    const list = [4, 5, 6, 7, 8, 9, 10].map((d) => rec("詹張傳", ds(2027, 2, d), "公休"));
    const M = SC.nextBuildMonth(SC.nextParse(rawOf(list)), 2027, 2);
    const chk = SC.nextChecks(M, "2026/12/31");
    for (const d of [4, 5, 6, 7, 8, 9, 10]) {
        assert.equal(chk.some((c) => c.d === d && (c.kind === "clean" || c.kind === "duty")), false, `2/${d} 不應報缺少打掃或值班`);
    }
    const M2 = SC.nextBuildMonth(SC.nextParse(rawOf([...list, rec("新人乙", ds(2027, 2, 5), "值班")])), 2027, 2);
    const chk2 = SC.nextChecks(M2, "2026/12/31").filter((c) => c.d === 5 && c.text.includes("店公休"));
    assert.equal(chk2.length, 1);
});

test("2027/02 預排值日與值班：全體 2/4–2/10 公休／見紅休時，這 7 天不排任何人（含未寫公休的新人）、其餘 21 天正常分配且無公休警告", () => {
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
        if (e.name === "辛") continue; // 模擬春假前剛到職、未補公休的新人
        const type = SC.GOV_REST_NAMES.includes(e.name) ? "見紅休" : "公休";
        for (const d of springDays) recs.push(rec(e.name, ds(2027, 2, d), type));
    }
    const raw = rawOf(recs);
    const dutyRes = SC.nextPlanDuty({ year: 2027, month: 2, todayStr: "2026/12/31", allEmployees, raw, noRest: {}, rand: () => 0.5 });
    const springDuty = dutyRes.creates.filter((c) => springSet.has(c[F.DATE]));
    assert.equal(springDuty.length, 0, "2/4–2/10 不得排任何打掃（含未寫公休的新人）");
    const nonSpringDays = new Set(dutyRes.creates.map((c) => c[F.DATE]));
    assert.equal(nonSpringDays.size, 21, "2 月其餘 21 天應照常排滿打掃");
    assert.equal(dutyRes.warnings.filter((w) => /2027\/02\/(0[4-9]|10)/.test(w)).length, 0, "公休日不得產生排班警告");
    const bizCount = new Set(dutyRes.creates.filter((c) => ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛"].includes(c[F.EMP])).map((c) => c[F.EMP])).size;
    assert.ok(bizCount >= 6, `業務應正常輪到打掃，實際僅 ${bizCount} 人`);

    const zbRes = SC.nextPlanZhiban({ year: 2027, month: 2, todayStr: "2026/12/31", employees: allEmployees, raw, noRest: {} });
    const springZb = Object.keys(zbRes.newZhiban).filter((d) => springSet.has(d));
    assert.equal(springZb.length, 0, "2/4–2/10 不得排任何值班");
    assert.equal(Object.keys(zbRes.newZhiban).length, 21, "2 月其餘 21 天應照常排滿值班");
});

test("長期公平帳 computeFairnessLedger：公休日不累積應攤 expected", () => {
    const SC = mkSC();
    const emps = [{ name: "甲", hire: "承攬", dept: "租賃部", hireDate: "2020/01/01" }];
    const withClosed = SC.computeFairnessLedger(emps, rawOf([rec("甲", "2026/07/02", "公休")]), "2026/07/02");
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
