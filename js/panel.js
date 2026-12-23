/* サーバー関連の画面部品：設定、停止の確認、「起動してから開く」の待ち画面
   window.OkiPanel … 使うのは app.js（js/server.js の OkiServer を呼ぶ） */
window.OkiPanel = (() => {
  'use strict';
  const S = () => window.OkiServer;
  let uid = 0;

  function mk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(text, cls, on) {
    const b = mk('button', 'pbtn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    if (on) b.addEventListener('click', on);
    return b;
  }
  // つながらない・時間切れなどを、やさしい言葉にする
  function errText(e) {
    if (e && (e.kind === 'network' || e.kind === 'timeout')) return '自宅のパソコンにつながりません';
    return (e && e.message) || 'うまくいきませんでした';
  }

  /* ---------- 共通のダイアログ（下から出る板。share.js のシートと同じ見た目） ---------- */
  function modal(title, build, { dismiss = true } = {}) {
    const prevFocus = document.activeElement;
    const bg = mk('div', 'sheet-bg');
    const panel = mk('div', 'sheet');
    const hid = 'dlg-title-' + (++uid);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', hid);
    const h = mk('h2', 'sheet-title', title);
    h.id = hid;
    panel.append(h);

    let closed = false, resolve;
    const done = new Promise(r => { resolve = r; });
    function close(v) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      bg.remove();
      if (!document.querySelector('.sheet-bg:not([hidden])')) document.body.classList.remove('sheet-open');
      if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
      resolve(v);
    }
    function onKey(e) {
      if (e.key === 'Escape' && dismiss) { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = [...panel.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]')].filter(x => !x.hidden);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
    }
    if (dismiss) {
      const x = mk('button', 'sheet-x', '×');
      x.type = 'button'; x.setAttribute('aria-label', '閉じる');
      x.addEventListener('click', () => close());
      panel.append(x);
      bg.addEventListener('click', e => { if (e.target === bg) close(); });
    }
    build(panel, close);
    bg.append(panel);
    document.body.append(bg);
    document.body.classList.add('sheet-open');
    document.addEventListener('keydown', onKey, true);
    const first = panel.querySelector('[data-autofocus]') || panel.querySelector('.pbtn') || panel.querySelector('.sheet-x');
    if (first) first.focus({ preventScroll: true });
    return { close, panel, done };
  }

  /* ---------- 設定（管理プログラムのアドレス） ---------- */
  const HINTS = {
    unreachable: (r) => ({
      tone: 'bad',
      title: r.timeout ? '届きません（時間切れ）' : '届きません',
      items: ['この端末の Tailscale がオンになっているか', 'アドレスが合っているか（https で始まる、ポート番号つき）', '自宅のパソコンで管理プログラムが動いているか（「画面を開く.bat」）',
        'ブラウザに「ローカルネットワークへのアクセス」を聞かれたら、許可する']
    }),
    blocked: () => ({
      tone: 'bad', title: '届いていますが、ブラウザが読ませてくれません',
      items: [`管理プログラムの config.json の allowed_origins に「${location.origin}」が入っているか`, '直したあと、「再起動する.bat」を動かす']
    }),
    timeout: () => ({ tone: 'bad', title: '届きましたが、返事が遅くて時間切れです', items: ['少し待ってから、もう一度試す'] }),
    http: (r) => ({ tone: 'bad', title: `管理プログラムが ${r.status} を返しました`, items: r.status === 403 ? [`allowed_origins に「${location.origin}」が入っているか確認する`] : ['管理プログラムの記録（data\\logs）を見る'] })
  };

  function openSettings(ctx) {
    modal('設定', (p, close) => {
      p.append(mk('p', 'note', '自宅のパソコンの「管理プログラム」のアドレスです。アプリの状態（ランプ）と、起動・停止に使います。このブラウザにだけ保存され、公開のリポジトリには書かれません。'));

      const label = mk('label', 'field-label', '管理プログラムのアドレス');
      const input = document.createElement('input');
      input.type = 'url'; input.className = 'field'; input.id = 'mgr-addr';
      input.placeholder = 'https://パソコン名.ts.net:8490';
      input.value = S().base();
      input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false; input.inputMode = 'url';
      input.setAttribute('data-autofocus', '');
      label.htmlFor = 'mgr-addr';
      p.append(label, input);

      const out = mk('div', 'result');
      out.setAttribute('role', 'status');
      out.setAttribute('aria-live', 'polite');
      const show = (tone, title, items) => {
        out.className = 'result ' + tone;
        out.textContent = '';
        out.append(mk('div', 'result-title', title));
        if (items && items.length) { const ul = mk('ul'); items.forEach(t => ul.append(mk('li', null, t))); out.append(ul); }
      };

      async function test() {
        show('wait', 'つながるか調べています…');
        const r = await S().diagnose(input.value);
        if (r.kind === 'ok') show('ok', `つながりました（アプリ ${r.apps}個・${r.ms}ミリ秒）`);
        else if (r.kind === 'invalid') show('bad', r.error);
        else if (r.kind === 'empty') show('bad', '先にアドレスを入れてください');
        else { const h = HINTS[r.kind](r); show(h.tone, h.title, ['確かめること：'].concat(h.items)); }
        return r;
      }

      const save = button('保存してつなぐ', 'primary', async () => {
        const r = S().setBase(input.value);
        if (!r.ok) { show('bad', r.error); return; }
        input.value = r.value;
        if (!r.value) { show('ok', '消しました。ランプは「状態不明」になります'); ctx.toast('アドレスを消しました'); return; }
        ctx.toast('保存しました');
        await test();
      });
      const check = button('接続テスト', '', test);
      const clear = button('アドレスを消す', 'danger-ghost', () => {
        S().setBase('');
        input.value = '';
        show('ok', '消しました。ランプは「状態不明」になります');
        ctx.toast('アドレスを消しました');
      });
      const btns = mk('div', 'sheet-btns');
      btns.append(save, check, clear);
      p.append(btns, out);
      p.append(mk('p', 'note small', `このページの出どころ：${location.origin}\nTailscale が入っていない端末でも、ランチャーは今までどおり使えます（ランプだけ灰色になります）。`));
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
    });
  }

  /* ---------- 停止（確認してから） ---------- */
  function ask({ title, text, ok, okClass = 'danger', cancel = 'やめる', list }) {
    const m = modal(title, (p, close) => {
      if (text) p.append(mk('p', 'note', text));
      if (list && list.length) { const ul = mk('ul', 'plain'); list.forEach(t => ul.append(mk('li', null, t))); p.append(ul); }
      const b = mk('div', 'sheet-btns');
      const no = button(cancel, '', () => close(false));
      no.setAttribute('data-autofocus', '');                 // 最初は「やめる」にフォーカス（押し間違い防止）
      b.append(button(ok, okClass, () => close(true)), no);
      p.append(b);
    });
    return m.done.then(v => v === true);
  }

  async function stopApp(a, ctx, others = []) {
    const ok = await ask({
      title: `「${a.name}」を止めますか？`,
      text: '使っている人がいると、途中で切れます。',
      list: others.length ? ['同じサーバーを使う、ほかのアプリも使えなくなります：', ...others.map(n => '・' + n)] : null,
      ok: '止める'
    });
    if (!ok) return;
    try {
      await S().stop(a.server);
      ctx.toast(`${a.name}を止めています…`);
    } catch (e) {
      if (e.busy) {                                            // グラボで処理中
        const force = await ask({ title: '処理中です', text: `${e.message}。それでも止めますか？`, ok: 'それでも止める' });
        if (!force) return;
        try { await S().stop(a.server, true); ctx.toast(`${a.name}を止めています…`); }
        catch (e2) { ctx.toast(errText(e2)); }
      } else ctx.toast(errText(e));
    }
    S().refresh();
  }

  /* ---------- 起動 ---------- */
  async function startApp(a, ctx) {
    ctx.toast(`${a.name}を起動しています…`);
    try { await S().startAndWait(a.server); ctx.toast(`${a.name}が使えるようになりました`); }
    catch (e) { if (e.kind !== 'abort') ctx.toast(errText(e)); }
    S().refresh();
  }

  // アプリを開く時に、止まっている（または起動の途中）なら、起動して待つ必要があるか
  function needsStart(a) {
    const v = S().view(a.server);
    return v.canControl && (v.state === 'stopped' || v.state === 'starting');
  }

  // 起動して、立ち上がってから開く（同じタブで開く）
  async function openWhenReady(a, ctx) {
    const ctl = new AbortController();
    const t0 = Date.now();
    let statusEl, spin, timer;
    const m = modal(`${a.name}を起動しています`, (p, close) => {
      const row = mk('div', 'progress');
      spin = mk('span', 'spin');
      spin.setAttribute('aria-hidden', 'true');
      statusEl = mk('div', 'progress-text', '起動の命令を送っています…');
      statusEl.setAttribute('role', 'status');
      row.append(spin, statusEl);
      p.append(row, mk('p', 'note small', '使えるようになったら、自動で開きます。3分ほどかかることがあります。'));
      const b = mk('div', 'sheet-btns');
      const open = button('待たずにそのまま開く', '', () => close('open'));
      const stop = button('やめる', '', () => close('cancel'));
      stop.dataset.role = 'cancel';
      b.append(open, stop);
      p.append(b);
    });
    let last = '起動の命令を送っています…', failed = false;
    const updateText = () => { if (!failed) statusEl.textContent = `${last}（${Math.round((Date.now() - t0) / 1000)}秒）`; };
    timer = setInterval(updateText, 1000);

    const outcome = await new Promise(resolve => {
      m.done.then(v => resolve(v || 'cancel'));
      S().startAndWait(a.server, {
        signal: ctl.signal,
        onStatus: x => { last = x.state === 'starting' ? `起動している途中です。${x.detail || ''}` : '起動を確認しています'; updateText(); }
      }).then(() => resolve('ready'), e => {
        if (e.kind === 'abort') return;
        clearInterval(timer);
        failed = true;
        spin.hidden = true;                                    // 失敗：その場で理由を見せて、選んでもらう
        statusEl.className = 'progress-text bad';
        statusEl.textContent = `起動できませんでした：${errText(e)}`;
        const cancel = m.panel.querySelector('[data-role="cancel"]');
        if (cancel) cancel.textContent = '閉じる';
      });
    });
    clearInterval(timer);
    ctl.abort();
    if (outcome === 'ready') { m.close('ready'); location.href = a.url; }
    else if (outcome === 'open') location.href = a.url;
    else if (!failed) ctx.toast('待つのをやめました（起動は続いています）');
  }

  return { openSettings, stopApp, startApp, needsStart, openWhenReady };
})();
