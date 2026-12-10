#!/usr/bin/env python3
"""jsPDF 升版前後 PDF 比對（headless，不連 Ragic）。

用法：
  python3 tools/jspdf-compare/compare.py <放 jspdf-舊.js / jspdf-新.js / html2canvas.js 的資料夾> <輸出資料夾>

做法：
  1. 在本 repo 根目錄起一個只綁 127.0.0.1 的靜態伺服器。
  2. headless Chromium 打開各頁，攔截網路：
     - cdnjs 的 jspdf → 換成本機指定版本（舊／新各跑一次）
     - cdnjs 的 html2canvas → 本機檔（兩次一樣，排除變因）
     - Ragic proxy（workers.dev）、ragic.com 一律擋掉，不讀不寫
  3. 把 pdf-export-area 填上固定假資料，呼叫頁面自己的 generatePDFBlob()。
  4. 存 PDF → pdftoppm 逐頁轉 PNG → 逐像素比對，輸出 diff 數字與頁面尺寸。
"""
import base64, json, subprocess, sys, threading, functools, http.server, socketserver
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
LIB = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
OLD, NEW = "jspdf-2.5.1.js", "jspdf-4.2.1.js"

# 每頁要填的假資料（只動 pdf_ 開頭欄位；頁面若有同名欄位會照填）
FAKE = {
    "pdf_no": "TEST-20261210-001", "pdf_date": "2026/12/10", "pdf_sign_date": "2026/12/10",
    "pdf_addr": "新北市三重區測試路 123 號 5 樓", "pdf_amount": "NT$ 36,000", "pdf_total": "NT$ 36,000",
    "pdf_category": "租金", "pdf_pay": "現金", "pdf_remit": "－", "pdf_payer_name": "測試承租人",
    "pdf_payer_phone": "0900-000-000", "pdf_payee_name": "窩的家測試", "pdf_payee_phone": "02-0000-0000",
    "pdf_phone": "0900-000-000", "pdf_occ": "上班族", "pdf_agent": "測試業務", "pdf_agent_phone": "0911-111-111",
    "pdf_rent": "18,000", "pdf_deposit": "36,000", "pdf_earnest": "18,000", "pdf_mgmt": "1,200",
    "pdf_parking": "無", "pdf_period": "一年", "pdf_start_date": "2027/01/01", "pdf_cond": "無",
    "pdf_tax": "含稅", "pdf_service_fee": "9,000", "pdf_pay_method": "匯款", "pdf_remit_code": "12345",
    "pdf_remit_label": "後五碼", "pdf_remit_method": "ATM",
}
PAGES = ["payment-receipt.html", "earnest.html", "earnest-test.html", "service-fee.html", "refund.html"]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    h = functools.partial(Quiet, directory=str(ROOT))
    srv = socketserver.TCPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def make_router(jspdf_file):
    def route(r):
        u = r.request.url
        if "workers.dev" in u or "ragic.com" in u:
            return r.abort()
        if "cdnjs.cloudflare.com" in u and "/jspdf/" in u:
            return r.fulfill(path=str(LIB / jspdf_file), content_type="application/javascript")
        if "cdnjs.cloudflare.com" in u and "/html2canvas/" in u:
            return r.fulfill(path=str(LIB / "html2canvas.js"), content_type="application/javascript")
        return r.continue_()
    return route


def gen(page_ctx, base, html, jspdf_file):
    p = page_ctx.new_page()
    p.route("**/*", make_router(jspdf_file))
    p.on("dialog", lambda d: d.dismiss())
    p.goto(f"{base}/{html}", wait_until="load", timeout=30000)
    p.wait_for_timeout(1500)
    b64 = p.evaluate("""async (fake) => {
        for (const [id, v] of Object.entries(fake)) { const e = document.getElementById(id); if (e) e.innerText = v; }
        // earnest-test 截的是可見的 receipt-preview-container（在 step-2，預設隱藏）→ 先把祖先的 hidden 拿掉
        const vis = document.getElementById('receipt-preview-container');
        for (let e = vis; e; e = e.parentElement) e.classList && e.classList.remove('hidden');
        const ver =(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.version) || '?';
        const blob = await generatePDFBlob();
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        return JSON.stringify({ver, b64: btoa(s), type: blob.type});
    }""", FAKE)
    p.close()
    d = json.loads(b64)
    return d["ver"], d["type"], base64.b64decode(d["b64"])


def pdfinfo(path):
    out = subprocess.run(["pdfinfo", str(path)], capture_output=True, text=True).stdout
    info = {}
    for line in out.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            info[k.strip()] = v.strip()
    return {"pages": info.get("Pages"), "size": info.get("Page size")}


def render(pdf, prefix):
    subprocess.run(["pdftoppm", "-r", "100", "-png", str(pdf), str(prefix)], check=True)
    return sorted(prefix.parent.glob(prefix.name + "-*.png"))


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    results = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(headless=True)
        ctx = br.new_context(viewport={"width": 420, "height": 900}, device_scale_factor=1)
        for html in PAGES:
            stem = html.replace(".html", "")
            row = {"page": html}
            try:
                imgs = {}
                for tag, f in (("old", OLD), ("new", NEW)):
                    ver, typ, data = gen(ctx, base, html, f)
                    pdf = OUT / f"{stem}-{tag}.pdf"
                    pdf.write_bytes(data)
                    row[tag] = {"jspdf": ver, "mime": typ, "bytes": len(data), **pdfinfo(pdf)}
                    imgs[tag] = render(pdf, OUT / f"{stem}-{tag}")
                pages = []
                for a, b in zip(imgs["old"], imgs["new"]):
                    A, B = Image.open(a).convert("RGB"), Image.open(b).convert("RGB")
                    if A.size != B.size:
                        pages.append({"size_old": A.size, "size_new": B.size, "same_size": False})
                        continue
                    diff = ImageChops.difference(A, B)
                    bbox = diff.getbbox()
                    n = diff.convert("L").point(lambda v: 255 if v else 0).histogram()[255]
                    pages.append({"size": A.size, "diff_pixels": n, "total": A.size[0] * A.size[1], "bbox": bbox})
                row["page_count_equal"] = len(imgs["old"]) == len(imgs["new"])
                row["pages"] = pages
            except Exception as e:  # 單頁失敗不擋其他頁
                row["error"] = repr(e)[:300]
            # 不攔 jspdf：讓頁面照 <script src> 去 cdnjs 抓，確認頁面寫的網址真的載得到、版本是什麼
            try:
                p = ctx.new_page()
                p.route("**/*", lambda r: r.abort() if ("workers.dev" in r.request.url or "ragic.com" in r.request.url) else r.continue_())
                p.on("dialog", lambda d: d.dismiss())
                p.goto(f"{base}/{html}", wait_until="load", timeout=30000)
                row["live_cdn_jspdf"] = p.evaluate("window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.version")
                p.close()
            except Exception as e:
                row["live_cdn_jspdf"] = "ERR " + repr(e)[:150]
            results.append(row)
            print(json.dumps(row, ensure_ascii=False))
        br.close()
    srv.shutdown()
    (OUT / "result.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
