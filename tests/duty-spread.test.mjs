// 內勤打掃「次數平均＋間隔拉開」＋檢查清單兩條新檢查 驗收測試（2026-12-01）
// 背景：12 月預排出現內勤次數 3、3、4、3、2、3（差 2）、同一人隔 4 天又掃（呂鴻墀 12/7、12/11）。
// 用假資料直接呼叫 SC.planDutyV2 跑 12 月 80 輪，不連 Ragic、不連網路。
// 執行：node tests/duty-spread.test.mjs
// 想看「改前會紅」：DUTY_FILE=<舊版 schedule-duty-v2.js 路徑> node tests/duty-spread.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PIN_ROSTER } from "./_roster-fixture.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const dutyFile = process.env.DUTY_FILE || path.join(root, "schedule-duty-v2.js");
const code = [read(path.join(root, "schedule-common.js")), read(dutyFile), read(path.join(root, "schedule-next-core.js"))].join("\n") + "\n;globalThis.SC = SC;" + PIN_ROSTER;
const ctx = { console, Math, Date, Set, Object, Array, Number, String, JSON, window: {}, document: {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const SC = ctx.SC;

const F = { EMP: "1000961", DATE: "1000963", TYPE: "1002025", DEPT: "1002026", NOTE: "1000967", IS_AUTO: "1000966" };
const OFFICE = SC.OFFICE_DUTY_NAMES;
const BIZ = ["詹張傳", "張忠豪", "蕭頤臻", "劉子碩", "吳惠慈", "林宣佑", "吳炫儒", "方鼎文", "關宗宇", "李卓威", "葉恩廷", "黃帟潔"];
const PART = ["林佳燕", "李維", "張玉慧", "陳勁豪", "張嗣祥", "楊書銘", "白欣宜"];
const people = [
    ...OFFICE.map((name) => ({ name, hire: "正職", useAvg: false })),
    ...BIZ.map((name) => ({ name, hire: "承攬", useAvg: false })),
    ...PART.map((name) => ({ name, hire: "兼職", useAvg: false })),
];
// 上月負擔（層）：照 11 月實況，張瓊安、王芳瑜偏多，沈郁雯偏少
const prevDayCounts = { 張瓊安: 6, 韓珊珊: 4, 沈郁雯: 2, 呂鴻墀: 4, 王芳瑜: 6, 曾琬容: 4 };
BIZ.forEach((n) => { prevDayCounts[n] = 6; });
PART.forEach((n) => { prevDayCounts[n] = 4; });

const ROUNDS = 80;
const rounds = [];
for (let i = 0; i < ROUNDS; i++) {
    const r = SC.planDutyV2({ year: 2026, month: 12, todayStr: "2026/11/30", people, offByDate: {}, zhibanByDate: {}, noRest: {}, fixedByDate: {}, prevDayCounts });
    const days = {};
    OFFICE.forEach((n) => { days[n] = []; });
    Object.entries(r.duties).forEach(([dsStr, arr]) => {
        if (r.dayKinds[dsStr] !== "office") return;
        new Set(arr.map((a) => a.empName)).forEach((n) => days[n].push(Number(dsStr.split("/")[2])));
    });
    OFFICE.forEach((n) => days[n].sort((a, b) => a - b));
    rounds.push({ days, warnings: r.warnings });
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test(`內勤次數差距 ≤ 1（12 月 ${ROUNDS} 輪，每一輪都要）`, () => {
    rounds.forEach((r, i) => {
        const c = OFFICE.map((n) => r.days[n].length);
        assert.ok(Math.max(...c) - Math.min(...c) <= 1, `第 ${i + 1} 輪次數 ${c.join("、")}`);
    });
});

test("同一人兩次內勤打掃隔不到 5 天的比例 ≤ 1%（改前約 4–5%）", () => {
    let pairs = 0, bad = 0;
    rounds.forEach((r) => OFFICE.forEach((n) => {
        for (let i = 1; i < r.days[n].length; i++) { pairs++; if (r.days[n][i] - r.days[n][i - 1] < 5) bad++; }
    }));
    assert.ok(pairs > ROUNDS * 10, "樣本太少");
    assert.ok(bad / pairs <= 0.01, `隔不到 5 天占 ${(bad / pairs * 100).toFixed(1)}%（${bad}/${pairs}）`);
});

test("整月每個人兩次打掃都隔滿 7 天的輪數 ≥ 20%（改前 0；這份假資料內勤日較多，實際 12 月資料約 8 成）", () => {
    const ok = rounds.filter((r) => OFFICE.every((n) => r.days[n].every((d, i) => i === 0 || d - r.days[n][i - 1] >= 7))).length;
    assert.ok(ok / ROUNDS >= 0.2, `只有 ${ok}/${ROUNDS} 輪`);
});

test("硬條件不退步：內勤不連兩天、曾琬容週一週五不排、沒有警告", () => {
    rounds.forEach((r, i) => {
        OFFICE.forEach((n) => r.days[n].forEach((d, k) => { if (k) assert.ok(d - r.days[n][k - 1] >= 2, `${n} 連兩天（第 ${i + 1} 輪）`); }));
        r.days["曾琬容"].forEach((d) => { const w = new Date(2026, 11, d).getDay(); assert.ok(w !== 1 && w !== 5, `曾琬容排在週${w}`); });
        assert.deepEqual([...r.warnings], [], "不該有警告");
    });
});

// ── 檢查清單兩條新檢查 ──
const mkM = (year, month, rows) => {
    const raw = {}; let id = 1;
    rows.forEach(([date, name]) => ["1F", "2F", "3F", "4F"].forEach((f) => { raw[id++] = { [F.EMP]: name, [F.DATE]: date, [F.TYPE]: "值日", [F.NOTE]: f, [F.IS_AUTO]: "", [F.DEPT]: "系統預排" }; }));
    return SC.nextBuildMonth(SC.nextParse(raw), year, month);
};
const texts = (M, today, kind) => SC.nextChecks(M, today).filter((c) => c.kind === kind).map((c) => c.text);

test("檢查：同一人兩次打掃隔 2–4 天要列出人與兩個日期；隔 5 天以上、連兩天（另有檢查）、已過去的不列", () => {
    const M = mkM(2026, 12, [["2026/12/07", "呂鴻墀"], ["2026/12/11", "呂鴻墀"], ["2026/12/15", "沈郁雯"], ["2026/12/22", "沈郁雯"], ["2026/12/16", "張瓊安"], ["2026/12/17", "張瓊安"], ["2026/12/02", "王芳瑜"], ["2026/12/04", "王芳瑜"]]);
    const t = texts(M, "2026/12/05", "gap");
    assert.equal(t.length, 1, t.join("｜"));
    assert.match(t[0], /呂鴻墀兩次打掃只隔 4 天：12\/7（一）、12\/11（五）/);
    assert.equal(texts(M, "2026/12/01", "gap").length, 2, "12/4 還沒過時王芳瑜也要列");
});

test("檢查：內勤六人本月打掃天數差距 > 1 要列出最多與最少的人；差距 ≤ 1 不列；已過去的月份不列", () => {
    const rows = [];
    const put = (n, ds) => ds.forEach((d) => rows.push([`2026/12/${String(d).padStart(2, "0")}`, n]));
    put("張瓊安", [1, 8, 15, 22]); put("韓珊珊", [2, 9, 16]); put("沈郁雯", [3, 10, 17]); put("呂鴻墀", [4, 11, 18]); put("王芳瑜", [7, 14, 21]); put("曾琬容", [23, 24 + 0]);
    const M = mkM(2026, 12, rows);
    const t = texts(M, "2026/12/01", "officegap");
    assert.equal(t.length, 1);
    assert.match(t[0], /差了 2 天：最多 張瓊安（4 天），最少 曾琬容（2 天）/);
    // 曾琬容補一天、張瓊安 4 → 差 1，不列
    const M2 = mkM(2026, 12, [...rows.filter((r) => !(r[1] === "曾琬容")), ...["2026/12/23", "2026/12/29", "2026/12/30"].map((d) => [d, "曾琬容"])]);
    assert.equal(texts(M2, "2026/12/01", "officegap").length, 0);
    assert.equal(texts(M, "2027/01/05", "officegap").length, 0, "過去的月份改不動，不提醒");
});

let fail = 0;
for (const t of tests) {
    try { await t.fn(); console.log("✅ " + t.name); }
    catch (e) { fail++; console.log("❌ " + t.name + "\n   " + e.message.split("\n")[0]); }
}
if (fail) { console.log(`\n${fail} 項失敗`); process.exit(1); }
console.log("\n全部通過");
