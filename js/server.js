/* 自宅PCの管理プログラム（server-manager）に、アプリの状態を聞く・起動と停止を頼む。
   - 管理プログラムのアドレスはリポジトリに書かない。画面の「設定」で入れて、このブラウザ（localStorage）にだけ保存する
   - つながらない時（Tailscale が入っていない端末など）は、ランプを灰色にするだけ。ランチャーの他の機能はそのまま使える */
window.OkiServer = (() => {
  'use strict';
  const KEY = 'oki-port:manager';
  const FAST = 5000;        // つながっている時の更新間隔
  const SLOW = 15000;       // つながらない時は間隔をあける（電池と通信を使いすぎない）
  const TIMEOUT = 4000;
  const LABEL = { running: '起動中', starting: '起動している途中', stopped: '停止中' };

  let base = readBase();
  let onChange = () => {};
  let timer = 0, asking = false, tried = false, reachable = false;
  let apps = new Map();      // 管理プログラムのid → 状態
  let waiting = new Map();   // 管理プログラムのid → グラボの順番待ち（何番目か）

  /* ---------- アドレス ---------- */
  function readBase() {
    try { const p = parse(localStorage.getItem(KEY) || ''); return p.ok ? p.value : ''; } catch { return ''; }
  }
  // 入力を整える。パスは捨てて「https://ホスト名:ポート」だけ残す
  function parse(input) {
    const s = String(input || '').trim();
    if (!s) return { ok: true, value: '' };
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/^https?:\/\//i.test(s)) return { ok: false, error: 'https:// か http:// で始まるアドレスを入れてください' };
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return { ok: false, error: 'アドレスの形が正しくありません' }; }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    if (location.protocol === 'https:' && u.protocol === 'http:' && !local) {
      return { ok: false, error: 'このページは https なので、http のアドレスにはつなげません。https で始まるアドレスを入れてください' };
    }
    return { ok: true, value: u.origin };
  }
  function setBase(input) {
    const p = parse(input);
    if (!p.ok) return p;
    base = p.value;
    try { base ? localStorage.setItem(KEY, base) : localStorage.removeItem(KEY); } catch { /* 保存できない環境 */ }
    apps = new Map(); waiting = new Map(); reachable = false; tried = false;
    onChange();
    plan(0);
    return p;
  }

  /* ---------- 呼び出し ---------- */
  // kind: network（届かない）／timeout（時間切れ）／http（管理プログラムのエラー）／abort（自分で中止）
  async function call(path, { method = 'GET', body, signal, timeout = TIMEOUT } = {}) {
    const ctl = new AbortController();
    let timedOut = false;
    const t = setTimeout(() => { timedOut = true; ctl.abort(); }, timeout);
    const onAbort = () => ctl.abort();
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    try {
      const res = await fetch(`${base}/api/v1${path}`, {
        method, signal: ctl.signal, cache: 'no-store', credentials: 'omit',
        headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(j.error || '管理プログラムがエラーを返しました'), j, { kind: 'http', status: res.status });
      return j;
    } catch (e) {
      if (e.kind) throw e;
      if (e.name === 'AbortError') throw Object.assign(new Error(timedOut ? '時間切れ' : '中止しました'), { kind: timedOut ? 'timeout' : 'abort' });
      throw Object.assign(new Error('管理プログラムにつながりません'), { kind: 'network' });
    } finally {
      clearTimeout(t);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  /* ---------- 状態の取得（数秒ごと） ---------- */
  const key = () => JSON.stringify([[...apps].map(([k, a]) => [k, a.state, a.healthy, a.can_control]), [...waiting]]);

  async function refresh() {
    if (!base || asking) return;
    asking = true;
    const mine = base, before = key(), was = reachable;
    let ok = false, nextApps = new Map(), nextWait = new Map();
    try {
      const d = await call('/status');
      for (const a of d.apps || []) nextApps.set(a.id, a);
      for (const t of (d.gpu && d.gpu.waiting) || []) {                      // グラボの順番待ち
        const cur = nextWait.get(t.app);
        if (!cur || t.position < cur) nextWait.set(t.app, t.position || 1);
      }
      ok = true;
    } catch { ok = false; }
    asking = false;
    if (mine !== base) return;                  // 調べている間にアドレスが変わった（古い結果は捨てる）
    apps = nextApps; waiting = nextWait; reachable = ok; tried = true;
    plan(ok ? FAST : SLOW);
    if (key() !== before || ok !== was || !was) onChange();
  }
  function plan(ms) {
    clearTimeout(timer);
    if (!base || document.hidden) return;
    timer = setTimeout(refresh, ms);
  }

  /* ---------- 画面に出す形にまとめる ---------- */
  // tone: running（緑）／starting（黄）／stopped（赤）／unknown（灰）。色のほかに text でも状態を出す
  function view(id) {
    const none = { tone: 'unknown', canControl: false, queue: 0, state: '', healthy: false, detail: '' };
    if (!base) return { ...none, text: '状態不明（未設定）' };
    if (!tried) return { ...none, text: '確認中…' };
    if (!reachable) return { ...none, text: '状態不明' };
    const a = apps.get(id);
    if (!a) return { ...none, text: '状態不明（管理プログラムに未登録）' };
    const slow = a.state === 'running' && !a.healthy;
    return {
      tone: slow ? 'starting' : a.state, text: slow ? '応答なし' : (LABEL[a.state] || '状態不明'),
      canControl: !!a.can_control, queue: waiting.get(id) || 0, state: a.state, healthy: !!a.healthy,
      detail: a.detail || '', error: a.last_error || ''
    };
  }

  /* ---------- 起動・停止 ---------- */
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('中止しました'), { kind: 'abort' })); }, { once: true });
  });

  // 使えるようになる（起動中で応答がある）まで待つ。最大3分
  async function waitReady(id, { signal, onStatus, limit = 180000 } = {}) {
    const end = Date.now() + limit;
    let stoppedCount = 0;
    while (Date.now() < end) {
      if (signal && signal.aborted) throw Object.assign(new Error('中止しました'), { kind: 'abort' });
      let a = null;
      try { a = await call(`/apps/${encodeURIComponent(id)}`, { signal }); }
      catch (e) { if (e.kind === 'abort') throw e; }
      if (a) {
        apps.set(id, a); onChange();
        if (onStatus) onStatus(a);
        if (a.state === 'running' && a.healthy) return a;
        stoppedCount = a.state === 'stopped' ? stoppedCount + 1 : 0;
        if (stoppedCount >= 3) throw Object.assign(new Error(a.last_error || '起動できませんでした'), { kind: 'failed' });
      }
      await sleep(2000, signal);
    }
    throw Object.assign(new Error('起動に時間がかかっています'), { kind: 'timeout' });
  }

  // 止まっていれば起動を頼み、使えるようになるまで待つ
  async function startAndWait(id, opts = {}) {
    const v = view(id);
    if (v.state === 'running' && v.healthy) return;
    if (v.state !== 'starting') await call(`/apps/${encodeURIComponent(id)}/start`, { method: 'POST', signal: opts.signal });
    await waitReady(id, opts);
  }

  // force を付けると、グラボで処理中でも止める（先に busy の確認を取る）
  async function stop(id, force = false) {
    const r = await call(`/apps/${encodeURIComponent(id)}/stop`, { method: 'POST', body: force ? { force: true } : undefined });
    plan(800);
    return r;
  }

  /* ---------- 接続テスト（画面の設定から使う） ---------- */
  // 1) 届くか（ブラウザの許可に関係なく、アドレスに届くか）  2) ブラウザが読ませてくれるか（CORS）
  async function diagnose(input) {
    const p = parse(input);
    if (!p.ok) return { kind: 'invalid', error: p.error };
    if (!p.value) return { kind: 'empty' };
    const timed = async (fn, ms) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { return await fn(c.signal); } finally { clearTimeout(t); } };
    const started = performance.now();
    try { await timed(s => fetch(p.value + '/api/v1/health', { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: s }), 7000); }
    catch (e) { return { kind: 'unreachable', timeout: e.name === 'AbortError' }; }
    try {
      const res = await timed(s => fetch(p.value + '/api/v1/status', { cache: 'no-store', credentials: 'omit', signal: s }), 7000);
      if (!res.ok) return { kind: 'http', status: res.status };
      const j = await res.json();
      return { kind: 'ok', apps: (j.apps || []).length, ms: Math.round(performance.now() - started) };
    } catch (e) { return { kind: e.name === 'AbortError' ? 'timeout' : 'blocked' }; }
  }

  return {
    init(cb) { onChange = cb; if (base) refresh(); },
    refresh, plan: () => plan(0),
    base: () => base, setBase, parse, view, startAndWait, waitReady, stop, diagnose,
    isReachable: () => reachable, isTried: () => tried
  };
})();

// 画面を見ている時だけ調べる（裏にいる間は止める）
document.addEventListener('visibilitychange', () => { if (!document.hidden && window.OkiServer.base()) window.OkiServer.refresh(); });
