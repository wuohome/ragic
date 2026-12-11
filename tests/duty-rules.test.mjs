// 2026-12-02 排班規則補洞驗收測試：夫妻值班不相鄰、值班與打掃隔開、同一週只掃一次（含跨月）＋檢查清單六條新檢查
// 背景：12 月排班經五輪人工對調才合理（見 排班表_開發紀錄 § 2026-12-02），程式原本沒擋、也沒查。
// 用 12 月實際情境當案例：夫妻張忠豪、蕭頤臻；兼職週末排休者李卓威、張玉慧、鐘晟鈺；只排平日的白欣宜；11/30（週一）打掃、12/6（週日）又掃。
// 不連 Ragic、不連網路。執行：node tests/duty-rules.test.mjs
// 想看「改前會紅」：每條規則測試裡都有「關掉新規則會撞」的對照（SC.DUTY_EXTRA_RULES = false）。
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PIN_ROSTER } from "./_roster-fixture.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
const mkSC = (extra = true) => {
    const ctx = { console, Math, Date, Object, Set, Array, String, JSON, parseInt, Promise, Error, Number, Map, RegExp };
    vm.createContext(ctx);
    vm.runInContext(read("schedule-common.js") + "\n;globalThis.SC = SC;" + PIN_ROSTER, ctx);
    ["schedule-duty-v2.js", "schedule-next-core.js", "schedule-pc-core.js"].forEach((f) => vm.runInContext(read(f), ctx));
    ctx.SC.DUTY_EXTRA_RULES = extra;
    return ctx.SC;
};
// mulberry32：品質夠好的可重現亂數（duty-keep 用的簡單 LCG 乘法會超過 2^53 失真，序列退化，重試多次也試不出新組合）
const seeded = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const P = (x) => JSON.parse(JSON.stringify(x));

const F = { EMP: "1000961", DATE: "1000963", TYPE: "1002025", DEPT: "1002026", NOTE: "1000967", IS_AUTO: "1000966" };
const E = { NAME: "3000933", DEPT: "3000937", STATUS: "3000945", HIRE: "3000955", HIRE_DATE: "3000943", BIRTHDAY: "3000954" };
const emp = (name, dept, hire, hireDate = "2025/01/01") => ({ [E.NAME]: name, [E.DEPT]: dept, [E.STATUS]: "在職", [E.HIRE]: hire, [E.HIRE_DATE]: hireDate, [E.BIRTHDAY]: "" });

// 12 月實際人員（姓名照 Ragic；人數與聘雇類別照 duty-spread／duty-keep 假資料）
const OFFICE = ["張瓊安", "韓珊珊", "沈郁雯", "呂鴻墀", "王芳瑜", "曾琬容"];
const BIZ = ["詹張傳", "張忠豪", "蕭頤臻", "劉子碩", "吳惠慈", "林宣佑", "吳炫儒", "方鼎文", "關宗宇", "葉恩廷", "黃帟潔", "周冠宇", "甘佑仁"];
const PART_WEEKEND_REST = ["李卓威", "張玉慧", "鐘晟鈺"]; // 兼職、週末多半排休
const PART_OTHER = ["林佳燕", "李維", "陳勁豪", "張嗣祥"];
const PART_WEEKDAY_ONLY = "白欣宜";
const mkEmpJson = () => {
    const o = {};
    [
        ...OFFICE.map((n) => emp(n, "管理部", "正職")),
        ...BIZ.map((n) => emp(n, "租賃部", "承攬")),
        ...[...PART_WEEKEND_REST, ...PART_OTHER, PART_WEEKDAY_ONLY].map((n) => emp(n, "租賃部", "兼職")),
    ].forEach((f, i) => { o[String(200 + i)] = f; });
    return o;
};
const Y = 2026, MO = 12;
const ds = (m, d, y = Y) => `${y}/${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}`;
const dd = (d) => ds(MO, d);
const dowOf = (s) => new Date(s).getDay();
const diff = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);
const weekKey = (s) => { const t = new Date(s); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return t.toDateString(); };

let nid = 1;
const clean = (date, name) => ["1F", "2F", "3F", "4F"].map((f) => [String(nid++), { [F.EMP]: name, [F.DATE]: date, [F.TYPE]: "值日", [F.NOTE]: f, [F.IS_AUTO]: "Yes", [F.DEPT]: "系統預排" }]);
const zhiban = (date, name) => [[String(nid++), { [F.EMP]: name, [F.DATE]: date, [F.TYPE]: "值班", [F.IS_AUTO]: "Yes", [F.DEPT]: "系統預排值班" }]];
const rest = (date, name, type = "排休") => [[String(nid++), { [F.EMP]: name, [F.DATE]: date, [F.TYPE]: type, [F.IS_AUTO]: "", [F.DEPT]: "" }]];
const rawOf = (...groups) => Object.fromEntries(groups.flatMap((g) => (Array.isArray(g[0]) ? g : [g])));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ═══════════ 規則 1：夫妻值班不相鄰（打掃、值班合起來看）═══════════
const zEmployees = (SC) => SC.nextBuildEmployees(mkEmpJson(), Y, MO).employees;
const dutyDaysOf = (z, name) => Object.entries(z.newZhiban).filter(([, n]) => n === name).map(([s]) => s);

test("規則 1｜值班預排：張忠豪、蕭頤臻兩人的值班不同天、不相鄰；也不貼著對方的打掃日（同天、前後 1 天）", () => {
    const SC = mkSC();
    // 蕭頤臻 12/9、12/16 打掃，張忠豪 12/22、12/23 打掃（模擬值日已先排好）
    const raw = rawOf(clean(dd(9), "蕭頤臻"), clean(dd(16), "蕭頤臻"), clean(dd(22), "張忠豪"), clean(dd(23), "張忠豪"));
    const z = SC.nextPlanZhiban({ year: Y, month: MO, todayStr: "2026/11/30", employees: zEmployees(SC), raw, noRest: {} });
    assert.equal(Object.keys(z.newZhiban).length, 31, "12 月每天都要有人值班");
    const a = dutyDaysOf(z, "張忠豪"), b = dutyDaysOf(z, "蕭頤臻");
    assert.ok(a.length > 0 && b.length > 0, "兩人都要有排到值班，測試才有意義");
    a.forEach((x) => b.forEach((y) => assert.ok(Math.abs(diff(x, y)) >= 2, `夫妻值班相鄰：${x}、${y}`)));
    // 張忠豪值班 vs 蕭頤臻打掃；蕭頤臻值班 vs 張忠豪打掃
    a.forEach((x) => [9, 16].forEach((c) => assert.ok(Math.abs(diff(x, dd(c))) >= 2, `張忠豪值班 ${x} 貼著蕭頤臻打掃 12/${c}`)));
    b.forEach((y) => [22, 23].forEach((c) => assert.ok(Math.abs(diff(y, dd(c))) >= 2, `蕭頤臻值班 ${y} 貼著張忠豪打掃 12/${c}`)));
    assert.deepEqual(P(z.warnings), [], "這份資料排得開，不該有警告");
});

test("規則 1｜對照：關掉新規則，同一份資料夫妻值班會貼著對方的打掃日（證明測試有抓到）", () => {
    const SC = mkSC(false);
    const raw = rawOf(clean(dd(9), "蕭頤臻"), clean(dd(16), "蕭頤臻"), clean(dd(22), "張忠豪"), clean(dd(23), "張忠豪"));
    const z = SC.nextPlanZhiban({ year: Y, month: MO, todayStr: "2026/11/30", employees: zEmployees(SC), raw, noRest: {} });
    const a = dutyDaysOf(z, "張忠豪"), b = dutyDaysOf(z, "蕭頤臻");
    const bad = a.some((x) => [9, 16].some((c) => Math.abs(diff(x, dd(c))) < 2)) || b.some((y) => [22, 23].some((c) => Math.abs(diff(y, dd(c))) < 2)) || a.some((x) => b.some((y) => Math.abs(diff(x, y)) < 2));
    assert.ok(bad, "關掉新規則時，這份資料原本會撞到");
});

test("規則 1｜打掃預排：夫妻的打掃不貼著對方的值班（同天、前後 1 天），80 輪都不撞、沒有警告", () => {
    const SC = mkSC();
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    // 全月每天一位值班，業務輪流；張忠豪 12/10、蕭頤臻 12/20 值班
    const zh = {};
    for (let d = 1; d <= 31; d++) zh[dd(d)] = BIZ[(d - 1) % BIZ.length];
    zh[dd(10)] = "張忠豪"; zh[dd(20)] = "蕭頤臻";
    const raw = rawOf(...Object.entries(zh).map(([date, n]) => zhiban(date, n)));
    let hit = 0;
    for (let seed = 1; seed <= 80; seed++) {
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/30", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
        const byName = {};
        r.creates.forEach((c) => { (byName[c[F.EMP]] ||= new Set()).add(c[F.DATE]); });
        const zhOf = (n) => Object.entries(zh).filter(([, x]) => x === n).map(([s]) => s);
        ["張忠豪", "蕭頤臻"].forEach((n, i) => {
            const partner = i === 0 ? "蕭頤臻" : "張忠豪";
            [...(byName[n] || [])].forEach((c) => {
                zhOf(partner).forEach((z) => assert.ok(Math.abs(diff(c, z)) >= 2, `seed ${seed}：${n} 打掃 ${c} 貼著 ${partner} 值班 ${z}`));
                [...(byName[partner] || [])].forEach((c2) => assert.ok(Math.abs(diff(c, c2)) >= 2, `seed ${seed}：夫妻打掃相鄰 ${c}、${c2}`));
                hit++;
            });
        });
        assert.deepEqual(P(r.warnings), [], `seed ${seed} 不該有警告`);
    }
    assert.ok(hit >= 80, "樣本太少");
});

// ═══════════ 規則 2：同一人值班與打掃隔開 ═══════════
test("規則 2｜值班預排：已有打掃紀錄的人，值班日前後 1 天一定不排；前後 2 天有懲罰（同次數時優先換人）", () => {
    const run = (extra) => {
        const SC = mkSC(extra);
        // 十三位業務各有一天打掃（12/2、5、…），值班預排要看得到
        const groups = BIZ.map((n, i) => clean(dd(2 + i * 2), n));
        const z = SC.nextPlanZhiban({ year: Y, month: MO, todayStr: "2026/11/30", employees: zEmployees(SC), raw: rawOf(...groups), noRest: {} });
        let near1 = 0, near2 = 0;
        BIZ.forEach((n, i) => dutyDaysOf(z, n).forEach((x) => { const g = Math.abs(diff(x, dd(2 + i * 2))); if (g <= 1) near1++; else if (g === 2) near2++; }));
        return { near1, near2, warnings: z.warnings };
    };
    const on = run(true), off = run(false);
    assert.equal(on.near1, 0, "值班日前後 1 天（含同天）不該有同一人的打掃");
    assert.ok(off.near1 > 0, "關掉新規則時原本會撞（對照）");
    assert.ok(on.near2 <= off.near2, `前後 2 天的懲罰要讓數字不增加：新 ${on.near2}／舊 ${off.near2}`);
    assert.deepEqual(P(on.warnings), []);
});

test("規則 2｜打掃預排：已有值班的人，打掃不排在值班前後 1 天；整月 80 輪都不撞（11/30 值班、12/1 打掃也算）", () => {
    const SC = mkSC();
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    const zh = {};
    for (let d = 1; d <= 31; d++) zh[dd(d)] = BIZ[(d - 1) % BIZ.length];
    const prevZ = { [ds(11, 30, 2026)]: BIZ[(30) % BIZ.length] }; // 11/30 值班的人 = 12/1 的下一位
    const raw = rawOf(...Object.entries(zh).map(([date, n]) => zhiban(date, n)), zhiban("2026/11/30", prevZ["2026/11/30"]));
    let checked = 0;
    for (let seed = 1; seed <= 80; seed++) {
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/30", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
        const zhAll = { ...zh, "2026/11/30": prevZ["2026/11/30"] };
        const seen = new Set();
        r.creates.forEach((c) => {
            const key = c[F.EMP] + c[F.DATE]; if (seen.has(key)) return; seen.add(key);
            Object.entries(zhAll).forEach(([zd, n]) => { if (n === c[F.EMP]) assert.ok(Math.abs(diff(c[F.DATE], zd)) >= 2, `seed ${seed}：${n} 打掃 ${c[F.DATE]} 貼著自己的值班 ${zd}`); });
            checked++;
        });
    }
    assert.ok(checked > 80 * 20);
});

test("規則 2｜打掃預排的 2 天懲罰：同分時避開值班前後 2 天（相較關掉新規則，貼 2 天的次數變少）", () => {
    const count = (extra) => {
        const SC = mkSC(extra);
        const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
        const zh = {};
        for (let d = 1; d <= 31; d++) zh[dd(d)] = BIZ[(d * 5) % BIZ.length];
        const raw = rawOf(...Object.entries(zh).map(([date, n]) => zhiban(date, n)));
        let near = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/30", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
            const seen = new Set();
            r.creates.forEach((c) => {
                const key = c[F.EMP] + c[F.DATE]; if (seen.has(key)) return; seen.add(key);
                Object.entries(zh).forEach(([zd, n]) => { if (n === c[F.EMP] && Math.abs(diff(c[F.DATE], zd)) <= 2) near++; });
            });
        }
        return near;
    };
    const on = count(true), off = count(false);
    assert.ok(on < off, `新 ${on}／舊 ${off}`);
});

// ═══════════ 規則 3：同一週（週一到週日）不打掃兩次，含跨月 ═══════════
test("規則 3｜跨月：11/30（週一）打掃的人，12/1–12/6 這一週不再排打掃（業務、兼職、內勤都算），80 輪", () => {
    const SC = mkSC();
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    // 11/30 週一：業務 張忠豪、兼職 張玉慧、李卓威（週末排休者）、內勤 呂鴻墀 都有打掃
    const prev = ["張忠豪", "張玉慧", "李卓威", "呂鴻墀", "詹張傳"];
    const raw = rawOf(...prev.map((n) => clean("2026/11/30", n)),
        ...["5", "6", "12", "13"].flatMap((d) => ["李卓威", "張玉慧", "鐘晟鈺"].flatMap((n) => rest(dd(Number(d)), n))));
    let weekdayHits = 0;
    for (let seed = 1; seed <= 80; seed++) {
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/28", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
        const first = new Set(r.creates.filter((c) => c[F.DATE] >= dd(1) && c[F.DATE] <= dd(6)).map((c) => c[F.EMP]));
        prev.forEach((n) => assert.ok(!first.has(n), `seed ${seed}：${n} 11/30 掃過，12/1–12/6 又排了`));
        weekdayHits += first.size;
        assert.ok(!r.warnings.some((w) => w.includes("同一週")), `seed ${seed} 排得開不該有警告：${r.warnings.join("｜")}`);
    }
    assert.ok(weekdayHits > 80 * 3, "12/1–12/6 本來就該有人掃，樣本太少");
});

test("規則 3｜整月：任何人同一週（週一到週日）不掃兩次（業務、兼職、內勤，80 輪都要）", () => {
    const SC = mkSC();
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    const raw = rawOf(clean("2026/11/30", "張忠豪"), clean("2026/11/29", "沈郁雯"));
    for (let seed = 1; seed <= 80; seed++) {
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/30", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
        const days = {};
        r.creates.forEach((c) => { (days[c[F.EMP]] ||= new Set()).add(c[F.DATE]); });
        days["張忠豪"] = (days["張忠豪"] || new Set()).add("2026/11/30");
        days["沈郁雯"] = (days["沈郁雯"] || new Set()).add("2026/11/29");
        Object.entries(days).forEach(([n, set]) => {
            const wk = {}; [...set].forEach((s) => { (wk[weekKey(s)] ||= []).push(s); });
            Object.values(wk).forEach((arr) => assert.equal(arr.length, 1, `seed ${seed}：${n} 同一週掃兩次 ${arr.join("、")}`));
        });
    }
});

test("規則 3｜對照：關掉新規則，11/30 掃過的兼職會被排進 12/6（週日）（證明測試有抓到）", () => {
    const SC = mkSC(false);
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    const raw = rawOf(...["張玉慧", "李卓威", "鐘晟鈺", "林佳燕", "李維", "陳勁豪", "張嗣祥", PART_WEEKDAY_ONLY].map((n) => clean("2026/11/30", n)));
    // 舊程式不看上月，所以不會傳 prev；用 nextPlanDuty 也一樣（旗標關閉時不帶）
    let any = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/28", allEmployees: emps.allEmployees, raw, noRest: {}, rand: seeded(seed) });
        if (r.creates.some((c) => c[F.DATE] <= dd(6) && ["張玉慧", "李卓威", "鐘晟鈺", "林佳燕", "李維", "陳勁豪", "張嗣祥"].includes(c[F.EMP]))) any++;
    }
    assert.ok(any > 0);
});

test("規則 3｜排不開時退而求其次並說明：只有一位兼職、只剩 12/5 可排，11/30 才掃過 → 照排、warnings 說同一週", () => {
    const SC = mkSC();
    const offByDate = {};
    for (let d = 1; d <= 31; d++) if (d !== 5) offByDate[dd(d)] = new Set(["張玉慧"]);
    const r = SC.planDutyV2({ year: Y, month: MO, todayStr: "2026/11/28", people: [{ name: "張玉慧", hire: "兼職", useAvg: false }],
        offByDate, zhibanByDate: {}, prevCleanByDate: { "2026/11/30": ["張玉慧"] }, noRest: {}, fixedByDate: {}, prevDayCounts: {} });
    assert.ok((r.duties[dd(5)] || []).length === 4, "仍然排上 12/5（不能整月空白）");
    assert.ok(r.warnings.some((w) => w.includes("張玉慧 同一週打掃兩次（11/30、12/5）")), r.warnings.join("｜"));
});

// ═══════════ 12 月實況：值班先排、值日後排，整串跑 ═══════════
test("12 月實況｜值班預排 → 值日預排（夫妻、兼職週末排休者、只排平日的白欣宜、11/30 已掃）：夫妻／值班打掃／同週三項都沒有被檢查清單抓到（40 輪）", () => {
    const SC = mkSC();
    const emps = SC.nextBuildEmployees(mkEmpJson(), Y, MO);
    const hireOf = (n) => (emps.allEmployees.find((e) => e.name === n) || {}).hire;
    const prev = [clean("2026/11/30", "張忠豪"), clean("2026/11/30", "張玉慧"), zhiban("2026/11/30", "吳惠慈")].flat();
    const rests = [5, 6, 12, 13, 19, 20, 26, 27].flatMap((d) => ["李卓威", "張玉慧", "鐘晟鈺"].flatMap((n) => rest(dd(d), n)));
    const base = rawOf(prev, rests);
    let weekendCleanByPartWeekdayOnly = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const z = SC.nextPlanZhiban({ year: Y, month: MO, todayStr: "2026/11/30", employees: emps.employees, raw: base, noRest: {} });
        const raw1 = { ...base };
        z.creates.forEach((c) => { raw1[String(nid++)] = P(c); });
        const r = SC.nextPlanDuty({ year: Y, month: MO, todayStr: "2026/11/30", allEmployees: emps.allEmployees, raw: raw1, noRest: {}, rand: seeded(seed) });
        const raw2 = { ...raw1 };
        r.creates.forEach((c) => { raw2[String(nid++)] = P(c); });
        const M = SC.nextBuildMonth(SC.nextParse(raw2), Y, MO);
        const bad = SC.nextChecks(M, "2026/11/30", { hireOf }).filter((c) => ["couple", "dutyclean", "sameweek", "dutygap"].includes(c.kind));
        assert.ok(bad.length === 0, `seed ${seed}：${bad.map((b) => b.text).join("｜")}`);
        // 白欣宜只排平日；蕭頤臻打掃、值班都不排六日
        r.creates.filter((c) => c[F.EMP] === PART_WEEKDAY_ONLY).forEach((c) => assert.ok(![0, 6].includes(dowOf(c[F.DATE])), "白欣宜排到週末"));
        z.creates.concat(r.creates).filter((c) => c[F.EMP] === "蕭頤臻").forEach((c) => assert.ok(![0, 6].includes(dowOf(c[F.DATE])), "蕭頤臻排到週末"));
        // 11/30 掃過的人 12/1–12/6 不再掃
        r.creates.filter((c) => c[F.DATE] <= dd(6)).forEach((c) => assert.ok(!["張忠豪", "張玉慧"].includes(c[F.EMP]), `${c[F.EMP]} 同週再掃`));
        // 週末排休者不被排在排休日
        r.creates.filter((c) => ["李卓威", "張玉慧", "鐘晟鈺"].includes(c[F.EMP])).forEach((c) => assert.ok(![5, 6, 12, 13, 19, 20, 26, 27].some((d) => dd(d) === c[F.DATE]), `${c[F.EMP]} 排在排休日 ${c[F.DATE]}`));
        weekendCleanByPartWeekdayOnly += r.creates.filter((c) => c[F.EMP] === PART_WEEKDAY_ONLY).length;
    }
    assert.ok(weekendCleanByPartWeekdayOnly > 0, "白欣宜要有排到平日");
});

// ═══════════ 檢查清單六條新檢查 ═══════════
const mkM = (rows, year = Y, month = MO, extraRaw = {}) => {
    const raw = { ...extraRaw };
    rows.forEach(([kind, date, name]) => Object.assign(raw, kind === "clean" ? Object.fromEntries(clean(date, name)) : kind === "duty" ? Object.fromEntries(zhiban(date, name)) : Object.fromEntries(rest(date, name))));
    return SC0.nextBuildMonth(SC0.nextParse(raw), year, month);
};
const SC0 = mkSC();
const texts = (M, today, kind, opts) => SC0.nextChecks(M, today, opts).filter((c) => c.kind === kind).map((c) => c.text);

test("檢查 a｜夫妻打掃或值班同天、相鄰日：值班×值班、值班×打掃、打掃×打掃同天要列；打掃×打掃相鄰（舊檢查已有）不重複列；隔 2 天、已過去的不列", () => {
    const M = mkM([["duty", dd(8), "張忠豪"], ["duty", dd(9), "蕭頤臻"],      // 值班相鄰
        ["duty", dd(14), "張忠豪"], ["clean", dd(15), "蕭頤臻"],              // 值班＋打掃相鄰
        ["clean", dd(21), "張忠豪"], ["clean", dd(21), "蕭頤臻"],             // 打掃同一天
        ["clean", dd(24), "張忠豪"], ["clean", dd(25), "蕭頤臻"],             // 打掃相鄰：舊檢查（kind twice）
        ["duty", dd(28), "張忠豪"], ["clean", dd(30), "蕭頤臻"]]);            // 隔 2 天，OK
    const t = texts(M, "2026/12/01", "couple");
    assert.equal(t.length, 3, t.join("｜"));
    assert.match(t[0], /張忠豪、蕭頤臻排在相鄰兩天：12\/8（二） 張忠豪值班、12\/9（三） 蕭頤臻值班/);
    assert.match(t[1], /12\/14（一） 張忠豪值班、12\/15（二） 蕭頤臻打掃/);
    assert.match(t[2], /張忠豪、蕭頤臻同一天都有排班：12\/21（一） 張忠豪打掃、蕭頤臻打掃/);
    assert.equal(SC0.nextChecks(M, "2026/12/01").filter((c) => /排在相鄰兩天打掃/.test(c.text)).length, 1, "舊檢查照舊只報 12/24、12/25 那組");
    assert.equal(texts(M, "2026/12/20", "couple").length, 1, "今天 12/20：只剩 12/21 同天那組還改得動");
});

test("檢查 b｜同一人值班與打掃隔不到 2 天：隔 1 天、同一天要列；隔 2 天以上、已過去的不列；跨月（11/30 值班、12/1 打掃）也列", () => {
    const M = mkM([["duty", dd(10), "吳惠慈"], ["clean", dd(11), "吳惠慈"],     // 隔 1 天
        ["duty", dd(14), "林宣佑"], ["clean", dd(14), "林宣佑"],               // 同一天
        ["duty", dd(20), "劉子碩"], ["clean", dd(22), "劉子碩"],               // 隔 2 天 OK
        ["duty", "2026/11/30", "方鼎文"], ["clean", dd(1), "方鼎文"]]);         // 跨月
    const t = texts(M, "2026/11/29", "dutyclean");
    assert.equal(t.length, 3, t.join("｜"));
    assert.ok(t.some((x) => /吳惠慈值班和打掃只隔 1 天：12\/10（四）值班、12\/11（五）打掃（至少要隔 2 天）/.test(x)), t.join("｜"));
    assert.ok(t.some((x) => /林宣佑 12\/14（一）同一天又值班又打掃/.test(x)));
    assert.ok(t.some((x) => /方鼎文值班和打掃只隔 1 天：11\/30（一）值班、12\/1（二）打掃/.test(x)));
    assert.equal(texts(M, "2026/12/12", "dutyclean").length, 1, "只剩 12/14 同天那組還在今天以後");
});

test("檢查 c｜同一人同一週打掃兩次（含跨月）：11/30 週一掃、12/6 週日又掃要列；隔 5 天以上才補列，同月隔不到 5 天由舊檢查負責；跨週、已過去的不列", () => {
    const M = mkM([["clean", "2026/11/30", "張忠豪"], ["clean", dd(6), "張忠豪"],      // 跨月同週（隔 6 天）
        ["clean", dd(7), "沈郁雯"], ["clean", dd(12), "沈郁雯"],                      // 週一與週六，同月隔 5 天
        ["clean", dd(14), "韓珊珊"], ["clean", dd(17), "韓珊珊"],                     // 同週但隔 3 天：舊「只隔 N 天」檢查負責
        ["clean", dd(8), "王芳瑜"], ["clean", dd(14), "王芳瑜"],                      // 週二與下週一，不同週
        ["clean", "2026/11/29", "呂鴻墀"], ["clean", dd(1), "呂鴻墀"]]);            // 11/29 週日 vs 12/1 週二：不同週
    const t = texts(M, "2026/11/29", "sameweek");
    assert.equal(t.length, 2, t.join("｜"));
    assert.match(t[0], /張忠豪同一週打掃兩次：11\/30（一）、12\/6（日）（週一到週日算一週，同一週只掃一次）/);
    assert.match(t[1], /沈郁雯同一週打掃兩次：12\/7（一）、12\/12（六）/);
    assert.equal(SC0.nextChecks(M, "2026/11/29").filter((c) => /韓珊珊兩次打掃只隔 3 天/.test(c.text)).length, 1, "同月隔 3 天仍由舊檢查報");
    assert.equal(texts(M, "2026/12/06", "sameweek").length, 1, "今天 12/6：張忠豪那組（12/6 已鎖）不列，只剩沈郁雯");
});

test("檢查 d｜兼職被排平日、同月有週末由業務掃、她週末沒排休也不在只排平日名單 → 提示「X 是兼職，應排六日」；有排休、白欣宜、已排週末、週末是兼職自己掃的都不提示", () => {
    const hires = { 李卓威: "兼職", 張玉慧: "兼職", 鐘晟鈺: "兼職", 白欣宜: "兼職", 林佳燕: "兼職", 張忠豪: "承攬", 吳惠慈: "承攬" };
    const hireOf = (n) => hires[n] || "承攬";
    const M = mkM([["clean", dd(12), "張忠豪"],                                         // 12/12 週六由業務掃
        ["clean", dd(9), "林佳燕"],                                                     // 兼職排平日、週六沒排休 → 要提示
        ["clean", dd(10), "李卓威"], ["rest", dd(12), "李卓威"],                        // 週六排休 → 不提示（只有這一個業務週末）
        ["clean", dd(11), "白欣宜"],                                                    // 只排平日名單 → 不提示
        ["clean", dd(16), "張玉慧"], ["rest", dd(12), "張玉慧"]]);                      // 排休
    const t = texts(M, "2026/12/01", "parttime", { hireOf });
    assert.equal(t.length, 1, t.join("｜"));
    assert.match(t[0], /林佳燕 是兼職，應排六日：12\/9（三）排了平日，但 12\/12（六） 是業務在掃，林佳燕那幾天沒排休/);
    assert.equal(texts(M, "2026/12/01", "parttime").length, 0, "沒傳聘雇類別就不做這條檢查");
    // 鐘晟鈺已排在週末 → 不提示
    const M2 = mkM([["clean", dd(12), "張忠豪"], ["clean", dd(9), "鐘晟鈺"], ["clean", dd(13), "鐘晟鈺"]]);
    assert.equal(texts(M2, "2026/12/01", "parttime", { hireOf }).length, 0);
    // 週末是兼職掃的（不是業務）→ 不提示
    const M3 = mkM([["clean", dd(12), "李卓威"], ["clean", dd(9), "林佳燕"]]);
    assert.equal(texts(M3, "2026/12/01", "parttime", { hireOf }).length, 0);
    // 平日那天已過去 → 不提示
    assert.equal(texts(M, "2026/12/09", "parttime", { hireOf }).length, 0);
});

test("檢查 e｜內勤同一組搭檔同月出現兩次以上要列出兩人與日期；每組只搭一次不列；已過去的月份不列", () => {
    const pairDay = (d, a, b) => [["clean", dd(d), a], ["clean", dd(d), b]];
    const M = mkM([...pairDay(2, "張瓊安", "韓珊珊"), ...pairDay(9, "韓珊珊", "張瓊安"), ...pairDay(15, "沈郁雯", "呂鴻墀"), ...pairDay(22, "王芳瑜", "曾琬容"), ...pairDay(23, "張瓊安", "沈郁雯")]);
    const t = texts(M, "2026/12/01", "pair");
    assert.equal(t.length, 1, t.join("｜"));
    assert.match(t[0], /內勤 張瓊安、韓珊珊 這個月搭檔了 2 次：12\/2（三）、12\/9（三）（內勤搭檔要輪替，同一組一個月只搭一次）/);
    assert.equal(texts(M, "2027/01/05", "pair").length, 0, "過去的月份改不動，不提醒");
    // 業務一人掃整棟不算搭檔
    const M2 = mkM([["clean", dd(2), "張忠豪"], ["clean", dd(9), "張忠豪"]]);
    assert.equal(texts(M2, "2026/12/01", "pair").length, 0);
});

test("檢查 f｜同一人兩次值班隔不到 3 天：隔 1、2 天要列；隔 3 天以上、已過去的不列；跨月（11/30、12/2）也列", () => {
    const M = mkM([["duty", dd(5), "詹張傳"], ["duty", dd(7), "詹張傳"],            // 隔 2
        ["duty", dd(10), "劉子碩"], ["duty", dd(13), "劉子碩"],                     // 隔 3 OK
        ["duty", dd(16), "林宣佑"], ["duty", dd(17), "林宣佑"],                     // 隔 1
        ["duty", "2026/11/30", "吳炫儒"], ["duty", dd(2), "吳炫儒"]]);              // 跨月隔 2
    const t = texts(M, "2026/11/29", "dutygap");
    assert.equal(t.length, 3, t.join("｜"));
    assert.ok(t.some((x) => /詹張傳兩次值班只隔 2 天：12\/5（六）、12\/7（一）（至少要隔 3 天）/.test(x)), t.join("｜"));
    assert.ok(t.some((x) => /林宣佑兩次值班只隔 1 天：12\/16（三）、12\/17（四）/.test(x)));
    assert.ok(t.some((x) => /吳炫儒兩次值班只隔 2 天：11\/30（一）、12\/2（三）/.test(x)));
    assert.equal(texts(M, "2026/12/06", "dutygap").length, 2, "今天 12/6：吳炫儒那組已過去，剩詹張傳（12/7）、林宣佑（12/17）");
    assert.equal(texts(M, "2026/12/07", "dutygap").length, 1, "今天 12/7：只剩林宣佑");
});

test("檢查｜沒有問題的月份：六條新檢查都不出聲，舊的檢查項目數量也不變（既有檢查沒被擠掉）", () => {
    const M = mkM([["clean", dd(2), "張忠豪"], ["duty", dd(9), "蕭頤臻"], ["clean", dd(16), "蕭頤臻"], ["duty", dd(23), "張忠豪"]]);
    const kinds = SC0.nextChecks(M, "2026/12/01", { hireOf: () => "承攬" }).map((c) => c.kind);
    ["couple", "dutyclean", "sameweek", "parttime", "pair", "dutygap"].forEach((k) => assert.ok(!kinds.includes(k), `不該有 ${k}`));
    assert.ok(kinds.includes("clean") && kinds.includes("duty"), "缺打掃、缺值班的舊檢查照舊");
});

let fail = 0, pass = 0;
for (const t of tests) {
    try { await t.fn(); pass++; console.log("✅ " + t.name); }
    catch (e) { fail++; console.log("❌ " + t.name + "\n   " + e.message.split("\n")[0]); }
}
console.log(`\n${pass} 項通過、${fail} 項失敗（共 ${tests.length} 項）`);
if (fail) process.exit(1);
console.log("全部通過");
