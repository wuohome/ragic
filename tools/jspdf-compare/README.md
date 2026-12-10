# jsPDF 2.5.1 → 4.2.1 升版比對（2026-12-10，額度分支 Q544）

## 改了什麼
五個會產 PDF 的頁面，把載入的 jsPDF 從 cdnjs 2.5.1 換成 cdnjs 4.2.1（只改 `<script src>` 一行，程式碼沒動）：
`payment-receipt.html`（收付款憑單）、`earnest.html`（定金單）、`earnest-test.html`、`service-fee.html`（服務費）、`refund.html`（退款）。

為什麼升：2.5.1 有多筆嚴重／高風險漏洞；2.x 已沒有修補版，最近的乾淨版本是 4.x。
這幾頁只用到 `new jsPDF(...)`、`addImage(JPEG)`、`output('blob')` 三個功能，4.x 沒有改這三個的用法。

## 怎麼比的（headless，不連 Ragic）
`python3 tools/jspdf-compare/compare.py <函式庫資料夾> <輸出資料夾>`
- 函式庫資料夾放 `jspdf-2.5.1.js`、`jspdf-4.2.1.js`、`html2canvas.js`（從 cdnjs 抓；4.2.1 已確認與 npm 正式套件同一份，SHA-256 `e6551fcd…0d54`）
- 每頁填同一組假資料，呼叫頁面自己的 `generatePDFBlob()`，舊版、新版各產一份 PDF
- `pdftoppm` 逐頁轉圖、逐像素比對；Ragic proxy 與 ragic.com 的連線全部擋掉

## 結果（`result-2026-12-10.json`）
| 頁面 | 頁數 舊→新 | 頁面尺寸 | 不同的像素 |
|---|---|---|---|
| 收付款憑單 | 1 → 1 | 589.7×595.3 pt 相同 | 0 |
| 定金單 | 1 → 1 | 595.3×1067.8 pt 相同 | 0 |
| 定金單（測試版） | 1 → 1 | 595.3×2058.4 pt 相同 | 0 |
| 服務費（橫式） | 1 → 1 | 595.3×476.7 pt 相同 | 0 |
| 退款（A4） | 1 → 1 | A4 相同 | 0 |

PDF 檔案大小也一樣，只有檔頭的 Producer 字串從 `jsPDF 2.5.1` 變成 `jsPDF 4.2.1`。
不攔截、讓頁面照原本網址去 cdnjs 抓，五頁實際載到的都是 4.2.1。

## 給瓊安的手機驗收清單（合併前做，約 10 分鐘）
用這個分支的網址（合併前在本機或預覽網址開；不要拿正式客戶資料簽）：
1. iPhone Safari 開收付款憑單，填測試資料、簽名 → 按下載 PDF：檔案打得開、簽名有出現、整張沒被切掉
2. 同一台在 LINE 內建瀏覽器開同一張 → 下載：不會變成把網址當文字傳到聊天室（5/22 修過的問題）
3. Android Chrome 開定金單，簽名後送出 → 到 Ragic 那筆看附件 PDF：打得開、不是空白
4. 服務費單（內容較寬）產 PDF：是橫的、右邊沒有被切掉
5. 任一張的 PDF 大小跟以前差不多（幾百 KB 內，不會出現 file_too_large）

任一項不對 → 用下面方法退回，並把手機型號跟哪一步告訴工程師。

## 退回方法
`git revert <這次的 commit>`，或把五頁第 23 行的 `jspdf/4.2.1/` 改回 `jspdf/2.5.1/`。
