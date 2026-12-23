// 自宅PCの管理プログラム（server-manager）に、アプリの状態を聞く・起動を頼む。
// Tailscale の外など、つながらないときは何も出さず、ランチャーとしてそのまま使える。
window.OkiServer = (() => {
  'use strict';
  const EVERY = 15000;
  let base = '', onChange = () => {}, timer = 0, asking = false;
  let apps = new Map();

  async function call(path, opt = {}) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const res = await fetch(`${base}/api/v1${path}`, { ...opt, signal: ctl.signal, cache: 'no-store' });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || '管理プログラムがエラーを返しました');
      return j;
    } finally { clearTimeout(t); }
  }
  const key = m => JSON.stringify([...m].map(([k, a]) => [k, a.state, a.healthy]));

  async function refresh() {
    if (!base || asking || document.hidden) return;
    asking = true;
    let next = new Map();
    try { for (const a of await call('/apps')) next.set(a.id, a); } catch { next = new Map(); }
    asking = false;
    const changed = key(next) !== key(apps);
    apps = next;
    if (changed) onChange();
  }
  function plan() { clearInterval(timer); timer = setInterval(refresh, EVERY); refresh(); }

  // 起動して、使えるようになるまで待つ（最大3分）
  async function start(id) {
    await call(`/apps/${encodeURIComponent(id)}/start`, { method: 'POST' });
    for (let n = 0; n < 90; n++) {
      let a = null;
      try { a = await call(`/apps/${encodeURIComponent(id)}`); } catch { /* 次でもう一度 */ }
      if (a) {
        apps.set(id, a); onChange();
        if (a.state === 'running' && a.healthy) return;
        if (a.state === 'stopped') throw new Error(a.last_error || '起動できませんでした');
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error('起動に時間がかかっています');
  }
  return {
    init(url, cb) {
      base = String(url || '').replace(/\/+$/, ''); onChange = cb;
      if (!base) return;
      plan();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    },
    get: id => apps.get(id), start
  };
})();
