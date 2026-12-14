// 簽名框尺寸共用工具（2026-12-14，問題回報：退款頁 iPhone 簽名欄太窄、轉橫也一樣）
//
// sizeSignatureCanvas(canvas)：照畫布在畫面上的大小設定像素，並配合高解析螢幕放大。
//   一定要「寬高都先讀出來再設」：畫布高度是 auto 時，一設 width，高度就照新比例縮掉
//   （退款頁原本因此只剩約 60px 高）。
// fitSignaturePad(canvas, pad)：畫布寬度變了（手機轉向、視窗縮放）就重算像素並保留已簽筆跡。
//   原本只在開頁量一次，轉橫後框變寬、像素沒跟著變，右半邊畫不上去。
(function () {
  function sizeSignatureCanvas(canvas) {
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const w = canvas.offsetWidth;
    const h = canvas.offsetHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    canvas.getContext('2d').scale(ratio, ratio);
  }

  function fitSignaturePad(canvas, pad) {
    if (canvas._sigFitObserver) canvas._sigFitObserver.disconnect();
    if (!('ResizeObserver' in window)) return;
    let lastW = canvas.offsetWidth;
    const observer = new ResizeObserver(() => {
      const w = canvas.offsetWidth;
      // 只看寬度：iOS 捲動時網址列收合會改高度、不該清掉筆跡
      if (!w || w === lastW) return;
      // 變窄時等比例縮小筆跡，免得右邊被切掉；變寬時保留原位置
      const scale = lastW ? Math.min(1, w / lastW) : 1;
      lastW = w;
      const data = pad.toData();
      sizeSignatureCanvas(canvas);
      pad.clear();
      if (data.length) {
        if (scale !== 1) {
          data.forEach((group) => group.points.forEach((p) => { p.x *= scale; p.y *= scale; }));
        }
        pad.fromData(data);
      }
    });
    observer.observe(canvas);
    canvas._sigFitObserver = observer;
  }

  window.sizeSignatureCanvas = sizeSignatureCanvas;
  window.fitSignaturePad = fitSignaturePad;
})();
