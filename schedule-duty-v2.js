/**
 * 窩的家排班表 — 2026/11 起新制「一鍵預排值日生」排班演算法（純函式，不碰 Ragic / DOM，方便測試與離線試排）
 * 依賴 schedule-common.js（須先載入）。規則見 排班表_規格書.md § 2026-11 新制打掃。
 *
 *  1. 每天打掃整棟 1F–4F。業務、兼職：一個人一天掃整棟（寫 4 筆同人不同樓層的紀錄）。
 *  2. 內勤五人兩人一組：一人 1F+4F、另一人 2F+3F，搭檔與兩層分配每次輪替。內勤六日/國定假日不排。
 *  3. 兼職每月一次，優先排六日（SC.PARTTIME_DUTY_FIRST_DATE 以前不排）；六日不夠的排平日。排除名單 SC.PARTTIME_DUTY_EXCLUDE。
 *  4. 值班與打掃脫鉤；倒垃圾歸值班的人，所以這裡完全不產生清運紀錄。
 *  5. 次數平均：業務每人約 1 次；剩下的平日給內勤組，六人次數差距 ≤ 1。同一人不連續兩天；SC.DUTY_NOT_ADJACENT_PAIRS 的兩人打掃日不相鄰。
 *     2026-12-01 起內勤：內勤日照日曆日期平均分布；選人先擋「本月次數比最少者多 1 以上」、再輪替（最近兩個內勤日排過的先跳過）、
 *     並對「距離此人其他打掃日 < 7 天」加懲罰；同一份內勤日重排多次挑次數最平均、間隔最長的一組。
 *  6. 今天以前（含今天）鎖定、手動紀錄不覆蓋（由呼叫端傳進 fixedByDate，這裡只補空缺）。
 */

SC.dutyV2Kind = (emp) =>
    emp.hire === "兼職" ? "parttime" : (SC.OFFICE_DUTY_NAMES.includes(emp.name) ? "office" : "biz");

// 倒一次垃圾算幾層（2026-10-29 瓊安拍板：算 1 層；理由：罰款 300 > 一層 200，且算 1 層時業務與內勤每月負擔約同為 5.6 層）
SC.DUTY_V2_TRASH_FLOORS = 1;

/**
 * 上月每人「負擔分數」，單位＝層：每掃一層算 1；新制月份值班當天倒垃圾（清潔隊有收的日子、非「未值班」）算 SC.DUTY_V2_TRASH_FLOORS。
 * 未掃不計。舊制月份值班不倒垃圾、不算分；舊制的清運紀錄本身是一筆值日，算 1。
 */
SC.dutyV2PrevPoints = (records, prevYear, prevMonth) => {
    const out = {};
    const v2 = SC.isDutyV2Month(prevYear, prevMonth);
    Object.entries(records)
        .filter(([k, v]) => v && typeof v === "object" && !k.startsWith("_"))
        .forEach(([, f]) => {
            const type = f[SC.F_LEAVE.TYPE] || "";
            const isAuto = f[SC.F_LEAVE.IS_AUTO] || "";
            const date = f[SC.F_LEAVE.DATE] || "";
            const emp = f[SC.F_LEAVE.EMP] || "";
            const p = date.split("/").map(Number);
            if (!date || !emp || p[0] !== prevYear || p[1] !== prevMonth) return;
            if (type === "值日" && isAuto !== "未掃") out[emp] = (out[emp] || 0) + 1;
            else if (type === "值班" && v2 && isAuto !== "未值班" && SC.isTrashCollectionDay(p[0], p[1], p[2]))
                out[emp] = (out[emp] || 0) + SC.DUTY_V2_TRASH_FLOORS;
        });
    return out;
};

/**
 * 值班自動排的排序（新制月份）：先比本月值班次數（月內平均，原規則），同分再看倒垃圾——
 * 有垃圾車的日子讓本月倒垃圾少的人先排；週三/週日（不收）讓倒垃圾多的人先排，把沒垃圾的班留給已經倒比較多的人。
 * 避免有人值班剛好都落在週三/週日、倒垃圾 0 次而「欠層數」（2026-10-29 瓊安提出）。舊制月份只比值班次數。
 */
SC.zhibanCompare = (zCount, trashCount, isTrashDay, isV2) => (a, b) => {
    const dz = (zCount[a.name] || 0) - (zCount[b.name] || 0);
    if (dz !== 0 || !isV2) return dz;
    const dt = (trashCount[a.name] || 0) - (trashCount[b.name] || 0);
    return isTrashDay ? dt : -dt;
};

/**
 * 上月每人「打掃天數」（同人同日多筆算一天；未掃不計；舊制的清運算一次）。
 * 新制一人一天 4 筆，不能直接數筆數。
 */
SC.dutyV2PrevDayCounts = (records, prevYear, prevMonth) => {
    const seen = new Set();
    const out = {};
    Object.entries(records)
        .filter(([k, v]) => v && typeof v === "object" && !k.startsWith("_"))
        .forEach(([, f]) => {
            if ((f[SC.F_LEAVE.TYPE] || "") !== "值日") return;
            if ((f[SC.F_LEAVE.IS_AUTO] || "") === "未掃") return;
            const date = f[SC.F_LEAVE.DATE] || "";
            const emp = f[SC.F_LEAVE.EMP] || "";
            const p = date.split("/").map(Number);
            if (!date || !emp || p[0] !== prevYear || p[1] !== prevMonth) return;
            const key = emp + "|" + date;
            if (seen.has(key)) return;
            seen.add(key);
            out[emp] = (out[emp] || 0) + 1;
        });
    return out;
};

/**
 * @param {Object} o
 * @param {number} o.year, o.month
 * @param {string} o.todayStr          今天 YYYY/MM/DD（<= 今天的日子鎖定不排）
 * @param {Array}  o.people            [{name, hire, useAvg}]  值日人員池（含兼職；useAvg=新人/長假者，上月次數比照平均）
 * @param {Object} o.offByDate         {dateStr: Set(name)} 當天不可排（排休/特休/請假/見紅休/生日…）
 * @param {Object} o.zhibanByDate      {dateStr: name} 值班（只用來「盡量不要同一人當天值班又打掃」）
 * @param {Object} o.noRest            {dateStr: ...} 禁休日（全員打掃，不排）
 * @param {Object} o.fixedByDate       {dateStr: [{empName, floor}]} 已存在、不能動的值日（今天以前鎖定 + 手動）
 * @param {Object} o.prevDayCounts     上月每人負擔分數（層，SC.dutyV2PrevPoints；倒垃圾算 1 層）。只在同組內比較，決定這個月誰先排
 * @param {Function} [o.rand]          亂數（測試可傳固定種子）
 * @returns {{duties:Object, dayKinds:Object, counts:Object, warnings:string[]}}
 */
SC.planDutyV2 = (o) => {
    const { year, month, todayStr } = o;
    // 排除名單的兼職一律不排（即使呼叫端沒先濾掉；辦完離職後從 SC.PARTTIME_DUTY_EXCLUDE 移除即可）
    const people = o.people.filter(p => !(p.hire === "兼職" && SC.PARTTIME_DUTY_EXCLUDE.includes(p.name)));
    const offByDate = o.offByDate || {};
    const zhibanByDate = o.zhibanByDate || {};
    const noRest = o.noRest || {};
    const fixedByDate = o.fixedByDate || {};
    const prevDayCounts = o.prevDayCounts || {};
    const rand = o.rand || Math.random;
    const ALL = SC.FLOORS.slice();
    const warnings = [];

    const dim = new Date(year, month, 0).getDate();
    const dsOf = (d) => SC.fmtDate(year, month, d);
    const dowOf = (d) => new Date(year, month - 1, d).getDay();
    const shuffle = (arr) => arr.map(x => [rand(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const isWeekendDs = (ds) => { const dw = new Date(ds).getDay(); return dw === 0 || dw === 6; };
    const isOff = (name, ds) => !!(offByDate[ds] && offByDate[ds].has(name)) || (SC.DUTY_WEEKDAY_ONLY_NAMES.includes(name) && isWeekendDs(ds)) || SC.isDutyOffWeekday(name, ds);

    const kindOf = {};
    people.forEach(p => { kindOf[p.name] = SC.dutyV2Kind(p); });
    const ofKind = (k) => people.filter(p => kindOf[p.name] === k);

    // ── 已存在（鎖定/手動）的值日：這個月每人已掃幾天、每天誰佔了哪層 ──
    const assignedOn = {}; // ds -> Set(name)（含已存在 + 這次新排，用來擋「連續兩天」）
    const doneDays = {};   // name -> 本月已掃天數
    Object.entries(fixedByDate).forEach(([ds, arr]) => {
        (arr || []).forEach(({ empName }) => {
            if (!empName) return;
            (assignedOn[ds] ||= new Set()).add(empName);
        });
    });
    Object.values(assignedOn).forEach(set => set.forEach(n => { doneDays[n] = (doneDays[n] || 0) + 1; }));
    const done = (n) => doneDays[n] || 0;
    const hasDuty = (name, d) => d >= 1 && d <= dim && !!assignedOn[dsOf(d)] && assignedOn[dsOf(d)].has(name);
    const notAdjacentWith = (name) => SC.DUTY_NOT_ADJACENT_PAIRS.filter(p => p.includes(name)).flat().filter(n => n !== name);
    const adjacent = (name, d) => [d - 1, d + 1].some(x => hasDuty(name, x))
        || notAdjacentWith(name).some(n => [d - 1, d, d + 1].some(x => hasDuty(n, x)));
    const place = (ds, name) => { (assignedOn[ds] ||= new Set()).add(name); };

    // ── 要排的日子：未鎖定、非禁休、還有空樓層 ──
    const planDays = [];
    for (let d = 1; d <= dim; d++) {
        const ds = dsOf(d);
        if (noRest[ds]) continue;
        if (SC.isDutyLocked(ds, todayStr)) continue;
        const fixed = fixedByDate[ds] || [];
        const taken = new Set(fixed.map(x => x.floor).filter(Boolean));
        const remaining = ALL.filter(f => !taken.has(f));
        if (remaining.length === 0) continue;
        const dow = dowOf(d);
        planDays.push({
            d, ds, dow, remaining,
            partial: fixed.length > 0,                              // 當天已有手動排的人：只補空樓層，整包給一位業務
            weekend: dow === 0 || dow === 6,
            officeOk: dow >= 1 && dow <= 5 && !SC.isGovHoliday(ds, false), // 內勤只排平日，國定假日不排
        });
    }

    const result = {};   // ds -> [{empName, floor}]
    const dayKinds = {}; // ds -> "parttime" | "office" | "biz"
    const used = new Set(); // 已被分配的 ds
    const give = (x, name, kind, floors) => {
        (result[x.ds] ||= []).push(...floors.map(f => ({ empName: name, floor: f })));
        dayKinds[x.ds] = kind;
        used.add(x.ds);
        place(x.ds, name);
    };

    // ── 上月基準：新人/長假者比照同組平均；補差最多帶 ±SC.DUTY_CARRY_CAP ──
    const carry = {};
    ["biz", "office", "parttime"].forEach(k => {
        const grp = ofKind(k);
        const base = grp.filter(p => !p.useAvg);
        const avg = base.length ? base.reduce((s, p) => s + (prevDayCounts[p.name] || 0), 0) / base.length : 0;
        grp.forEach(p => {
            const prev = p.useAvg ? avg : (prevDayCounts[p.name] || 0);
            carry[p.name] = Math.max(-SC.DUTY_CARRY_CAP, Math.min(SC.DUTY_CARRY_CAP, prev - avg));
        });
    });
    const CARRY_W = 0.4; // 上月多掃的人這個月略後排；權重 < 1，只在本月次數打平時才決勝負

    // ── Kuhn 配對（人 → 日子，每人最多一天、每天最多一人），盡量讓每個人都有日子 ──
    const matchOnce = (persons, days, feasible) => {
        const owner = {};  // ds -> name
        const tryPerson = (p, seen) => {
            for (const x of days) {
                if (seen.has(x.ds) || !feasible(p, x)) continue;
                seen.add(x.ds);
                if (!owner[x.ds] || tryPerson(persons.find(q => q.name === owner[x.ds]), seen)) {
                    owner[x.ds] = p.name;
                    return true;
                }
            }
            return false;
        };
        persons.forEach(p => tryPerson(p, new Set()));
        return owner;
    };

    // ══ 1. 兼職：每人一次，優先六日 ══
    const firstOk = (x) => SC._cmpDateStr(x.ds, SC.PARTTIME_DUTY_FIRST_DATE) >= 0;
    const parttimers = shuffle(ofKind("parttime").filter(p => done(p.name) === 0));
    if (parttimers.length) {
        const weekdayOnlyHoliday = (p, x) => SC.DUTY_WEEKDAY_ONLY_NAMES.includes(p.name) && SC.isGovHoliday(x.ds, false);
        const ptFeasible = (p, x) => !x.partial && firstOk(x) && !isOff(p.name, x.ds) && !weekdayOnlyHoliday(p, x);
        const wkDays = shuffle(planDays.filter(x => x.weekend));
        const owner = matchOnce(parttimers, wkDays, ptFeasible);
        const placed = new Set();
        wkDays.forEach(x => { if (owner[x.ds]) { give(x, owner[x.ds], "parttime", ALL); placed.add(owner[x.ds]); } });
        // 六日不夠 → 剩下的兼職排平日（盡量平均散開，同天只一人）
        const rest = parttimers.filter(p => !placed.has(p.name));
        const wdDays = planDays.filter(x => !x.weekend && !used.has(x.ds));
        rest.forEach(p => {
            const cand = wdDays.filter(x => !used.has(x.ds) && ptFeasible(p, x));
            if (!cand.length) { warnings.push(`兼職 ${p.name} 找不到可排的日子`); return; }
            // 離已排的兼職日越遠越好（散開）
            const usedD = planDays.filter(x => used.has(x.ds)).map(x => x.d);
            const dist = (x) => usedD.length ? Math.min(...usedD.map(u => Math.abs(u - x.d))) : 99;
            const best = Math.max(...cand.map(dist));
            const pick = shuffle(cand.filter(x => dist(x) === best))[0];
            give(pick, p.name, "parttime", ALL);
        });
    }

    // ══ 2. 決定哪幾天是內勤組、哪幾天是業務 ══
    const bizPeople = ofKind("biz");
    const officePeople = ofKind("office");
    const open = planDays.filter(x => !used.has(x.ds));
    const partialDays = open.filter(x => x.partial);
    const fullOpen = open.filter(x => !x.partial);
    const officeEligible = fullOpen.filter(x => x.officeOk);
    const bizNeed = bizPeople.reduce((s, p) => s + Math.max(0, 1 - done(p.name)), 0);
    let K = Math.max(0, Math.min(fullOpen.length - bizNeed, officeEligible.length));
    if (officePeople.length < 2) K = 0;
    const officeDays = [];
    // 2026-12-01：照日曆日期平均分布（原本照「可排日清單」第幾個取，遇到週末/假日會擠在一起，例如隔 2 天就又一組內勤）
    // 把 K 個內勤日各自的理想日期均分在這個月第一個到最後一個可排日之間，再各取最靠近、尚未被取走的可排日
    const first = officeEligible.length ? officeEligible[0].d : 1, last = officeEligible.length ? officeEligible[officeEligible.length - 1].d : 1;
    const taken = new Set();
    for (let i = 0; i < K; i++) {
        const target = first + (i + 0.5) * (last - first + 1) / K - 0.5;
        const cand = officeEligible.filter(y => !taken.has(y.ds))
            .sort((a, b) => Math.abs(a.d - target) - Math.abs(b.d - target) || a.d - b.d)[0];
        taken.add(cand.ds);
        officeDays.push(cand);
    }
    officeDays.sort((a, b) => a.d - b.d);

    // ══ 3. 內勤組：逐日挑兩人，次數平均、搭檔輪替 ══
    const cnt = {}; officePeople.forEach(p => { cnt[p.name] = done(p.name); });
    const typeCnt = {}; officePeople.forEach(p => { typeCnt[p.name] = { A: 0, B: 0 }; });
    Object.entries(fixedByDate).forEach(([, arr]) => (arr || []).forEach(({ empName, floor }) => {
        if (!typeCnt[empName] || !floor) return;
        if (SC.OFFICE_DUTY_SPLIT.A.includes(floor)) typeCnt[empName].A += 0.5;
        if (SC.OFFICE_DUTY_SPLIT.B.includes(floor)) typeCnt[empName].B += 0.5;
    }));
    const pairCnt = {};
    const pk = (a, b) => [a, b].sort().join("|");
    const fallbackBiz = [];
    const officeLog = []; // 先記下每天的兩人，全部排完後再微調 A/B 分法並寫入
    // 內勤日歷史（含已鎖定/手動排好的內勤日），輪替用：{d, names}，依日期排序
    const officeHist = [];
    { const nameSet = new Set(officePeople.map(p => p.name));
      Object.entries(fixedByDate).forEach(([ds, arr]) => {
          const names = [...new Set((arr || []).map(a => a.empName).filter(n => nameSet.has(n)))];
          const dd = Number(ds.split("/")[2]);
          if (names.length >= 2 && ds.slice(0, 7) === dsOf(1).slice(0, 7)) officeHist.push({ d: dd, names });
      });
      officeHist.sort((a, b) => a.d - b.d); }
    let OFFICE_REST_DAYS = 2; const OFFICE_CAP_GAP = 1, OFFICE_GAP_DAYS = 7, OFFICE_GAP_W = 0.4, OFFICE_TRIES = 30;
    // 剩下的內勤日裡能排的天數越少，同分時越先排（例：DUTY_OFF_WEEKDAYS 的人只剩部分星期能排，不先排就會落後）
    const scarcity = (n, i) => {
        const rest = officeDays.slice(i);
        return rest.filter(y => !isOff(n, y.ds)).length / rest.length;
    };
    let noise = 0.01; // 第一輪幾乎不加亂數（最接近原本的貪心）；之後逐輪加大，讓重排真的長得不一樣
    const runOfficePass = () => {
    officeDays.forEach((x, xi) => {
        const feas = (relax) => officePeople.filter(p => !isOff(p.name, x.ds) && (relax || !adjacent(p.name, x.d)));
        let pool = feas(false);
        if (pool.length < 2) pool = feas(true);
        if (pool.length < 2) { fallbackBiz.push(x); return; }
        // 2026-12-01 ① 本月次數上限：先排除「本月次數已比能排的人裡最少者多 1 以上」的人，湊不到兩人才放寬 → 內勤次數差距 ≤ 1
        { const mn = Math.min(...officePeople.map(p => cnt[p.name])); const capped = pool.filter(p => cnt[p.name] <= mn + OFFICE_CAP_GAP); if (capped.length >= 2) pool = capped; }
        // 2026-12-01 ② 輪替：最近 OFFICE_REST_DAYS 個內勤日排過的人先跳過（六人兩人一組，輪一圈剛好三個內勤日），湊不到兩人才放寬
        { const recent = new Set(officeHist.filter(h => h.d < x.d).sort((a, b) => a.d - b.d).slice(-OFFICE_REST_DAYS).flatMap(h => h.names));
          const rested = pool.filter(p => !recent.has(p.name)); if (rested.length >= 2) pool = rested; }
        // 2026-12-01 ③ 距離此人其他打掃日（前後都算）不到 OFFICE_GAP_DAYS 天的加懲罰，越近越重，盡量不讓同一人同一週掃兩次
        const gapPen = (n) => { let dist = 99; for (let k = 1; k < OFFICE_GAP_DAYS && dist === 99; k++) if (hasDuty(n, x.d - k) || hasDuty(n, x.d + k)) dist = k; return dist < OFFICE_GAP_DAYS ? OFFICE_GAP_W * (OFFICE_GAP_DAYS - dist) : 0; };
        const sc = (n) => cnt[n] + CARRY_W * carry[n] + 0.5 * scarcity(n, xi) + gapPen(n);
        let best = null;
        for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
            const a = pool[i].name, b = pool[j].name;
            const s = sc(a) + sc(b) + 0.3 * (pairCnt[pk(a, b)] || 0) + rand() * noise;
            if (!best || s < best.s) best = { a, b, s };
        }
        const { a, b } = best;
        place(x.ds, a); place(x.ds, b); used.add(x.ds); dayKinds[x.ds] = "office";
        [a, b].forEach(n => { cnt[n]++; });
        pairCnt[pk(a, b)] = (pairCnt[pk(a, b)] || 0) + 1;
        officeHist.push({ d: x.d, names: [a, b] });
        officeLog.push({ x, fa: a, fb: b }); // fa 先暫定掃 1F+4F，下面再微調
    });
    };
    // 2026-12-01 同一份內勤日重排多次（亂數不同），挑「次數差距小、同一人兩次打掃間隔長」的一組；單次貪心遇到曾琬容週一週五不能排之類的限制會落後
    const snapAssigned = () => Object.fromEntries(Object.entries(assignedOn).map(([k, v]) => [k, new Set(v)]));
    const base = { assigned: snapAssigned(), cnt: { ...cnt }, used: new Set(used), dayKinds: { ...dayKinds }, histLen: officeHist.length };
    const restoreBase = () => {
        Object.keys(assignedOn).forEach(k => delete assignedOn[k]);
        Object.entries(base.assigned).forEach(([k, v]) => { assignedOn[k] = new Set(v); });
        Object.keys(cnt).forEach(k => delete cnt[k]); Object.assign(cnt, base.cnt);
        used.clear(); base.used.forEach(v => used.add(v));
        Object.keys(dayKinds).forEach(k => delete dayKinds[k]); Object.assign(dayKinds, base.dayKinds);
        Object.keys(pairCnt).forEach(k => delete pairCnt[k]);
        officeHist.length = base.histLen; officeLog.length = 0; fallbackBiz.length = 0;
    };
    const passScore = () => {
        const c = officePeople.map(p => cnt[p.name]);
        let sc2 = Math.max(0, Math.max(...c) - Math.min(...c) - OFFICE_CAP_GAP) * 1000 + fallbackBiz.length * 500;
        officePeople.forEach(p => {
            const ds = []; for (let q = 1; q <= dim; q++) if (hasDuty(p.name, q)) ds.push(q);
            for (let i = 1; i < ds.length; i++) { const g = ds[i] - ds[i - 1]; if (g < 5) sc2 += 100; if (g < OFFICE_GAP_DAYS) sc2 += 10 + (OFFICE_GAP_DAYS - g); }
        });
        return sc2;
    };
    if (officeDays.length) {
        let bestPass = null;
        for (let t = 0; t < OFFICE_TRIES; t++) {
            restoreBase();
            noise = t === 0 ? 0.01 : 0.2 + 0.8 * rand();
            OFFICE_REST_DAYS = t === 0 ? 2 : Math.floor(rand() * 3); // 輪替跳過幾個內勤日：第一輪 2，之後 0–2 都試（有人週一週五不能排時，硬輪替會讓他落後）
            runOfficePass();
            const v = passScore();
            if (!bestPass || v < bestPass.v) bestPass = { v, assigned: snapAssigned(), cnt: { ...cnt }, used: new Set(used), dayKinds: { ...dayKinds }, log: officeLog.map(e => ({ ...e })), fb: fallbackBiz.slice(), pairs: { ...pairCnt }, histLen: officeHist.length, hist: officeHist.slice() };
            if (v === 0) break;
        }
        restoreBase();
        Object.keys(assignedOn).forEach(k => delete assignedOn[k]);
        Object.entries(bestPass.assigned).forEach(([k, v]) => { assignedOn[k] = new Set(v); });
        Object.assign(cnt, bestPass.cnt); bestPass.used.forEach(v => used.add(v)); Object.assign(dayKinds, bestPass.dayKinds);
        Object.assign(pairCnt, bestPass.pairs);
        officeHist.length = 0; officeHist.push(...bestPass.hist);
        officeLog.push(...bestPass.log); fallbackBiz.push(...bestPass.fb);
    }
    // 兩層分法輪替：反覆嘗試把某天的 A/B 對調，只要「每人 A 組與 B 組次數的落差總和」變小就換
    const imbalance = () => officePeople.reduce((s, p) => s + Math.abs(typeCnt[p.name].A - typeCnt[p.name].B), 0);
    officeLog.forEach(({ fa, fb }) => { typeCnt[fa].A++; typeCnt[fb].B++; });
    // 內勤組日子不多（一個月約 7–10 天）→ 直接窮舉每天對調與否，取落差總和最小的組合。
    // 單步對調的貪心在內勤六人時會卡住（某人 2 次都是同一種分法，要同時換兩天才解得開）。
    const flip = (e) => { typeCnt[e.fa].A--; typeCnt[e.fb].B--; typeCnt[e.fb].A++; typeCnt[e.fa].B++; [e.fa, e.fb] = [e.fb, e.fa]; };
    if (officeLog.length && officeLog.length <= 14) {
        let bestMask = 0, bestVal = imbalance();
        const N = officeLog.length;
        for (let mask = 1; mask < (1 << N); mask++) {
            officeLog.forEach((e, i) => { if (mask >> i & 1) flip(e); });
            const v = imbalance();
            if (v < bestVal) { bestVal = v; bestMask = mask; }
            officeLog.forEach((e, i) => { if (mask >> i & 1) flip(e); });
        }
        officeLog.forEach((e, i) => { if (bestMask >> i & 1) flip(e); });
    }
    for (let pass = 0; pass < 10; pass++) {
        let improved = false;
        for (const e of shuffle(officeLog)) {
            const before = imbalance();
            typeCnt[e.fa].A--; typeCnt[e.fb].B--; typeCnt[e.fb].A++; typeCnt[e.fa].B++;
            if (imbalance() < before) { [e.fa, e.fb] = [e.fb, e.fa]; improved = true; }
            else { typeCnt[e.fb].A--; typeCnt[e.fa].B--; typeCnt[e.fa].A++; typeCnt[e.fb].B++; }
        }
        if (!improved) break;
    }
    officeLog.forEach(({ x, fa, fb }) => {
        (result[x.ds] ||= []).push(...SC.OFFICE_DUTY_SPLIT.A.map(f => ({ empName: fa, floor: f })),
            ...SC.OFFICE_DUTY_SPLIT.B.map(f => ({ empName: fb, floor: f })));
    });

    // ══ 4. 業務：每人整棟一次，其餘（含手動補空樓層的日子）依次數少者補 ══
    const bizDays = [...fullOpen.filter(x => !used.has(x.ds)), ...partialDays];
    const zhibanOf = (ds) => zhibanByDate[ds] || "";
    const bizFeasible = (p, x) => !isOff(p.name, x.ds) && !adjacent(p.name, x.d);
    const needers = bizPeople.filter(p => done(p.name) === 0)
        .sort((a, b) => (carry[a.name] - carry[b.name]) || (rand() - 0.5));
    // 值班的人當天已留晚，盡量不再叫他掃整棟（配對時擋掉，配不到才放寬）
    const matchBiz = (days) => {
        const owner = matchOnce(needers, days, (p, x) => bizFeasible(p, x) && zhibanOf(x.ds) !== p.name);
        // 值班撞日而配不到的人，放寬值班限制再配一輪（剩下的日子）
        const matchedNames = new Set(Object.values(owner));
        const left = needers.filter(p => !matchedNames.has(p.name));
        if (left.length) {
            const free = days.filter(x => !owner[x.ds]);
            Object.assign(owner, matchOnce(left, free, bizFeasible));
        }
        return owner;
    };
    // 配對是同時決定所有人的日子，DUTY_NOT_ADJACENT_PAIRS 擋不到彼此，配完檢查、撞到就換一組亂數重配
    const pairClash = (owner) => {
        const dayOf = {};
        planDays.forEach(x => { if (owner[x.ds]) dayOf[owner[x.ds]] = x.d; });
        return SC.DUTY_NOT_ADJACENT_PAIRS.some(([a, b]) => dayOf[a] && dayOf[b] && Math.abs(dayOf[a] - dayOf[b]) <= 1);
    };
    let orderedDays = [], ownerBiz = {};
    for (let i = 0; i < 50; i++) {
        orderedDays = shuffle(bizDays.filter(x => !x.partial));
        ownerBiz = matchBiz(orderedDays);
        if (!pairClash(ownerBiz)) break;
    }
    if (pairClash(ownerBiz)) warnings.push(`${SC.DUTY_NOT_ADJACENT_PAIRS.map(p => p.join("、")).join("；")} 的打掃日排不開，排在相鄰兩天`);
    orderedDays.forEach(x => { if (ownerBiz[x.ds]) give(x, ownerBiz[x.ds], "biz", x.remaining); });

    // 還沒人的日子（業務比日子少、或有人配不到）→ 逐日挑本月次數少者
    const bizCnt = {}; bizPeople.forEach(p => { bizCnt[p.name] = done(p.name) + (Object.values(ownerBiz).includes(p.name) ? 1 : 0); });
    // 同一天可能同時在 bizDays 與 fallbackBiz（內勤湊不到兩人的日子），先去重；迴圈內再擋一次已排過的日子
    const tailDays = [...new Map([...bizDays, ...fallbackBiz].map(x => [x.ds, x])).values()];
    tailDays.filter(x => !used.has(x.ds)).sort((a, b) => a.d - b.d).forEach(x => {
        if (used.has(x.ds)) return;
        const pick = (relax) => bizPeople
            .filter(p => !isOff(p.name, x.ds) && !(assignedOn[x.ds] && assignedOn[x.ds].has(p.name)) && (relax || !adjacent(p.name, x.d))) // 當天手動排過的人不再重複排
            .map(p => ({ n: p.name, s: bizCnt[p.name] + CARRY_W * carry[p.name] + (zhibanOf(x.ds) === p.name ? 0.2 : 0) + rand() * 0.01 }))
            .sort((a, b) => a.s - b.s)[0];
        const c = pick(false) || pick(true);
        if (!c) { warnings.push(`${x.ds} 沒有人可以排整棟打掃`); return; }
        bizCnt[c.n]++;
        give(x, c.n, "biz", x.remaining);
    });
    const unmet = needers.filter(p => !Object.values(result).some(arr => arr.some(a => a.empName === p.name)));
    unmet.forEach(p => warnings.push(`業務 ${p.name} 這個月沒有排到（可排的日子都被占走或請假）`));

    // ── 統計：每人本月（新排）天數 ──
    const counts = {};
    Object.entries(result).forEach(([ds, arr]) => {
        new Set(arr.map(a => a.empName)).forEach(n => {
            const k = kindOf[n];
            (counts[n] ||= { kind: k, days: 0, floors: 0 }).days++;
        });
        arr.forEach(a => { counts[a.empName].floors++; });
    });
    return { duties: result, dayKinds, counts, warnings };
};
