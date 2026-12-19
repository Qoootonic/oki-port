/* 共有シート：QRコードの表示、URL／QR画像の送信、URLコピー
   window.OkiShare.open({ name, desc, url }, { toast, copyText })
   QRの生成は js/qrcode.js（qrcode-generator, MIT）を使う */
(() => {
  'use strict';

  let bg, panel, lastFocus, current;

  /* ---------- QR ---------- */
  // quiet zone（周囲の余白）4マス付きで描く。1マスは整数ピクセルにしてにじみを防ぐ
  function drawQR(url, targetPx) {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const cells = n + 8;
    const scale = Math.max(2, Math.floor(targetPx / cells));
    const size = cells * scale;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        if (qr.isDark(r, col)) g.fillRect((col + 4) * scale, (r + 4) * scale, scale, scale);
      }
    }
    return c;
  }

  // 送信用の画像：QR＋アプリ名
  function exportBlob(url, name) {
    const qrc = drawQR(url, 600);
    const pad = 56, label = 120;
    const W = qrc.width + pad * 2, H = qrc.height + pad + label;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    g.drawImage(qrc, pad, pad);
    g.fillStyle = '#1b1a4a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let fs = 44;
    const font = s => `700 ${s}px -apple-system, "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", Meiryo, sans-serif`;
    g.font = font(fs);
    while (fs > 20 && g.measureText(name).width > W - pad * 2) { fs -= 2; g.font = font(fs); }
    g.fillText(name, W / 2, pad + qrc.height + label / 2 - 6);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  /* ---------- 操作 ---------- */
  const fileName = name => (String(name).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'app') + '-qr.png';

  async function shareUrl(ctx) {
    const { name, desc, url } = current;
    if (navigator.share) {
      try { await navigator.share({ title: name, text: desc || name, url }); } catch { /* キャンセル */ }
      return;
    }
    ctx.toast((await ctx.copyText(url)) ? 'URLをコピーしました' : 'コピーできませんでした');
  }

  async function shareQr(ctx) {
    const { name, url } = current;
    const blob = await exportBlob(url, name);
    if (!blob) { ctx.toast('QR画像を作れませんでした'); return; }
    const file = new File([blob], fileName(name), { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name, text: `${name}\n${url}` }); } catch { /* キャンセル */ }
      return;
    }
    // ファイル共有に対応していない環境では画像として保存
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    ctx.toast('QR画像を保存しました');
  }

  /* ---------- シート ---------- */
  function build(ctx) {
    bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.hidden = true;
    bg.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
      '<button type="button" class="sheet-x" data-a="close" aria-label="閉じる">×</button>' +
      '<h2 id="sheet-title" class="sheet-title"></h2>' +
      '<div class="qrbox"></div>' +
      '<p class="qrurl"></p>' +
      '<div class="sheet-btns">' +
      '<button type="button" class="pbtn primary" data-a="url">URLを送る</button>' +
      '<button type="button" class="pbtn" data-a="qr">QR画像を送る</button>' +
      '<button type="button" class="pbtn" data-a="copy">URLをコピー</button>' +
      '</div></div>';
    document.body.append(bg);
    panel = bg.querySelector('.sheet');

    bg.addEventListener('click', async e => {
      if (e.target === bg) return close();
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') close();
      else if (a === 'url') shareUrl(ctx);
      else if (a === 'qr') { b.disabled = true; try { await shareQr(ctx); } finally { b.disabled = false; } }
      else if (a === 'copy') ctx.toast((await ctx.copyText(current.url)) ? 'URLをコピーしました' : 'コピーできませんでした');
    });
    document.addEventListener('keydown', e => {
      if (bg.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') {                                // フォーカスをシートの中に閉じ込める
        const f = [...panel.querySelectorAll('button:not([disabled])')];
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  function close() {
    if (!bg || bg.hidden) return;
    bg.hidden = true;
    document.body.classList.remove('sheet-open');
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }

  function open(app, ctx) {
    if (!bg) build(ctx);
    current = { name: app.name, desc: app.desc, url: new URL(app.url, location.href).href };
    lastFocus = document.activeElement;
    bg.querySelector('.sheet-title').textContent = current.name;
    bg.querySelector('.qrurl').textContent = current.url;
    const box = bg.querySelector('.qrbox');
    box.textContent = '';
    box.classList.remove('err');
    try {
      const c = drawQR(current.url, 560);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `${current.name} のQRコード`);
      box.append(c);
      bg.querySelector('[data-a="qr"]').hidden = false;
    } catch {
      box.textContent = 'QRコードを作れませんでした';
      box.classList.add('err');
      bg.querySelector('[data-a="qr"]').hidden = true;
    }
    bg.hidden = false;
    document.body.classList.add('sheet-open');
    bg.querySelector('.sheet-x').focus({ preventScroll: true });
  }

  window.OkiShare = { open, close };
})();
