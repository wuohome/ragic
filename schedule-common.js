/**
 * 窩的家排班表 — 共用常數與資料
 * schedule.html + schedule-view.html 共用此檔
 * 改這裡 = 兩邊同步更新
 */

// ── API 設定 ──
const SC = {
    PROXY_BASE: "https://wuohome-ragic-proxy.wuohome.workers.dev",

    // ── 員工表欄位 ID ──
    F_EMP: {
        NAME: "3000933",
        DISPLAY: "1000848",
        DEPT: "3000937",
        STATUS: "3000945",
        HIRE: "3000955",
        HIRE_DATE: "3000943",
        BIRTHDAY: "3000954",
        FL1: "1002028",
        FL2: "1002029",
        FL3: "1002030",
    },

    // ── 排休/值班表欄位 ID ──
    F_LEAVE: {
        EMP: "1000961",
        DATE: "1000963",
        YEAR: "1000964",
        MONTH: "1000965",
        TYPE: "1002025",
        DEPT: "1002026",
        NOTE: "1000967",
        IS_AUTO: "1000966",
    },

    // ── 見紅休人員（固定姓名清單，2026-08-24 陳勁豪轉租賃部承攬移除、王芳瑜（行銷部）加入；2026-10-29 曾琬容（11/1 到職）加入，到職前不預排；2026-12-23 曾琬容移除，12/11 離職）──
    // 同一份名單還有兩處要一起改：wuohome-ragic-proxy 的 src/index.js、schedule-guard 的 src/core/fallback-constants.js
    GOV_REST_NAMES: ["張瓊安", "沈郁雯", "呂鴻墀", "王芳瑜"],

    // ── 見紅休改制分界（2026-08-24 Joan 拍板）──
    // 此月份（含）起，見紅休從「即時計算、格子不可點」改為「月初一鍵預排成真實紀錄，之後可自由編輯」；
    // 之前的月份維持舊制即時計算＋格子不可點，不補資料、不改行為。
    // 比較用字串排序需同格式 YYYY/MM，呼叫端請用 `${year}/${String(month).padStart(2,"0")}` 組字串再比。
    PRESCHEDULED_REST_START: "2026/09",

    // ── 見紅休「已取消」標記（存在 IS_AUTO 欄位 1000966）──
    // 新制下取消某天見紅休（例如六日去當助教）不刪紀錄，而是標記為已取消。
    // 若直接刪除，「刻意取消」與「還沒預排過」在資料上都是「沒有紀錄」，無法區分，
    // 重跑「一鍵預排休假」時會把取消掉的那天又排回來，造成上班日被誤記為休假。
    GOV_REST_CANCELLED: "見紅休已取消",

    // ── 台灣國定假日（平日放假日，含補假；週末不列）──
    // 名稱沿用 HOLIDAYS_2026，其他頁與 schedule-guard 都讀這個名字；鍵含年份，可放多年。
    // 2027 依人事行政總處 116 年辦公日曆表（全年放假 121 天、無補班），2026-11-25 補。
    HOLIDAYS_2026: {
        "2026/01/01": "元旦",
        "2026/02/16": "除夕",
        "2026/02/17": "春節",
        "2026/02/18": "春節",
        "2026/02/19": "春節",
        "2026/02/20": "春節",
        "2026/02/27": "228",
        "2026/04/03": "兒童節",
        "2026/04/06": "清明",
        "2026/05/01": "勞動節",
        "2026/06/19": "端午",
        "2026/09/25": "中秋",
        "2026/09/28": "教師節",
        "2026/10/09": "國慶",
        "2026/10/26": "光復節",
        "2026/12/25": "行憲",
        "2027/01/01": "元旦",
        "2027/02/04": "小年夜",
        "2027/02/05": "除夕",
        "2027/02/08": "春節",
        "2027/02/09": "春節",
        "2027/02/10": "春節",
        "2027/03/01": "228",
        "2027/04/05": "清明",
        "2027/04/06": "兒童節",
        "2027/04/30": "勞動節",
        "2027/06/09": "端午",
        "2027/09/15": "中秋",
        "2027/09/28": "教師節",
        "2027/10/11": "國慶",
        "2027/10/25": "光復節",
        "2027/12/24": "行憲",
        "2027/12/31": "元旦",
    },

    // ── 部門顏色 ──
    DEPT_COLORS: {
        "管理部/秘書": "#8b5cf6",
        "管理部/特助": "#8b5cf6",
        "設計部": "#10b981",
        "行銷部": "#ec4899",
        "租賃部": "#f97316",
        "社宅部": "#0ea5e9",
    },

    // ── 部門排序 ──
    DEPT_ORDER: {
        "管理部/秘書": 0,
        "管理部/特助": 1,
        "設計部": 2,
        "行銷部": 3,
        "租賃部": 4,
        "社宅部": 5,
    },

    // ── 樓層設定 ──
    FLOORS: ["1F", "2F", "3F", "4F"],
    FLOOR_COLORS: { "1F": "#3b82f6", "2F": "#8b5cf6", "3F": "#0891b2", "4F": "#ea580c" },

    // ── 清運值日關鍵字（備註含任一即為清運值日，不佔樓層格）──
    // 與 n8n 點名判斷關鍵字保持一致，異動需同步兩邊
    TRASH_DUTY_KEYWORDS: ["清運", "垃圾", "全棟", "全樓", "倒垃圾"],

    // ── 清運值日自動預排新寫入的備註文字（2026-08-02 新增，Joan 拍板）──
    // 沿用既有人工排班的措辭「全棟垃圾清運」，確保寫入後 SC.isTrashDuty() 判定為 true
    TRASH_DUTY_NOTE_DEFAULT: "全棟垃圾清運",

    // ── 清運免排名單（2026-10 起生效，2026-09-10 Joan 拍板）──
    // 理由：垃圾要留到 20:00 才丟，這五位內勤 19:00 前就下班，排了也倒不了。
    // 這是「固定姓名清單」不是部門判斷，也**不是**見紅休名單（GOV_REST_NAMES）——
    // 兩者剛好有四人重疊純屬巧合，見紅休管的是週末/國定假日休假，本清單管的是清運時段，
    // 概念與生效條件都不同，不可互相引用或合併，人員異動一律各自逐一決定。
    // 韓珊珊是排班制、不在見紅休名單，但同樣 19:00 前下班，故列入本清單。
    // 只影響「清運」（🗑️），不影響樓層值日、值班、休假。
    TRASH_DUTY_EXEMPT_NAMES: ["張瓊安", "韓珊珊", "沈郁雯", "呂鴻墀", "王芳瑜"],

    // 清運免排制生效起始年月（YYYY/MM，字串比較，跨年正確）。此月起自動預排不再排到上列五人。
    TRASH_EXEMPT_START: "2026/10",

    // ── 夫妻同排 ──
    COUPLES: [["張忠豪", "蕭頤臻"]],
    // 2026/11 新制：這些人的打掃日不排在同一天或相鄰兩天（瓊安 2026-10-31）
    DUTY_NOT_ADJACENT_PAIRS: [["張忠豪", "蕭頤臻"]],
    // 打掃、值班不排六日的人（兼職在名單上時，國定假日也不排）
    // 白欣宜：2026-11-27 瓊安「白欣宜轉兼職 但她只能平日來打掃」
    DUTY_WEEKDAY_ONLY_NAMES: ["蕭頤臻", "白欣宜"],
    // 固定某幾個星期幾不在辦公室、不排打掃的人（0=週日…6=週六）
    // 格式 { "姓名": [1, 5] }。目前沒有人（曾琬容 2026-11-27 加入，12/11 離職，12-23 移除）
    DUTY_OFF_WEEKDAYS: {},
    // 上面那幾天人在哪裡（班表上標給大家看；2026-11-27 瓊安「我覺得要 因為大家會問」）
    // 格式 { "姓名": "地點" }，沒填就顯示「外面」
    DUTY_OFF_WHERE: {},

    // ── 不值班名單（滿 3 個月但 Joan 判斷尚不適合值班的人）──
    // 加人：直接在陣列加姓名字串。移除：刪掉該字串即可。
    ZHIBAN_BLACKLIST: ["謝佳芬"],

    // ── 長假免追債（整月請假者，該月比照新人給平均次數，回歸後不欠不還）──
    // 格式 { "姓名": ["YYYY/MM", ...] }。列在某月的人，隔月自動排值日時起始次數 = 老員工平均，
    // 不會因該月請假次數掛 0 而被追債排爆。假結束把該月移除即可（不移除也只影響那一個月）。
    LONG_LEAVE_CREDIT: { "謝佳芬": ["2026/07"] },

    // ── 值日平均（2026-10-08 瓊安：「不管內勤業務都應該平均」）──
    // 上月比平均多/少的次數，最多帶幾次進這個月（避免一口氣補掃太多；10 月真實資料試算 1 最平均）
    DUTY_CARRY_CAP: 1,
    // 同一週已經排過的人再排的加權（原本 5 等於一週最多一次，內勤只能排平日就永遠排不滿）
    DUTY_SAME_WEEK_PENALTY: 1,

    // ══ 2026-11 新制打掃（Joan 2026-10-29 定案；規則見 排班表_規格書 § 2026-11 新制）══
    // 此月份（含）起：每天打掃整棟 1F–4F（4F 每天）、業務/兼職一人掃整棟、內勤兩人一組（1F+4F／2F+3F）、
    // 值班的人倒垃圾（不再另排清運）、兼職每月一次排六日。之前的月份行為完全不變。YYYY/MM 字串比較。
    DUTY_V2_START: "2026/11",
    // 內勤（新制「兩人一組分掃」的對象）。與 TRASH_DUTY_EXEMPT_NAMES / GOV_REST_NAMES 是三份各自獨立的名單，
    // 剛好人員重疊但用途不同，人員異動各自逐一決定，不可互相引用。
    // 2026-10-29 加曾琬容（11/1 到職），2026-12-11 移除
    OFFICE_DUTY_NAMES: ["張瓊安", "韓珊珊", "沈郁雯", "呂鴻墀", "王芳瑜"],
    // 在職但完全不排打掃的人（不分聘雇類別；人還在 Ragic 在職、只是不進辦公室）。辦完離職後從這裡移除。
    // 目前沒有人（曾琬容 2026-12-11 加入，同日離職，12-23 移除）
    NO_DUTY_NAMES: [],
    // 內勤兩人一組的樓層分法：一人 A 組、另一人 B 組，每次輪替
    OFFICE_DUTY_SPLIT: { A: ["1F", "4F"], B: ["2F", "3F"] },
    // 兼職排除名單（Joan 2026-10-29 決定剔除，但 Ragic 上仍是在職兼職、離職手續未辦）。辦完離職後可從這裡移除。
    // 曾正煌（Jerry）2026-10-29 表示要打掃就離職 → 依計劃規則 15「自然淘汰」先不排。
    PARTTIME_DUTY_EXCLUDE: ["高晶晶", "謝佳芬", "曾正煌"],
    // 兼職最早起排日（通知期，Joan 2026-10-29：給大家時間調整，11 月第一個週末不排兼職）。
    // 這天以前（不含）不排兼職；改排業務。換月份/調整通知期只改這個字串（YYYY/MM/DD）。
    PARTTIME_DUTY_FIRST_DATE: "2026/11/07",

    // ── 星期 ──
    DAYS_TW: ["日", "一", "二", "三", "四", "五", "六"],
};

// ── 工具函式 ──
// 排班上算「業務」（輪值班、進工作日誌看板）的聘雇類別。普專＝有底薪的業務（僱傭制），排班當承攬，
// 但薪資面是勞工：公基金代扣只看 "承攬"（schedule-fund-core.js），不要改用這個（2026-11-26 瓊安拍板）。
SC.BIZ_HIRES = ["承攬", "普專"];
SC.isBizHire = (hire) => SC.BIZ_HIRES.includes(hire);
SC.fmtDate = (y, m, d) => `${y}/${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}`;
SC.getHolidayName = (y, m, d) => SC.HOLIDAYS_2026[SC.fmtDate(y, m, d)] || "";
SC.isGovHoliday = (dateStr, isWeekend) => isWeekend || dateStr in SC.HOLIDAYS_2026;
SC.isDutyOffWeekday = (name, dateStr) => (SC.DUTY_OFF_WEEKDAYS[name] || []).includes(new Date(dateStr.replace(/\//g, "-") + "T00:00:00").getDay());
SC.offsiteWhere = (name, dateStr) => SC.isDutyOffWeekday(name, dateStr) ? (SC.DUTY_OFF_WHERE[name] || "外面") : "";
SC.isOpenPeriod = () => new Date().getDate() >= 20;
// 同仁自己排休（瓊安 2026-10-31）：下個月起都能提前排，到當月最後一天都能改；月份一開始就鎖定，只有珊珊能改
SC.isRestMonthOpen = (year, month, now = new Date()) =>
    year * 12 + month > now.getFullYear() * 12 + now.getMonth() + 1;

// ── 見紅休判斷（集中版，2026-07-26 三度誤排事故根治）──
// 本函式只判斷「該日是否為見紅休適用日」與「某人在該日是否見紅休」，
// 不含「禁休」覆蓋（禁休會強制全員上班，覆蓋見紅休）；禁休狀態由呼叫端各自的
// noRest[dateStr] 檢查後再 && 起來，因為 noRest 是各頁面自己 load 的 runtime 狀態，
// 不適合塞進這個純日期計算的共用函式。
// schedule.html（自動排班／手動點格）與 schedule-view.html（個人排休）皆改用這兩個函式，
// 取代原本三處各自重算「週末/國定假日 + 名單命中」的重複邏輯。
SC.isGovRestDay = (year, month, day) => {
    const dow = new Date(year, month - 1, day).getDay();
    return SC.isGovHoliday(SC.fmtDate(year, month, day), dow === 0 || dow === 6);
};
SC.isGovRestFor = (name, year, month, day) => SC.GOV_REST_NAMES.includes(name) && SC.isGovRestDay(year, month, day);

// ── 見紅休新舊制分界判斷（2026-08-24 新增）──
// true = 該年月已適用「預排成真實紀錄」新制（PRESCHEDULED_REST_START 起）；
// false = 該年月維持舊制「即時計算＋格子不可點」。
// schedule.html 與 schedule-view.html 皆呼叫本函式決定要走哪條分支，不要各自重算字串比較。
SC.isPrescheduledRestMonth = (year, month) =>
    `${year}/${String(month).padStart(2, "0")}` >= SC.PRESCHEDULED_REST_START;

// ── 月休上限：當月有三節（春節/端午/中秋）→ 9 天，否則 8 天 ──
SC.MAJOR_FESTIVAL_NAMES = ["春節", "除夕", "端午", "中秋"];
SC.monthLeaveLimit = (year, month) => {
    const prefix = `${year}/${String(month).padStart(2, "0")}/`;
    const hasFest = Object.entries(SC.HOLIDAYS_2026).some(([date, name]) =>
        date.startsWith(prefix) && SC.MAJOR_FESTIVAL_NAMES.some(f => name.includes(f))
    );
    return hasFest ? 9 : 8;
};

// ── 休假類型表（2026-11-20 加半天假）──
// days：算幾天休假；evening：傍晚在不在公司。值日、值班、清運都在傍晚，
// 所以上休（上午休、下午上班）當天照常可排，下休跟排休一樣不能排。
SC.LEAVE_KINDS = Object.freeze({
    "排休": { days: 1, evening: false },
    "特休": { days: 1, evening: false },
    "請假": { days: 1, evening: false },
    "見紅休": { days: 1, evening: false },
    "上休": { days: 0.5, evening: true },
    "下休": { days: 0.5, evening: false },
    "春節連假": { days: 0, evening: false }, // 全店連假（不區分彼此）：不計入月休額度、當天不排值班與打掃
    "公休": { days: 0, evening: false },     // 舊稱相容
});
SC.CLOSED_REST_TYPES = Object.freeze(["春節連假", "公休"]);
SC.isClosedRestType = (type) => SC.CLOSED_REST_TYPES.includes(type);
SC.HALF_REST_TYPES = Object.freeze(["上休", "下休"]);
// 半天假（上休／下休）僅限張瓊安排定（2026-12-31 瓊安拍板；與 Worker 端 HALF_REST_ALLOWED_NAMES 同步）
SC.HALF_REST_ALLOWED_NAMES = Object.freeze(["張瓊安"]);
SC.canScheduleHalfRest = (viewer) => !!(viewer && SC.HALF_REST_ALLOWED_NAMES.includes(viewer.name));
// 「排休」那一組：點格子依序切換 排休 → 上休 → 下休 → 上班（未開放半天假時只切 排休 ↔ 上班；既有的上休／下休點一下直接取消）
SC.REST_CYCLE = Object.freeze(["排休", "上休", "下休"]);
SC.nextRestKind = (cur, busy, allowHalf = false) => {
    const start = SC.REST_CYCLE.indexOf(cur);
    for (let j = start + 1; j < SC.REST_CYCLE.length; j++) {
        const k = SC.REST_CYCLE[j];
        if (!allowHalf && SC.HALF_REST_TYPES.includes(k)) continue;
        if (!busy || SC.inForEvening(k)) return k;
    }
    return "";
};
SC.leaveDays = (type) => (SC.LEAVE_KINDS[type] ? SC.LEAVE_KINDS[type].days : 0);
// 只有上休傍晚還在；其他休假類型（含表外的舊值）都當作那天傍晚不在，維持原本行為
SC.inForEvening = (type) => !!(SC.LEAVE_KINDS[type] && SC.LEAVE_KINDS[type].evening);
SC.HALF_REST_LABEL = Object.freeze({ "上休": "上午休", "下休": "下午休" });

// ── 日期範圍 query params（listLeaves 用）──
SC.leaveQuery = (fromY, fromM, toY, toM) => {
    const from = `${fromY}/${String(fromM).padStart(2, "0")}/01`;
    const lastDay = new Date(toY, toM, 0).getDate();
    const to = `${toY}/${String(toM).padStart(2, "0")}/${String(lastDay).padStart(2, "0")}`;
    return `?dateFrom=${encodeURIComponent(from)}&dateTo=${encodeURIComponent(to)}`;
};

// ── Worker proxy 呼叫（GET/POST/DELETE 統一入口）──
// Worker 回傳 envelope：成功 {ok:true, ...data} 或 {ok:true, ragicId:...} 或 data object
// 失敗 4xx {error:"..."} — worker 已內建 detectUpstreamFailure，前端直接信任 HTTP status
// 頁面有載 js/staff-gate.js 就經 StaffGate 帶同仁登入（2026-11-20 起排休新增／改／刪要登入，
// listEmployees 的生日也只給登入者）；沒載的頁（公平性儀表板）照舊匿名讀名單與排休。
SC.proxyFetch = async (action, opts = {}, retries = 3) => {
    const url = `${SC.PROXY_BASE}/${action}`;
    const gate = window.StaffGate;
    if (gate) gate.init(SC.PROXY_BASE);
    for (let i = 0; i < retries; i++) {
        const res = await (gate ? gate.fetch('/' + action, opts) : fetch(url, opts));
        if (res.status === 403 && i < retries - 1) {
            await new Promise(r => setTimeout(r, 1000 * (i + 1)));
            continue;
        }
        if (!res.ok) {
            let msg = `Proxy ${res.status}`;
            try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
            throw new Error(msg);
        }
        return res.json();
    }
};

// ── 生日判斷 ──
SC.isBirthday = (emp, month, day) => {
    if (!emp.birthday) return false;
    const bp = emp.birthday.split("/");
    return parseInt(bp[1]) === month && parseInt(bp[2]) === day;
};

// ── 清運值日判斷（值日紀錄的備註含清運關鍵字 → 視為清運值日）──
SC.isTrashDuty = (note) => SC.TRASH_DUTY_KEYWORDS.some(kw => (note || "").includes(kw));

// ── 新制打掃月份判斷（2026/11 起）──
SC.isDutyV2Month = (year, month) => `${year}/${String(month).padStart(2, "0")}` >= SC.DUTY_V2_START;

// ── 每日應排樓層：舊制 1F/2F/3F 每天、4F 只在週五；2026/11 起整棟 1F–4F 每天 ──
SC.expectedDutyFloors = (year, month, day) => {
    if (SC.isDutyV2Month(year, month)) return ["1F", "3F", "2F", "4F"];
    const isFriday = new Date(year, month - 1, day).getDay() === 5;
    return isFriday ? ["1F", "3F", "2F", "4F"] : ["1F", "3F", "2F"];
};

// ── 清運值日是否可排（2026-08-02 新增，Joan 拍板）：三重清潔隊週三、週日不收垃圾，不排 ──
SC.isTrashCollectionDay = (year, month, day) => {
    const dow = new Date(year, month - 1, day).getDay();
    return dow !== 0 && dow !== 3; // 0=日, 3=三
};

// ── 清運免排判斷（2026-10 起生效，2026-09-10 Joan 拍板）──
// true = 該人在該年月不應被排清運值日（內勤 19:00 前下班、垃圾 20:00 才丟）。
// 2026/09 及以前一律回 false，維持舊行為、不動歷史資料。
// 只給「清運」用；樓層值日／值班／休假不得呼叫本函式。
SC.isTrashExemptFor = (name, year, month) =>
    `${year}/${String(month).padStart(2, "0")}` >= SC.TRASH_EXEMPT_START
    && SC.TRASH_DUTY_EXEMPT_NAMES.includes(name);

// ══════════════════════════════════════════════════════════════
// 公平帳 / 追債制度 v2（2026-07-03 實作）
// 設計依據：排班表_規格書.md §「公平帳 / 追債制度（v2 設計原則）」
// 三本帳：樓層打掃帳／清運帳／值班帳，各自算 expected / actual / debt
// 全部 runtime 從 ragicforms4/2 即時計算，不寫回 Ragic（沿用 fcHist 既有風格）
// ══════════════════════════════════════════════════════════════

// ── 新人保護分級門檻（天數，未跟 Joan 最終確認，先用規格書預設值）──
// ponytail-debt: 這三個數字是規格書「例如」用語給的預設值，非 Joan 拍板值；
// 之後 Joan 確認正式門檐 → 只改這三個常數，其他程式碼不用動
SC.NEWBIE_PROTECTION = {
    NO_SCHEDULE_DAYS: 14,   // 到職 < 14 天：不排、不累積 expected
    HALF_WEIGHT_DAYS: 30,   // 到職 15-30 天：expected 半權重
    // 到職 31 天(HALF_WEIGHT_DAYS+1) 起：正常權重 1
};

// ── 制度分水嶺：2026/07/01 環境維護新制生效日 ──
SC.FAIRNESS_CUTOVER_DATE = "2026/07/01";
// 樓層公平帳歷史起算日（與既有 fcHist 起算點一致，見 schedule.html load()）
SC.FAIRNESS_HIST_START = "2026/03/30";

// ── 環境清潔費金額（7/1 後新制，僅顯示計算用，不接真實扣款）──
// FLOOR_DUTY 是「每層」金額：新制一人掃整棟 = 4 筆樓層紀錄，整棟沒掃 4×200=800、內勤兩層沒掃 400，不需另外乘算
SC.CLEANING_FEE = { FLOOR_DUTY: 200, TRASH_DUTY: 300 };

// 兩日期字串（YYYY/MM/DD）比較，a < b 回傳負值
SC._cmpDateStr = (a, b) => a.replace(/\//g, "") .localeCompare(b.replace(/\//g, ""));

// 今天（本機時間）YYYY/MM/DD
SC.todayStr = () => {
    const t = new Date();
    return `${t.getFullYear()}/${String(t.getMonth() + 1).padStart(2, "0")}/${String(t.getDate()).padStart(2, "0")}`;
};

// ── 一鍵預排值日生「過去鎖定」（2026-10-06 Joan：已經過了的時間全部鎖定，不然對已經打掃過的人不公平）──
// 今天以前（含今天，當天的人早上已收到點名通知）的系統預排值日不刪、不重排、不新增；只鎖按鈕，手動點格照舊可改
SC.isDutyLocked = (dateStr, todayStr) => SC._cmpDateStr(dateStr, todayStr) <= 0;

// 到職天數（依「當天」計算，dateStr / hireDateStr 皆為 YYYY/MM/DD）
SC._daysSinceHire = (dateStr, hireDateStr) => {
    if (!hireDateStr || hireDateStr === "9999/12/31") return 9999; // 無到職日視為老員工
    const d = new Date(dateStr.replace(/\//g, "-"));
    const h = new Date(hireDateStr.replace(/\//g, "-"));
    return Math.floor((d - h) / 86400000);
};

// 新人保護權重：< NO_SCHEDULE_DAYS 回 0（不累積）；15-30 回 0.5；31+ 回 1
SC.newbieWeight = (dateStr, hireDateStr) => {
    const days = SC._daysSinceHire(dateStr, hireDateStr);
    if (days < SC.NEWBIE_PROTECTION.NO_SCHEDULE_DAYS) return 0;
    if (days <= SC.NEWBIE_PROTECTION.HALF_WEIGHT_DAYS) return 0.5;
    return 1;
};

// 產生日期字串陣列 [fromDateStr, toDateStr]（含頭尾，YYYY/MM/DD）
SC.dateRangeArray = (fromDateStr, toDateStr) => {
    const out = [];
    const from = new Date(fromDateStr.replace(/\//g, "-"));
    const to = new Date(toDateStr.replace(/\//g, "-"));
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
        out.push(SC.fmtDate(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    }
    return out;
};

/**
 * 計算三本公平帳（樓層 / 清運 / 值班），依 7/1 分水嶺拆兩段累計。
 *
 * @param {Array} employees - [{name, dept, hire, hireDate, status}], 在職名單
 * @param {Object} leaveRecords - ragicforms4/2 GET 回傳的 raw object（key=ragicId）
 * @param {string} todayStr - YYYY/MM/DD，計算截止日（含當天）
 * @returns {Object} { [empName]: { floor: {expected,actual,debt}, trash: {...}, zhiban: {...} } }
 *          每帳再拆 { pre701, post701 } 兩段
 */
SC.computeFairnessLedger = (employees, leaveRecords, todayStr) => {
    const empByName = {};
    employees.forEach(e => { empByName[e.name] = e; });

    const mkAcct = () => ({
        pre701: { expected: 0, actual: 0 },
        post701: { expected: 0, actual: 0 },
    });
    const ledger = {};
    employees.forEach(e => {
        ledger[e.name] = { floor: mkAcct(), trash: mkAcct(), zhiban: mkAcct() };
    });

    // ── 逐日建立「當天可排人員池」與 expected 分攤 ──
    const days = SC.dateRangeArray(SC.FAIRNESS_HIST_START, todayStr);

    // 先把 leave records 依日期分組，方便查當天誰請假/排休/見紅休
    const byDate = {}; // byDate[dateStr] = [{empName, type, isAuto, note}]
    Object.entries(leaveRecords)
        .filter(([k, v]) => typeof v === "object" && !k.startsWith("_"))
        .forEach(([id, f]) => {
            const date = f[SC.F_LEAVE.DATE] || "";
            if (!date) return;
            if (!byDate[date]) byDate[date] = [];
            byDate[date].push({
                ragicId: id,
                empName: f[SC.F_LEAVE.EMP] || "",
                type: f[SC.F_LEAVE.TYPE] || "",
                isAuto: f[SC.F_LEAVE.IS_AUTO] || "",
                note: f[SC.F_LEAVE.NOTE] || "",
            });
        });

    const OFF_TYPES = new Set(["排休", "特休", "請假", "下休", "禁休", "春節連假", "公休"]);

    days.forEach(dateStr => {
        const parts = dateStr.split("/").map(Number);
        const [y, m, d] = parts;
        const dow = new Date(y, m - 1, d).getDay();
        const isWeekend = dow === 0 || dow === 6;
        const isHoliday = SC.isGovHoliday(dateStr, isWeekend);
        const period = SC._cmpDateStr(dateStr, SC.FAIRNESS_CUTOVER_DATE) < 0 ? "pre701" : "post701";
        const dayRecs = byDate[dateStr] || [];
        // 全店連假／公休：不計算樓層／清運／值班的應攤 expected，避免全員憑空欠帳
        if (dayRecs.some(r => SC.isClosedRestType(r.type))) return;
        const noRestToday = dayRecs.some(r => r.type === "禁休");

        // 當天不可排原因：請假/排休/特休（不含值班/值日 type，那些不算「不可排」）
        const offToday = new Set(
            dayRecs.filter(r => OFF_TYPES.has(r.type) && r.type !== "禁休").map(r => r.empName)
        );

        // ── 樓層帳 ──
        const floorsToday = SC.expectedDutyFloors(y, m, d);
        // 可排池：在職員工（樓層打掃全員池，含社宅部）扣除請假/排休/特休，且新人保護未到「不排」門檻
        const floorPool = employees.filter(e => {
            if (offToday.has(e.name)) return false;
            if (!noRestToday && SC.GOV_REST_NAMES.includes(e.name) && isHoliday) return false;
            const w = SC.newbieWeight(dateStr, e.hireDate);
            return w > 0;
        });
        if (floorPool.length > 0) {
            const perSlotExpected = floorsToday.length / floorPool.length;
            floorPool.forEach(e => {
                const w = SC.newbieWeight(dateStr, e.hireDate);
                ledger[e.name].floor[period].expected += perSlotExpected * w;
            });
        }
        // actual：當天實際完成的樓層值日（非清運）
        // 「是否計入8天」欄位（1000966）語意＝排班來源，不是完成狀態：
        //   Yes = 系統自動排、No = 手動變更（人工排/換班）——兩者都是「真的排了、真的做了」
        //   只有寫入 "未掃"（值日）/ "未值班"（值班）這個特殊字串才代表「排了但沒做」
        // 排除條件對齊既有 schedule-view.html loadEmployees/上月統計口徑（`isAuto !== '未掃'` 才計入 duty++），
        // 不可誤把 "No" 當未完成排除，那是手動變更的正常紀錄（查證見踩坑速查）
        dayRecs.forEach(r => {
            if (r.type !== "值日") return;
            if (SC.isTrashDuty(r.note)) return; // 清運另計
            if (!/^(1F|2F|3F|4F)$/.test(r.note)) return;
            if (r.isAuto === "未掃") return;
            if (!ledger[r.empName]) return;
            ledger[r.empName].floor[period].actual += 1;
        });

        // ── 清運帳（避開週三/週日）──
        const dowForTrash = dow; // 0=日, 3=三
        // 2026/11 起清運不再另排（值班的人倒垃圾），清運帳不累積 expected，避免憑空產生欠帳
        if (dowForTrash !== 0 && dowForTrash !== 3 && !SC.isDutyV2Month(y, m)) {
            const trashPool = employees.filter(e => {
                if (offToday.has(e.name)) return false;
                if (!noRestToday && SC.GOV_REST_NAMES.includes(e.name) && isHoliday) return false;
                const w = SC.newbieWeight(dateStr, e.hireDate);
                return w > 0;
            });
            if (trashPool.length > 0) {
                const perSlotExpected = 1 / trashPool.length;
                trashPool.forEach(e => {
                    const w = SC.newbieWeight(dateStr, e.hireDate);
                    ledger[e.name].trash[period].expected += perSlotExpected * w;
                });
            }
        }
        dayRecs.forEach(r => {
            if (r.type !== "值日") return;
            if (!SC.isTrashDuty(r.note)) return;
            if (r.isAuto === "未掃") return; // No=手動變更仍算完成，理由同上方樓層帳註解
            if (!ledger[r.empName]) return;
            ledger[r.empName].trash[period].actual += 1;
        });

        // ── 值班帳（只有承攬、普專，排除黑名單/社宅部/設計部）──
        const zhibanPool = employees.filter(e => {
            if (!SC.isBizHire(e.hire)) return false;
            if (e.dept === "社宅部" || e.dept === "設計部") return false;
            if (SC.ZHIBAN_BLACKLIST && SC.ZHIBAN_BLACKLIST.includes(e.name)) return false;
            if (offToday.has(e.name)) return false;
            const w = SC.newbieWeight(dateStr, e.hireDate);
            return w > 0;
        });
        if (zhibanPool.length > 0) {
            const perSlotExpected = 1 / zhibanPool.length;
            zhibanPool.forEach(e => {
                const w = SC.newbieWeight(dateStr, e.hireDate);
                ledger[e.name].zhiban[period].expected += perSlotExpected * w;
            });
        }
        dayRecs.forEach(r => {
            if (r.type !== "值班") return;
            if (r.isAuto === "未值班") return; // No=手動變更仍算完成，理由同上方樓層帳註解
            if (!ledger[r.empName]) return;
            ledger[r.empName].zhiban[period].actual += 1;
        });
    });

    // ── debt = expected - actual（四捨五入到小數 1 位，避免浮點數雜訊）──
    const round1 = n => Math.round(n * 10) / 10;
    Object.values(ledger).forEach(acct => {
        ["floor", "trash", "zhiban"].forEach(book => {
            ["pre701", "post701"].forEach(period => {
                const a = acct[book][period];
                a.expected = round1(a.expected);
                a.actual = round1(a.actual);
                a.debt = round1(a.expected - a.actual);
            });
        });
    });

    return ledger;
};

// ── 未完成筆數（7/1 後）：樓層未掃 + 清運未掃，供環境清潔費「顯示」計算用 ──
// 只回傳筆數與試算金額，不做任何扣款/通知動作（規格書明確要求先不接金流）
SC.computeCleaningFeePreview = (leaveRecords, todayStr) => {
    const out = {}; // out[empName] = { floorMissed, trashMissed, feeTotal }
    Object.entries(leaveRecords)
        .filter(([k, v]) => typeof v === "object" && !k.startsWith("_"))
        .forEach(([id, f]) => {
            const date = f[SC.F_LEAVE.DATE] || "";
            const type = f[SC.F_LEAVE.TYPE] || "";
            const isAuto = f[SC.F_LEAVE.IS_AUTO] || "";
            const note = f[SC.F_LEAVE.NOTE] || "";
            const emp = f[SC.F_LEAVE.EMP] || "";
            if (!date || !emp) return;
            // 2026/11 新制：未倒垃圾 = 當天「值班」被標「未值班」，罰值班的人 300（週三/週日清潔隊不收，不罰）
            if (type === "值班" && isAuto === "未值班") {
                const dp = date.split("/").map(Number);
                if (SC.isDutyV2Month(dp[0], dp[1]) && SC.isTrashCollectionDay(dp[0], dp[1], dp[2])
                    && SC._cmpDateStr(date, todayStr) <= 0) {
                    if (!out[emp]) out[emp] = { floorMissed: 0, trashMissed: 0, feeTotal: 0 };
                    out[emp].trashMissed += 1;
                    out[emp].feeTotal += SC.CLEANING_FEE.TRASH_DUTY;
                }
                return;
            }
            if (type !== "值日") return;
            if (SC._cmpDateStr(date, SC.FAIRNESS_CUTOVER_DATE) < 0) return; // 7/1 前不追溯收費
            if (SC._cmpDateStr(date, todayStr) > 0) return; // 未來日期不計
            if (!out[emp]) out[emp] = { floorMissed: 0, trashMissed: 0, feeTotal: 0 };
            const isTrash = SC.isTrashDuty(note);
            if (isAuto !== "未掃") return;
            if (isTrash) {
                out[emp].trashMissed += 1;
                out[emp].feeTotal += SC.CLEANING_FEE.TRASH_DUTY;
            } else if (/^(1F|2F|3F|4F)$/.test(note)) {
                out[emp].floorMissed += 1;
                out[emp].feeTotal += SC.CLEANING_FEE.FLOOR_DUTY;
            }
        });
    return out;
};
