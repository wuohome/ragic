// 測試用固定名單（2026-12-11）：排班機制測試不該跟著真實人事異動壞掉。
// 這些測試寫於曾琬容（花那）還是內勤、週一週五不排的時候（2026-11-27 名單），用來驗「固定星期不排」「內勤兩人一組」等機制；
// 真實名單在 schedule-common.js 會隨人事改，這裡把測試釘在當時的名單。NO_DUTY_NAMES 的行為另有專門測試（duty-v2.test.mjs）。
export const PIN_ROSTER = `
;Object.assign(SC, {
    GOV_REST_NAMES: ["張瓊安", "沈郁雯", "呂鴻墀", "王芳瑜", "曾琬容"],
    OFFICE_DUTY_NAMES: ["張瓊安", "韓珊珊", "沈郁雯", "呂鴻墀", "王芳瑜", "曾琬容"],
    DUTY_OFF_WEEKDAYS: { "曾琬容": [1, 5] },
    DUTY_OFF_WHERE: { "曾琬容": "如果人生" },
    NO_DUTY_NAMES: [],
});`;
