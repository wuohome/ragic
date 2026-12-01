// 從 HTML 頁面內嵌的 <script> 抽出指定函式原始碼，給測試用（不改正式頁面）。
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// 以括號配對抽出 `function name(...) { ... }`；函式內的字串含大括號時這招會錯，所以只用在已檢查過的函式。
export function extractFn(html, name) {
  const start = html.search(new RegExp(`function ${name}\\s*\\(`));
  if (start < 0) throw new Error(`找不到函式 ${name}`);
  const open = html.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`函式 ${name} 大括號不成對`);
}

// 把頁面裡的幾個函式放進同一個沙盒，回傳沙盒（函式可直接 ctx.name(...) 呼叫）。
export function loadFns(file, names, globals = {}) {
  const html = fs.readFileSync(path.join(root, file), "utf8");
  const ctx = vm.createContext({ ...globals });
  vm.runInContext(names.map((n) => extractFn(html, n)).join("\n"), ctx);
  return ctx;
}
