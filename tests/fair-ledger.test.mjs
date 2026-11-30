// 公平帳（2026-12-01）：不值班的人只比打掃，不因為沒倒垃圾顯示成「少排 2 層」；差距不到 0.5 層算差不多
// 執行：node tests/fair-ledger.test.mjs（可用 CORE_FILE=<舊版 schedule-next-core.js> 看改前會紅）
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const coreFile = process.env.CORE_FILE || path.join(root, "schedule-next-core.js");
const code = [read(path.join(root, "schedule-common.js")), read(path.join(root, "schedule-duty-v2.js")), read(coreFile)].join("\n") + "\n;globalThis.SC = SC;";
const ctx = { console, Math, Date, Set, Object, Array, Number, String, JSON, window: {}, document: {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const SC = ctx.SC;

const t = (floors, trash) => ({ floorsSched: floors, trashSched: trash, schedLayers: floors + trash, doneLayers: 0, floorsMissed: 0, trashMissed: 0, noShow: 0 });
const tests = [];
const test = (n, f) => tests.push({ n, f });

test("同組有人倒垃圾、不值班的人一次垃圾都沒有：只比打掃，不被拉成少排、也不拉低同組平均", () => {
    const people = [{ name: "甲", kind: "biz" }, { name: "乙", kind: "biz" }, { name: "新", kind: "biz", noDuty: true }];
    const g = SC.nextFairness(people, { 甲: t(4, 4), 乙: t(4, 2), 新: t(4, 0) })[0];
    assert.equal(g.avg, 7, "平均只算有值班的人：(8+6)/2");
    const xin = g.rows.find((r) => r.name === "新");
    assert.equal(xin.noDuty, true);
    assert.equal(xin.gap, 0, "打掃 4 層對有值班的人平均打掃 4 層");
    assert.equal(xin.close, true);
    assert.equal(g.hasNoDuty, true);
    assert.equal(g.avgFloors, 4);
});

test("不值班的人打掃排得比別人少，一樣看得出來（只比打掃）", () => {
    const people = [{ name: "甲", kind: "biz" }, { name: "新", kind: "biz", noDuty: true }];
    const g = SC.nextFairness(people, { 甲: t(4, 3), 新: t(2, 0) })[0];
    const xin = g.rows.find((r) => r.name === "新");
    assert.equal(xin.gap, -2);
    assert.equal(xin.side, "under");
});

test("整組都沒人倒垃圾（內勤、兼職）或沒標 noDuty：行為不變，不出現不值班標記", () => {
    const g = SC.nextFairness([{ name: "甲", kind: "office", noDuty: true }, { name: "乙", kind: "office", noDuty: true }], { 甲: t(8, 0), 乙: t(6, 0) })[0];
    assert.ok(g.rows.every((r) => !r.noDuty));
    assert.equal(g.avg, 7);
    assert.equal(g.hasNoDuty, false);
    const g2 = SC.nextFairness([{ name: "甲", kind: "biz" }, { name: "乙", kind: "biz" }], { 甲: t(4, 4), 乙: t(4, 0) })[0];
    assert.ok(g2.rows.every((r) => !r.noDuty), "沒標 noDuty 的人照舊一起比");
});

test("有標不值班、但這個月其實有倒垃圾：照一般人比", () => {
    const g = SC.nextFairness([{ name: "甲", kind: "biz" }, { name: "乙", kind: "biz", noDuty: true }], { 甲: t(4, 4), 乙: t(4, 2) })[0];
    assert.equal(g.rows.find((r) => r.name === "乙").noDuty, false);
});

test("差距不到 0.5 層算差不多；0.5 以上不算", () => {
    const g = SC.nextFairness([{ name: "甲", kind: "biz" }, { name: "乙", kind: "biz" }, { name: "丙", kind: "biz" }], { 甲: t(4, 3), 乙: t(4, 3), 丙: t(4, 4) })[0];
    const by = Object.fromEntries(g.rows.map((r) => [r.name, r]));
    assert.equal(by["甲"].close, true);
    assert.equal(by["丙"].close, false, "+0.7 不算差不多");
});

test("畫面字樣：公平帳頁不再出現「分」「差幾分」，改用「層」", () => {
    const html = read(path.join(root, "schedule.html"));
    const a = html.indexOf("function fairGroup"), b = html.indexOf("/* ===", a + 10) > 0 ? html.indexOf("function renderFair") : a;
    const seg = html.slice(a, html.indexOf("function renderFair", b) + 900);
    assert.ok(!/差幾分|＝'\+r\.sched\+' 分|<small>分<\/small>|已做完/.test(seg), "還有舊字樣");
    assert.ok(/<small>層<\/small>/.test(seg) && /跟平均比/.test(seg) && /還沒輪到/.test(seg));
});

let fail = 0;
for (const x of tests) { try { await x.f(); console.log("✅ " + x.n); } catch (e) { fail++; console.log("❌ " + x.n + "\n   " + e.message.split("\n")[0]); } }
if (fail) { console.log(`\n${fail} 項失敗`); process.exit(1); }
console.log("\n全部通過");
