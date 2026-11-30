/**
 * 窩的家排班表（新版 schedule-next.html）— 純邏輯，不碰 DOM、不連網路，方便測試。
 * 依賴 schedule-common.js、schedule-duty-v2.js（須先載入）。
 *
 * 這支檔只「新增」，不改舊檔、不重寫規則：
 *  - 預排值日呼叫 SC.planDutyV2，預排值班用 SC.zhibanCompare，鎖定用 SC.isDutyLocked，
 *    資料前處理（分類刪除／保留、新人比照平均、到職日、禁休）逐段對照 schedule.html 的 handleAutoSchedule／handleAutoZhiban，
 *    tests/schedule-next.test.mjs 會把舊頁真正的函式跑一遍，與本檔輸出逐筆比對。
 *  - 「未倒垃圾」是新標記，寫在值班紀錄的 IS_AUTO（1000966），與既有「未值班」「未掃」同一個模式：預設算完成，珊珊標例外。
 */

// ── 標記 ──
SC.NEXT_MARK = Object.freeze({
    MISSED_CLEAN: "未掃",       // 值日（既有）
    NO_SHOW: "未值班",          // 值班（既有）：沒到班
    NO_TRASH: "未倒垃圾",       // 值班（新）：有到班但沒倒垃圾
});


// 排班權限（珊珊、瓊安）。伺服器 scheduleWhoami 以員工表 email 對到人後回傳 role；這份名單 Worker 端也有一份，兩邊要一起改。
SC.NEXT_ADMIN_NAMES = Object.freeze(["韓珊珊", "張瓊安"]);

// ── 權限判斷 ──
// viewer = { name, role: 'admin'|'staff' }（scheduleWhoami 回傳）；沒有 viewer 就是非員工或未登入
SC.nextPerms = (viewer) => {
    const ok = !!(viewer && viewer.name);
    const admin = ok && viewer.role === "admin";
    return { view: ok, schedule: admin, confirm: admin };
};

/**
 * 能不能改某人某天的排休。
 * 珊珊／瓊安：任何人任何天。
 * 其他同仁：只能改自己；下個月起都能排，到當月最後一天都能改，月份開始後鎖定（SC.isRestMonthOpen）；見紅休紀錄那天不能點。
 * @returns {{ok:boolean, why?:string}}
 */
SC.nextCanEditRest = ({ viewer, target, ds, todayStr, hasRedRecord }) => {
    if (!viewer || !viewer.name) return { ok: false, why: "請先登入" };
    if (viewer.role === "admin") return { ok: true };
    if (viewer.name !== target) return { ok: false, why: "只能改自己的排休" };
    const [ty, tm] = String(todayStr).split("/").map(Number);
    const [y, m] = String(ds).split("/").map(Number);
    if (!SC.isRestMonthOpen(y, m, new Date(ty, tm - 1, 1))) return { ok: false, why: "這個月已鎖定，要改請找珊珊" };
    if (hasRedRecord) return { ok: false, why: "正職休假的日子請珊珊調整" };
    return { ok: true };
};

// ── 解析 Ragic 原始紀錄 ──
// raw = listLeaves 回傳的物件（naming=EID）。type 空白視為排休（同 schedule.html load()）。
SC.nextParse = (raw) => {
    const F = SC.F_LEAVE;
    return Object.entries(raw || {})
        .filter(([k, v]) => v && typeof v === "object" && !k.startsWith("_"))
        .map(([id, f]) => ({
            id: String(id),
            emp: f[F.EMP] || "",
            date: f[F.DATE] || "",
            type: f[F.TYPE] || "排休",
            dept: f[F.DEPT] || "",
            note: f[F.NOTE] || "",
            isAuto: f[F.IS_AUTO] || "",
        }))
        .filter((r) => r.emp && r.date);
};

const _nextYMD = (ds) => String(ds).replace(/\//g, "-").split("-").map(Number);
SC.nextInMonth = (r, year, month) => { const p = _nextYMD(r.date); return p[0] === year && p[1] === month; };

// ── 值班狀態 ──
SC.nextDutyState = (isAuto) =>
    isAuto === SC.NEXT_MARK.NO_SHOW ? "noshow" : isAuto === SC.NEXT_MARK.NO_TRASH ? "notrash" : "ok";

// ── 把一個月的紀錄整理成每天一格的資料 ──
// 回傳 M = { year, month, dim, days: { 1..dim: {d, ds, dow, truck, cleanRecs, clean, duty, rest, redCancelled, noRest, other} } }
SC.nextBuildMonth = (records, year, month) => {
    const dim = new Date(year, month, 0).getDate();
    const days = {};
    for (let d = 1; d <= dim; d++) {
        days[d] = {
            d, ds: SC.fmtDate(year, month, d), dow: new Date(year, month - 1, d).getDay(),
            truck: SC.isTrashCollectionDay(year, month, d),
            cleanRecs: [], clean: [], duty: [], rest: [], redCancelled: [], noRest: null, other: [], legacyTrash: [],
        };
    }
    records.forEach((r) => {
        if (!SC.nextInMonth(r, year, month)) return;
        const day = days[_nextYMD(r.date)[2]];
        if (!day) return;
        if (r.type === "禁休") { day.noRest = { id: r.id, reason: r.note }; return; }
        if (r.type === "值日") {
            if (SC.isTrashDuty(r.note)) { day.legacyTrash.push(r); return; }
            const m = /^([1-4])F$/.exec(r.note);
            if (!m) { day.other.push(r); return; }
            day.cleanRecs.push({
                id: r.id, name: r.emp, floor: Number(m[1]), missed: r.isAuto === SC.NEXT_MARK.MISSED_CLEAN,
                manual: r.isAuto === "No" || r.dept !== "系統預排", isAuto: r.isAuto,
            });
            return;
        }
        if (r.type === "值班") { day.duty.push({ id: r.id, name: r.emp, state: SC.nextDutyState(r.isAuto), isAuto: r.isAuto, dept: r.dept }); return; }
        if (r.type === "見紅休") {
            if (r.isAuto === SC.GOV_REST_CANCELLED) day.redCancelled.push({ id: r.id, name: r.emp });
            else day.rest.push({ id: r.id, name: r.emp, kind: "見紅休" });
            return;
        }
        if (r.type === "排休" || r.type === "特休" || r.type === "請假" || SC.HALF_REST_TYPES.includes(r.type)) day.rest.push({ id: r.id, name: r.emp, kind: r.type });
    });
    for (let d = 1; d <= dim; d++) {
        const day = days[d];
        const by = {};
        day.cleanRecs.forEach((c) => { (by[c.name] ||= []).push(c); });
        day.clean = Object.entries(by).map(([name, recs]) => ({
            name, recs,
            floors: recs.map((x) => x.floor).sort(),
            missedFloors: recs.filter((x) => x.missed).map((x) => x.floor).sort(),
        })).sort((a, b) => a.floors[0] - b.floors[0]);
    }
    return { year, month, dim, days };
};

// 某人某天的格子內容
SC.nextCell = (M, name, d) => {
    const day = M.days[d];
    if (!day) return { clean: null, duty: null, rest: null, redCancelled: false };
    return {
        clean: day.clean.find((c) => c.name === name) || null,
        duty: day.duty.find((x) => x.name === name) || null,
        rest: day.rest.find((x) => x.name === name) || null,
        redCancelled: day.redCancelled.some((x) => x.name === name),
    };
};

// ── 月統計：排定與實際分開 ──
// 層數：掃一層 1 層、倒垃圾一次 1 層（SC.DUTY_V2_TRASH_FLOORS）。週三、週日沒垃圾車不計次。
// 實際 = 到今天（含）為止、沒被標例外的量。預設算完成，只有珊珊標了的才扣。
SC.nextTally = (M, todayStr) => {
    const out = {};
    const get = (n) => (out[n] ||= {
        floorsSched: 0, trashSched: 0, floorsDone: 0, trashDone: 0,
        floorsMissed: 0, trashMissed: 0, noShow: 0, dutyDays: 0, cleanDays: 0,
    });
    for (let d = 1; d <= M.dim; d++) {
        const day = M.days[d];
        const past = SC._cmpDateStr(day.ds, todayStr) <= 0;
        day.clean.forEach((g) => {
            const t = get(g.name);
            t.cleanDays++;
            g.recs.forEach((c) => {
                t.floorsSched++;
                if (c.missed) t.floorsMissed++;
                else if (past) t.floorsDone++;
            });
        });
        day.duty.forEach((x) => {
            const t = get(x.name);
            t.dutyDays++;
            if (x.state === "noshow") t.noShow++;
            if (!day.truck) return;
            t.trashSched++;
            if (x.state !== "ok") t.trashMissed++;
            else if (past) t.trashDone++;
        });
    }
    const w = SC.DUTY_V2_TRASH_FLOORS;
    Object.values(out).forEach((t) => {
        t.schedLayers = t.floorsSched + t.trashSched * w;
        t.doneLayers = t.floorsDone + t.trashDone * w;
    });
    return out;
};

// ── 休假統計：對照舊版合計列，排休＋特休＋請假＋見紅休（已取消的不算）＋上休／下休（各 0.5 天）──
SC.nextRestTally = (M) => {
    const out = {};
    for (let d = 1; d <= M.dim; d++) {
        M.days[d].rest.forEach((x) => {
            const t = (out[x.name] ||= { paixiu: 0, texiu: 0, qingjia: 0, gov: 0, half: 0, total: 0 });
            if (x.kind === "排休") t.paixiu++;
            else if (x.kind === "特休") t.texiu++;
            else if (x.kind === "請假") t.qingjia++;
            else if (x.kind === "見紅休") t.gov++;
            else if (SC.HALF_REST_TYPES.includes(x.kind)) t.half += 0.5;
            t.total += SC.leaveDays(x.kind);
        });
    }
    return out;
};
// 應休天數：見紅休名單＝當月六日與國定假日（扣禁休日）；兼職不算（回 null）；其他人＝月休上限
SC.nextRestTarget = (M, emp) => {
    if (!emp || emp.hire === "兼職") return null;
    if (!SC.GOV_REST_NAMES.includes(emp.name)) return SC.monthLeaveLimit(M.year, M.month);
    let n = 0;
    for (let d = 1; d <= M.dim; d++) if (SC.isGovRestDay(M.year, M.month, d) && !M.days[d].noRest) n++;
    return n;
};
// 少休看總天數（特休、請假也算休到）；多休只看排休＋見紅休＋半天假，特休和請假不算多休。t = SC.nextRestTally 的一筆
SC.nextRestStatus = (t, target) => {
    if (target === null) return { side: "none", diff: 0 };
    if (t.total < target) return { side: "short", diff: target - t.total };
    const planned = t.paixiu + t.gov + (t.half || 0);
    if (planned > target) return { side: "over", diff: planned - target };
    return { side: "ok", diff: 0 };
};

// ── 公平帳：每組（業務／內勤／兼職）各自的平均，標比平均多／少，沒有欠帳、追債、罰款字眼 ──
// 單位是「層」：掃 1 層算 1 層，倒 1 次垃圾算 SC.DUTY_V2_TRASH_FLOORS 層。
// people = [{name, kind, noDuty?}]（kind 來自 SC.dutyV2Kind：biz／office／parttime；noDuty＝不在值班名單）
// 2026-12-01 瓊安：不值班的人沒有倒垃圾，拿「打掃＋倒垃圾」去比平均會永遠少 2 層，看起來像被少排。
// 同組裡有人倒垃圾、而這個人不在值班名單又一次垃圾都沒有 → 標 noDuty，只拿打掃層數去跟「有值班的人的平均打掃層數」比，
// 不拉低同組平均。整組都沒人倒垃圾（例如內勤、兼職）不受影響。
SC.NEXT_KIND_LABEL = { biz: "業務", office: "內勤", parttime: "兼職" };
SC.NEXT_GAP_SAME = 0.5; // 差距不到這個層數，畫面寫「差不多」
SC.nextFairness = (people, tally) => {
    const groups = [];
    const r1 = (x) => Math.round(x * 10) / 10;
    ["biz", "office", "parttime"].forEach((kind) => {
        const list = people.filter((p) => p.kind === kind);
        if (!list.length) return;
        const rows = list.map((p, i) => {
            const t = tally[p.name] || { schedLayers: 0, doneLayers: 0, floorsSched: 0, trashSched: 0, floorsMissed: 0, trashMissed: 0, noShow: 0 };
            return { name: p.name, order: i, sched: t.schedLayers, done: t.doneLayers, floors: t.floorsSched, trash: t.trashSched, floorsMissed: t.floorsMissed, trashMissed: t.trashMissed, noShow: t.noShow, noDuty: !!p.noDuty };
        });
        const mixed = rows.some((r) => r.trash > 0);
        rows.forEach((r) => { r.noDuty = r.noDuty && mixed && r.trash === 0; });
        const base = rows.filter((r) => !r.noDuty);
        const avg = r1(base.reduce((s, r) => s + r.sched, 0) / base.length);
        const avgFloors = r1(base.reduce((s, r) => s + r.floors, 0) / base.length);
        rows.forEach((r) => {
            r.gap = r1(r.noDuty ? r.floors - avgFloors : r.sched - avg);
            r.side = r.gap > 0 ? "over" : r.gap < 0 ? "under" : "same";
            r.close = Math.abs(r.gap) < SC.NEXT_GAP_SAME; // 差不多
        });
        rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || b.gap - a.gap || a.order - b.order);
        groups.push({ kind, label: SC.NEXT_KIND_LABEL[kind], avg, avgFloors, hasNoDuty: rows.some((r) => r.noDuty), rows });
    });
    return groups;
};

// ── 檢查清單 ──
// 缺樓層、缺值班、同一人連兩天打掃、同一天多人值班。fix 只給「今天以後」的日子（鎖定的日子不補）。
// 檢查門檻（2026-12-01 瓊安）：同一人兩次打掃至少隔幾天；內勤六人本月打掃天數最多差幾天
SC.CLEAN_MIN_GAP_DAYS = 5;
SC.OFFICE_MAX_DAY_GAP = 1;
SC.nextChecks = (M, todayStr) => {
    const out = [];
    const W = SC.DAYS_TW;
    const nameless = M.nameless || [];
    if (nameless.length) out.push({ d: _nextYMD(nameless[0].date)[2], kind: "nameless", fix: null, text: `有 ${nameless.length} 筆紀錄沒有名字，畫面看不到，請到 Ragic 補上員工` });
    const lab = (d) => `${M.month}/${d}（${W[M.days[d].dow]}）`;
    const floorsText = (arr) => arr.map((x) => `${x}F`).join("、");
    const span = (arr) => (arr.length > 1 && arr[arr.length - 1] - arr[0] === arr.length - 1 ? `${arr[0]}F 到 ${arr[arr.length - 1]}F` : floorsText(arr));
    for (let d = 1; d <= M.dim; d++) {
        const day = M.days[d];
        const fixable = SC._cmpDateStr(day.ds, todayStr) > 0;
        if (!day.noRest) {
            const got = [...new Set(day.cleanRecs.map((c) => c.floor))].sort();
            const miss = [1, 2, 3, 4].filter((f) => !got.includes(f));
            if (!got.length) out.push({ d, kind: "clean", fix: fixable ? "clean" : null, text: `${lab(d)}還沒排打掃` });
            else if (miss.length) out.push({ d, kind: "clean", fix: fixable ? "clean" : null, text: `${lab(d)}只排了 ${floorsText(got)}，還缺 ${span(miss)}` });
        }
        if (!day.duty.length) out.push({ d, kind: "duty", fix: fixable ? "duty" : null, text: `${lab(d)}沒有值班的人` });
        else if (day.duty.length > 1) out.push({ d, kind: "duty", fix: null, text: `${lab(d)}有 ${day.duty.length} 人值班：${day.duty.map((x) => x.name).join("、")}` });
    }
    const names = [...new Set(Object.values(M.days).flatMap((day) => day.clean.map((g) => g.name)))];
    names.forEach((n) => {
        for (let d = 1; d < M.dim; d++) {
            if (M.days[d].clean.some((g) => g.name === n) && M.days[d + 1].clean.some((g) => g.name === n)) {
                out.push({ d, kind: "twice", fix: null, text: `${n}連兩天打掃：${lab(d)}、${lab(d + 1)}` });
            }
        }
    });
    // 2026-12-01 同一人兩次打掃隔不到 5 天（連兩天上面已經有「連兩天」，這裡只抓隔 2–4 天；兩次都已過去的不提醒，改不動）
    names.forEach((n) => {
        const ds = []; for (let d = 1; d <= M.dim; d++) if (M.days[d].clean.some((g) => g.name === n)) ds.push(d);
        for (let i = 1; i < ds.length; i++) {
            const gap = ds[i] - ds[i - 1];
            if (gap >= 2 && gap < SC.CLEAN_MIN_GAP_DAYS && SC._cmpDateStr(M.days[ds[i]].ds, todayStr) > 0) {
                out.push({ d: ds[i - 1], kind: "gap", fix: null, text: `${n}兩次打掃只隔 ${gap} 天：${lab(ds[i - 1])}、${lab(ds[i])}（至少要隔 ${SC.CLEAN_MIN_GAP_DAYS} 天）` });
            }
        }
    });
    // 2026-12-01 內勤六人本月打掃天數差距 > 1（新制月份、本月以後才檢查；已過去的月份改不動）
    if (SC.isDutyV2Month(M.year, M.month) && `${M.year}/${String(M.month).padStart(2, "0")}` >= String(todayStr).slice(0, 7)) {
        const days = {};
        SC.OFFICE_DUTY_NAMES.forEach((n) => { days[n] = 0; });
        for (let d = 1; d <= M.dim; d++) M.days[d].clean.forEach((g) => { if (g.name in days) days[g.name]++; });
        const arr = SC.OFFICE_DUTY_NAMES.map((n) => [n, days[n]]);
        const mx = Math.max(...arr.map((x) => x[1])), mn = Math.min(...arr.map((x) => x[1]));
        if (mx - mn > SC.OFFICE_MAX_DAY_GAP) {
            const who = (v) => arr.filter((x) => x[1] === v).map((x) => x[0]).join("、");
            out.push({ d: 1, kind: "officegap", fix: null, text: `內勤六人本月打掃天數差了 ${mx - mn} 天：最多 ${who(mx)}（${mx} 天），最少 ${who(mn)}（${mn} 天）；差距要在 ${SC.OFFICE_MAX_DAY_GAP} 天以內` });
        }
    }
    for (let d = 1; d <= M.dim; d++) {
        const day = M.days[d];
        const fixable = SC._cmpDateStr(day.ds, todayStr) > 0;
        day.rest.forEach((x) => {
            if (SC.inForEvening(x.kind)) return;
            const jobs = [];
            if (day.clean.some((g) => g.name === x.name)) jobs.push("打掃");
            if (day.duty.some((y) => y.name === x.name)) jobs.push("值班");
            if (jobs.length && fixable) out.push({ d, kind: "twice", fix: null, text: `${x.name} ${lab(d)}${SC.HALF_REST_LABEL[x.kind] || "休假"}，但同一天排了${jobs.join("和")}` });
        });
    }
    for (let d = 1; d <= M.dim; d++) {
        const day = M.days[d];
        if (SC._cmpDateStr(day.ds, todayStr) <= 0) continue;
        [...new Set(day.clean.map((g) => g.name))].filter((n) => SC.isDutyOffWeekday(n, day.ds))
            .forEach((n) => out.push({ d, kind: "twice", fix: null, text: `${n}週${W[day.dow]}不在辦公室，但 ${lab(d)}排了打掃` }));
    }
    SC.DUTY_NOT_ADJACENT_PAIRS.forEach(([a, b]) => {
        const has = (n, d) => M.days[d].clean.some((g) => g.name === n);
        for (let d = 1; d < M.dim; d++) {
            if ((has(a, d) && has(b, d + 1)) || (has(b, d) && has(a, d + 1))) {
                out.push({ d, kind: "twice", fix: null, text: `${a}、${b}排在相鄰兩天打掃：${lab(d)}、${lab(d + 1)}` });
            }
        }
    });
    return out.sort((a, b) => a.d - b.d);
};

// ── 員工名單：逐段對照 schedule.html load()（排序、兼職入池、部門顯示）──
// empJson = listEmployees 回傳（naming=EID）。回傳 { allEmployees, employees }：
//   allEmployees：值日預排的人員池；employees：排班表上有欄位的人（也是值班預排的候選）。
SC.nextBuildEmployees = (empJson, year, month) => {
    const E = SC.F_EMP;
    const allEmps = Object.entries(empJson || {})
        .filter(([k, v]) => v && typeof v === "object" && !k.startsWith("_"))
        .map(([id, f]) => {
            const name = f[E.NAME] || "";
            return {
                ragicId: id, name, display: name, dept: f[E.DEPT] || "", status: f[E.STATUS] || "",
                hire: f[E.HIRE] || "", hireDate: f[E.HIRE_DATE] || "9999/12/31", birthday: f[E.BIRTHDAY] || "",
            };
        })
        .filter((e) => e.status === "在職" && e.dept !== "經營階層");
    const dutyV2Month = SC.isDutyV2Month(year, month);
    const isDutyPartTime = (e) => dutyV2Month && e.hire === "兼職" && !SC.PARTTIME_DUTY_EXCLUDE.includes(e.name);
    const allEmployees = allEmps
        .filter((e) => e.hire !== "兼職" || isDutyPartTime(e))
        .sort((a, b) => a.dept.localeCompare(b.dept) || a.hireDate.localeCompare(b.hireDate));
    const getDeptOrder = (dept) => {
        if (dept.startsWith("管理部")) return 0;
        if (dept === "設計部") return 1;
        if (dept === "行銷部") return 2;
        if (dept === "租賃部") return 3;
        if (dept === "兼職") return 3.5;
        if (dept === "社宅部") return 4;
        return 5;
    };
    const employees = allEmps
        .filter((e) => SC.isBizHire(e.hire) || e.hire === "正職" || e.name === "韓珊珊" || e.dept === "設計部" || e.dept === "行銷部" || e.name === "張瓊安" || e.dept === "社宅部" || isDutyPartTime(e))
        .map((e) => (isDutyPartTime(e) ? { ...e, dept: "兼職", rawDept: e.dept } : e.name === "韓珊珊" ? { ...e, dept: "管理部/秘書", rawDept: e.dept } : e.name === "張瓊安" ? { ...e, dept: "管理部/特助", rawDept: e.dept } : { ...e, rawDept: e.dept }))
        .sort((a, b) => getDeptOrder(a.dept) - getDeptOrder(b.dept) || a.hireDate.localeCompare(b.hireDate));
    return { allEmployees, employees };
};

// 排班表欄組名稱（只改顯示，內部部門值不變）
SC.NEXT_GROUP_ORDER = ["管理部", "設計部", "行銷部", "租賃部", "租賃部（兼職）", "社宅部（兼職）", "社宅部", "買賣部"];
SC.nextGroupOf = (e) => {
    if (e.dept === "兼職") return e.rawDept === "社宅部" ? "社宅部（兼職）" : "租賃部（兼職）";
    if (e.dept.startsWith("管理部")) return "管理部";
    return e.dept;
};
SC.nextGroups = (employees) => {
    const by = {};
    employees.forEach((e) => { (by[SC.nextGroupOf(e)] ||= []).push(e); });
    const known = SC.NEXT_GROUP_ORDER.filter((g) => by[g]);
    const rest = Object.keys(by).filter((g) => !SC.NEXT_GROUP_ORDER.includes(g));
    return [...known, ...rest].map((g) => ({ label: g, people: by[g] }));
};

// 上月負擔分數要用「實際」：標了「未倒垃圾」的值班，倒垃圾那 1 層不算（等同既有「未值班」的算法）。
// 不改共用的 SC.dutyV2PrevPoints，而是在餵給它之前把新標記換成它認得的舊標記；沒有新標記時輸出完全相同。
SC.nextPrevPointsInput = (raw) => {
    const out = {};
    Object.entries(raw || {}).forEach(([k, v]) => {
        if (v && typeof v === "object" && !k.startsWith("_") && v[SC.F_LEAVE.IS_AUTO] === SC.NEXT_MARK.NO_TRASH) {
            out[k] = { ...v, [SC.F_LEAVE.IS_AUTO]: SC.NEXT_MARK.NO_SHOW };
        } else out[k] = v;
    });
    return out;
};

// ── 預排值日（2026/11 起新制）：對照 schedule.html handleAutoSchedule 的新制分支 ──
// o: { year, month, todayStr, allEmployees, raw（listLeaves 上月＋當月的原始物件）, noRest（{ds:…}）, rand? }
// 回傳 { toDelete:[{id, rec}], creates:[{…Ragic 欄位}], warnings, lockedKept, manualKept, plan }
SC.nextPlanDuty = (o) => {
    const F = SC.F_LEAVE;
    const { year, month, todayStr, allEmployees } = o;
    const noRest = o.noRest || {};
    const recs = SC.nextParse(o.raw);
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;

    // 新人入池／長假免追債：比照同組平均
    const prevStart = new Date(prevYear, prevMonth - 1, 1);
    const veteranNames = [];
    const newNames = [];
    allEmployees.forEach((e) => {
        const p = e.hireDate.split("/");
        const hired = new Date(+p[0], +p[1] - 1, +p[2]);
        if (hired < prevStart) veteranNames.push(e.name); else newNames.push(e.name);
    });
    const prevKey = `${prevYear}/${String(prevMonth).padStart(2, "0")}`;
    const creditNames = allEmployees
        .filter((e) => (SC.LONG_LEAVE_CREDIT?.[e.name] || []).includes(prevKey))
        .map((e) => e.name);
    const avgTargets = [...new Set([...newNames, ...creditNames])];

    // 當月值日分類：手動／鎖定／已排好的系統預排一律保留（2026-11-21 瓊安：排好就不能再換來換去，兼職已收到通知）。
    // 只刪「那天已不在值日池的人」的系統預排：離職、排除名單、人事異動預約生效日起（o.blockedByDate），空出來的格子才重排。
    const inPool = new Set(allEmployees
        .filter((e) => !(e.hire === "兼職" && SC.PARTTIME_DUTY_EXCLUDE.includes(e.name)))
        .map((e) => e.name));
    const vacated = (r) => !inPool.has(r.emp) || !!(o.blockedByDate && o.blockedByDate[r.date] && o.blockedByDate[r.date].has(r.emp));
    const manualByDate = {};
    const toDelete = [];
    let lockedKept = 0;
    let manualKept = 0;
    let assignedKept = 0;
    recs.forEach((r) => {
        if (r.type !== "值日") return;
        const p = r.date.replace(/\//g, "-").split("-");
        if (parseInt(p[0]) !== year || parseInt(p[1]) !== month) return;
        const locked = SC.isDutyLocked(r.date, todayStr);
        if (SC.isTrashDuty(r.note) && r.dept === "系統預排" && r.isAuto !== "No" && r.isAuto !== "未掃" && !locked) {
            toDelete.push({ id: r.id, rec: r });
            return;
        }
        if (SC.isTrashDuty(r.note)) return;
        if (r.isAuto === "No" || r.dept !== "系統預排") {
            const floor = /^(1F|2F|3F|4F)$/.test(r.note) ? r.note : "";
            (manualByDate[r.date] ||= []).push({ empName: r.emp, floor });
            manualKept++;
        } else if (locked) {
            const floor = /^(1F|2F|3F|4F)$/.test(r.note) ? r.note : "";
            (manualByDate[r.date] ||= []).push({ empName: r.emp, floor });
            lockedKept++;
        } else if (vacated(r)) {
            toDelete.push({ id: r.id, rec: r });
        } else {
            const floor = /^(1F|2F|3F|4F)$/.test(r.note) ? r.note : "";
            (manualByDate[r.date] ||= []).push({ empName: r.emp, floor });
            assignedKept++;
        }
    });

    // 值班（只用來盡量避免同人同天又值班又打掃）
    const zhibanByDate = {};
    recs.forEach((r) => { if (r.type === "值班" && SC.nextInMonth(r, year, month)) zhibanByDate[r.date] = r.emp; });

    // 當天不可排：排休／特休／請假／下休／見紅休（已取消的不算）、生日、到職日以前；上休傍晚還在，照常排
    const offByDate = {};
    recs.forEach((r) => {
        if (r.type === "值日" || r.type === "禁休" || r.type === "值班") return;
        if (SC.inForEvening(r.type)) return;
        if (!SC.nextInMonth(r, year, month)) return;
        if (r.type === "見紅休" && r.isAuto === SC.GOV_REST_CANCELLED) return;
        (offByDate[r.date] ||= new Set()).add(r.emp);
    });
    const dim = new Date(year, month, 0).getDate();
    for (let day = 1; day <= dim; day++) {
        const ds = SC.fmtDate(year, month, day);
        allEmployees.forEach((e) => { if (SC.isBirthday(e, month, day)) (offByDate[ds] ||= new Set()).add(e.name); });
        allEmployees.forEach((e) => {
            const h = (e.hireDate || "").split("/").map(Number);
            if (h.length === 3 && h[0] < 9999 && SC._cmpDateStr(ds, SC.fmtDate(h[0], h[1], h[2])) < 0) (offByDate[ds] ||= new Set()).add(e.name);
        });
    }
    // 人事異動預約：這天的身分不在值日池（SC.pcMonthPlan 的 dutyBlocked）
    Object.entries(o.blockedByDate || {}).forEach(([ds, names]) => names.forEach((n) => (offByDate[ds] ||= new Set()).add(n)));

    const plan = SC.planDutyV2({
        year, month, todayStr,
        people: allEmployees.map((e) => ({ name: e.name, hire: e.hire, useAvg: avgTargets.includes(e.name) })),
        offByDate, zhibanByDate, noRest, fixedByDate: manualByDate,
        prevDayCounts: SC.dutyV2PrevPoints(SC.nextPrevPointsInput(o.raw), prevYear, prevMonth),
        rand: o.rand,
    });

    const creates = [];
    Object.entries(plan.duties).forEach(([dateStr, assignments]) => {
        assignments.forEach(({ empName, floor }) => {
            creates.push({
                [F.EMP]: empName, [F.DATE]: dateStr, [F.YEAR]: String(year), [F.MONTH]: String(month),
                [F.TYPE]: "值日", [F.NOTE]: floor, [F.IS_AUTO]: "Yes", [F.DEPT]: "系統預排",
            });
        });
    });
    return { toDelete, creates, warnings: plan.warnings, lockedKept, manualKept, assignedKept, plan };
};

// 值班名單面板列出的人：承攬、普專與租賃部、買賣部正職，社宅部、設計部不列，不值班名單不列
SC.nextZhibanCandidates = (employees) => employees.filter((e) => {
    if (e.dept === "社宅部" || e.dept === "設計部") return false;
    if (SC.ZHIBAN_BLACKLIST && SC.ZHIBAN_BLACKLIST.includes(e.name)) return false;
    return SC.isBizHire(e.hire) || (e.hire === "正職" && (e.dept === "租賃部" || e.dept === "買賣部"));
});

// 值班預排的候選人。poolNames 是珊珊、瓊安在值班名單勾選的結果，有存過就只看它；
// 沒存過（null）照舊規則：承攬或普專、非社宅部／設計部、不在不值班名單、到職滿 90 天（對照 handleAutoZhiban）
SC.nextZhibanEligible = (employees, year, month, poolNames) => {
    if (Array.isArray(poolNames)) {
        return SC.nextZhibanCandidates(employees).filter((e) => poolNames.includes(e.name));
    }
    const schedStart = new Date(year, month - 1, 1);
    return employees.filter((e) => {
        if (!SC.isBizHire(e.hire)) return false;
        if (e.dept === "社宅部") return false;
        if (e.dept === "設計部") return false;
        if (SC.ZHIBAN_BLACKLIST && SC.ZHIBAN_BLACKLIST.includes(e.name)) return false;
        if (!e.hireDate || e.hireDate === "9999/12/31") return false;
        const p = e.hireDate.split("/");
        const hired = new Date(+p[0], +p[1] - 1, +p[2]);
        return (schedStart - hired) / (1000 * 60 * 60 * 24) >= 90;
    });
};

// ── 預排值班：對照 schedule.html handleAutoZhiban ──
// o: { year, month, todayStr, employees, raw（listLeaves 當月以上原始物件）, noRest, only?, poolNames? }
//   only = 'YYYY/MM/DD'：只補這一天（檢查清單「補上」用），不刪任何紀錄，其餘日子當作已定
// 回傳 { error?, toDelete:[{id, rec}], creates, newZhiban }
SC.nextPlanZhiban = (o) => {
    const F = SC.F_LEAVE;
    const { year, month, todayStr, employees } = o;
    const noRest = o.noRest || {};
    const only = o.only || "";
    const recs = SC.nextParse(o.raw).filter((r) => SC.nextInMonth(r, year, month));
    // o.eligible／o.blockedByDate：人事異動預約分段後的候選與「這天的身分不能值班」（SC.pcMonthPlan）
    const eligible = o.eligible || SC.nextZhibanEligible(employees, year, month, o.poolNames);
    const blockedByDate = o.blockedByDate || {};
    if (eligible.length === 0) return { error: "值班名單沒有人，請先到「值班名單」勾選", toDelete: [], creates: [], newZhiban: {} };
    if (only && SC.isDutyLocked(only, todayStr)) return { error: "今天以前的日子已鎖定，不補", toDelete: [], creates: [], newZhiban: {} };
    // 「補上」是照檢查清單按的；頁面沒重整時別人（珊珊／瓊安另一邊）可能已經補過這天，這時再補會變同一天兩人值班
    if (only && recs.some((r) => r.type === "值班" && SC.fmtDate(..._nextYMD(r.date)) === only)) return { error: "這天已經有人值班了，請重新整理頁面。", toDelete: [], creates: [], newZhiban: {} };

    const zCount = {};
    eligible.forEach((e) => { zCount[e.name] = 0; });
    const fixedDay = (ds) => SC.isDutyLocked(ds, todayStr) || (only && ds !== only);

    const toDelete = only ? [] : recs
        .filter((r) => r.type === "值班" && !SC.isDutyLocked(SC.fmtDate(..._nextYMD(r.date)), todayStr))
        .map((r) => ({ id: r.id, rec: r }));

    const zLocked = {};
    recs.forEach((r) => {
        if (r.type !== "值班") return;
        const ds = SC.fmtDate(..._nextYMD(r.date));
        if (!fixedDay(ds)) return;
        zLocked[ds] = { name: r.emp, missed: SC.nextDutyState(r.isAuto) !== "ok" };
    });

    // 當月所有不是值班／值日／禁休的紀錄＝當天不能值班的人（對照舊頁的 leaves 狀態）；上休傍晚還在，可以值班
    const onLeaveByDate = {};
    recs.forEach((r) => {
        if (r.type === "值日" || r.type === "禁休" || r.type === "值班") return;
        if (SC.inForEvening(r.type)) return;
        (onLeaveByDate[r.date] ||= new Set()).add(r.emp);
    });

    const dim = new Date(year, month, 0).getDate();
    const newZhiban = {};
    const zTrash = {};
    const zIsV2 = SC.isDutyV2Month(year, month);
    let lastPick = "";
    for (let day = 1; day <= dim; day++) {
        const dateStr = SC.fmtDate(year, month, day);
        if (fixedDay(dateStr)) {
            const lk = zLocked[dateStr];
            if (lk && lk.name) {
                zCount[lk.name] = (zCount[lk.name] || 0) + 1;
                if (zIsV2 && !lk.missed && SC.isTrashCollectionDay(year, month, day)) zTrash[lk.name] = (zTrash[lk.name] || 0) + 1;
            }
            lastPick = lk ? lk.name : "";
            continue;
        }
        const onLeave = new Set(onLeaveByDate[dateStr] || []);
        if (!noRest[dateStr] && SC.isGovRestDay(year, month, day)) SC.GOV_REST_NAMES.forEach((n) => onLeave.add(n));
        const dowZ = new Date(year, month - 1, day).getDay();
        const weekdayOnly = (e) => (dowZ === 0 || dowZ === 6) && SC.DUTY_WEEKDAY_ONLY_NAMES.includes(e.name);
        const isTrashDayZ = SC.isTrashCollectionDay(year, month, day);
        const sortFn = SC.zhibanCompare(zCount, zTrash, isTrashDayZ, zIsV2);
        const isBirthdayToday = (emp) => SC.isBirthday(emp, month, day);
        const blocked = blockedByDate[dateStr];
        const okToday = eligible.filter((e) => !(blocked && blocked.has(e.name)));
        const cands = okToday.filter((e) => e.name !== lastPick && !onLeave.has(e.name) && !isBirthdayToday(e) && !weekdayOnly(e)).sort(sortFn);
        const pool = cands.length > 0 ? cands : okToday.filter((e) => !onLeave.has(e.name) && !isBirthdayToday(e) && !weekdayOnly(e)).sort(sortFn);
        const final = pool.length > 0 ? pool : okToday.filter((e) => !weekdayOnly(e)).map((e) => ({ name: e.name })).sort(sortFn);
        if (final.length === 0) { lastPick = ""; continue; }
        const chosen = final[0].name;
        zCount[chosen] = (zCount[chosen] || 0) + 1;
        if (zIsV2 && isTrashDayZ) zTrash[chosen] = (zTrash[chosen] || 0) + 1;
        lastPick = chosen;
        newZhiban[dateStr] = chosen;
    }

    const creates = Object.entries(newZhiban).map(([dateStr, empName]) => ({
        [F.EMP]: empName, [F.DATE]: dateStr, [F.YEAR]: String(year), [F.MONTH]: String(month),
        [F.TYPE]: "值班", [F.DEPT]: "系統預排值班",
    }));
    return { toDelete, creates, newZhiban };
};

// ── 預排見紅休（2026-11-25 補回：新版 10/31 上線時漏搬舊版「一鍵預排見紅休」，12 月五位正職紅日全空）──
// 只補空格：明天起的紅日、禁休日除外、到職當天起；那人那天已有任何紀錄（含已取消的見紅休、打掃）就不動，所以重跑不會重複。
SC.nextPlanGovRest = ({ year, month, todayStr, raw, noRest, employees }) => {
    const F = SC.F_LEAVE;
    if (!SC.isPrescheduledRestMonth(year, month)) return { error: "2026 年 8 月以前是舊制，不預排", creates: [], kept: 0, notEmployed: [] };
    const taken = new Set(SC.nextParse(raw).map((r) => r.emp + "|" + r.date));
    const byName = new Map((employees || []).map((e) => [e.name, e]));
    const notEmployed = SC.GOV_REST_NAMES.filter((n) => !byName.has(n));
    const creates = [];
    let kept = 0;
    const dim = new Date(year, month, 0).getDate();
    for (let day = 1; day <= dim; day++) {
        const dateStr = SC.fmtDate(year, month, day);
        if (!SC.isGovRestDay(year, month, day) || noRest[dateStr] || SC.isDutyLocked(dateStr, todayStr)) continue;
        for (const name of SC.GOV_REST_NAMES) {
            const e = byName.get(name);
            if (!e || SC._cmpDateStr(dateStr, e.hireDate || "0000/01/01") < 0) continue;
            if (taken.has(name + "|" + dateStr)) { kept++; continue; }
            creates.push({ [F.EMP]: name, [F.DATE]: dateStr, [F.YEAR]: String(year), [F.MONTH]: String(month), [F.TYPE]: "見紅休", [F.DEPT]: "系統預排見紅休" });
        }
    }
    return { creates, kept, notEmployed };
};

// 檢查清單「補上」打掃：呼叫同一個值日演算法，只取指定那一天的結果（其餘缺的日子不動）
SC.nextPlanFillCleanDay = (o, ds) => {
    const F = SC.F_LEAVE;
    const r = SC.nextPlanDuty(o);
    // 預排是整天重算，當天已排的樓層不能再補一次，只取還缺的樓層
    const taken = new Set(SC.nextParse(o.raw).filter((x) => x.type === "值日" && x.date === ds).map((x) => x.note));
    return { ...r, toDelete: [], creates: r.creates.filter((c) => c[F.DATE] === ds && !taken.has(c[F.NOTE])) };
};

// 員工欄空白的紀錄：畫面對不到人，只能在檢查清單提醒（Ragic 員工帳號連結失效時會整批變這樣）
SC.nextNameless = (raw, year, month) => Object.entries(raw || {})
    .filter(([k, v]) => v && typeof v === "object" && !k.startsWith("_"))
    .map(([id, f]) => ({ id: String(id), emp: f[SC.F_LEAVE.EMP] || "", date: f[SC.F_LEAVE.DATE] || "", type: f[SC.F_LEAVE.TYPE] || "排休" }))
    .filter((r) => !r.emp && r.date && SC.nextInMonth(r, year, month));

// ── 刪除前快照（同 schedule.html exportScheduleSnapshot 的內容格式，方便用同一套步驟還原）──
SC.nextSnapshot = (type, year, month, entries, nowIso) => {
    const F = SC.F_LEAVE;
    return {
        _meta: {
            purpose: "schedule-next.html 一鍵預排：刪除前自動快照",
            type, year, month, exportedAt: nowIso, recordCount: entries.length,
            restoreHint: "逐筆移除 ragicId 欄位後，用 SC.proxyFetch('createLeave', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(record)}) 重建；或優先嘗試 Ragic 網頁版回收桶還原。",
        },
        records: entries.map(({ id, rec }) => ({
            ragicId: id,
            [F.EMP]: rec.emp, [F.DATE]: rec.date, [F.YEAR]: String(year), [F.MONTH]: String(month),
            [F.TYPE]: rec.type, [F.DEPT]: rec.dept, [F.NOTE]: rec.note, [F.IS_AUTO]: rec.isAuto,
        })),
    };
};
