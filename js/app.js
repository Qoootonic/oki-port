(() => {
  'use strict';
  const K_FAV = 'oki-port:favorites';
  const K_HIDE = 'oki-port:hidden';
  const K_REPOS = 'oki-port:repos';
  const TTL = 30 * 60 * 1000;
  const DEFAULT_ICON = 'icons/default.svg';

  const listEl = document.getElementById('list');
  const msgEl = document.getElementById('msg');
  const toastEl = document.getElementById('toast');
  const toolsEl = document.getElementById('tools');
  const editBtn = document.getElementById('edit');

  let cfg = { github: '', ignore: [], hidden: [], apps: [] };
  let repos = [];            // GitHubから取得したリポジトリ
  let favs = new Set(read(K_FAV, []));
  let localHidden = new Set(read(K_HIDE, []));
  let editing = false;

  function read(key, def) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? def; } catch { return def; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* 保存できない環境では無視 */ }
  }
  const lc = s => String(s || '').toLowerCase();

  // 手動(apps.json) → 自動(GitHub Pagesを公開しているリポジトリ) の順。手動が同名なら上書き。
  function build() {
    const ignore = new Set(cfg.ignore.map(lc));
    const manual = cfg.apps.map(a => ({ ...a, id: lc(a.id) }));
    const seen = new Set(manual.map(a => a.id));
    const auto = repos
      .filter(r => !r.fork && !r.archived && r.has_pages && !ignore.has(lc(r.name)) && !seen.has(lc(r.name)))
      .sort((a, b) => (b.pushed_at || '').localeCompare(a.pushed_at || ''))
      .map(r => ({
        id: lc(r.name), name: r.name, desc: r.description || '',
        url: `https://${lc(cfg.github)}.github.io/${r.name}/`, icon: window.OkiIcons.make(r.name, r.description), auto: true
      }));
    return [...manual, ...auto].filter(a => !ignore.has(a.id));
  }

  const hiddenByFile = id => cfg.hidden.map(lc).includes(id);
  const isHidden = id => hiddenByFile(id) || localHidden.has(id);

  function ordered() {
    const all = build();
    const shown = all.filter(a => !isHidden(a.id));
    // 同じサーバーを使うアプリは、最初の1つの場所にまとめて並べる
    const together = list => list.flatMap((a, i) => !a.server ? [a] : list.findIndex(x => x.server === a.server) === i ? list.filter(x => x.server === a.server) : []);
    const out = [...together(shown.filter(a => favs.has(a.id))), ...together(shown.filter(a => !favs.has(a.id)))];
    return { out, hidden: all.filter(a => isHidden(a.id)) };
  }

  /* ---------- 描画 ---------- */
  const ICON_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"/></svg>';
  const ICON_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/></svg>';
  const ICON_SERVER = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="17" height="6.5" rx="1.8"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.8"/><path d="M7 7.2h.01M7 16.7h.01"/></svg>';
  const ICON_HIDE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-6.5 9-6.5S21 12 21 12s-3.5 6.5-9 6.5S3 12 3 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 4l16 16"/></svg>';
  const ICON_SHOW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-6.5 9-6.5S21 12 21 12s-3.5 6.5-9 6.5S3 12 3 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function btn(cls, act, html, label) {
    const b = el('button', 'btn ' + cls, html);
    b.type = 'button'; b.dataset.act = act; b.setAttribute('aria-label', label);
    return b;
  }

  function row(a, { hiddenRow = false } = {}) {
    const fav = favs.has(a.id);
    const soon = !!a.comingSoon || !a.url;
    const li = el('li', 'row' + (fav && !hiddenRow ? ' fav' : '') + (soon ? ' soon' : '') + (hiddenRow ? ' dim' : ''));
    li.dataset.id = a.id;

    // 通常時のみリンク。整理中・隠し・準備中はタップしても開かない
    const main = (soon || editing || hiddenRow) ? el('div', 'main') : el('a', 'main');
    if (main.tagName === 'A') main.href = a.url;
    const img = el('img', 'icon'); img.src = a.icon || DEFAULT_ICON; img.alt = ''; img.width = 58; img.height = 58;
    img.onerror = () => { img.onerror = null; img.src = DEFAULT_ICON; };
    const txt = el('div', 'txt');
    const name = el('div', 'name'); name.textContent = a.name;
    if (soon) { const b = el('span', 'badge'); b.textContent = '準備中'; name.append(b); }
    const desc = el('div', 'desc'); desc.textContent = a.desc || '';
    txt.append(name, desc);
    main.append(img, txt);

    const btns = el('div', 'btns');
    if (hiddenRow) {
      if (hiddenByFile(a.id) && !localHidden.has(a.id)) {
        const n = el('span', 'filehide'); n.textContent = 'apps.jsonで非表示'; btns.append(n);
      } else {
        btns.append(btn('restore', 'unhide', ICON_SHOW + '<span>戻す</span>', a.name + 'を一覧に戻す'));
      }
    } else if (editing) {
      btns.append(btn('hide', 'hide', ICON_HIDE + '<span>隠す</span>', a.name + 'を隠す'));
    } else {
      const star = btn('star', 'star', ICON_STAR, a.name + 'をお気に入り' + (fav ? 'から外す' : 'に追加'));
      star.setAttribute('aria-pressed', fav ? 'true' : 'false');
      btns.append(star);
      if (!soon) btns.append(btn('share', 'share', ICON_SHARE, a.name + 'を共有'));
    }
    li.append(main, btns);
    if (a.server && !hiddenRow) li.append(svline(a));      // サーバーが要るアプリだけ：マーク＋ランプ＋文字＋起動／停止
    return li;
  }

  // サーバーの状態の行。リンクの外に置く（ボタンを押してもアプリが開かないように）
  function svline(a) {
    const v = window.OkiServer.view(a.server);
    const line = el('div', 'svline');
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', `サーバーの状態：${v.text}${v.queue ? '、順番待ち' : ''}`);
    const mark = el('span', 'svmark', ICON_SERVER); mark.title = 'このアプリはサーバーが要ります';
    const lamp = el('span', 'lamp ' + v.tone); lamp.setAttribute('aria-hidden', 'true');
    const text = el('span', 'svtext'); text.textContent = v.text;
    line.append(mark, lamp, text);
    if (v.queue) {                                          // グラボの順番待ち
      const q = el('span', 'queue'); q.textContent = '順番待ち' + (v.queue > 1 ? `（${v.queue}番目）` : '');
      line.append(q);
    }
    if (v.tone !== 'unknown' && !v.canControl) {
      const n = el('span', 'svnote'); n.textContent = '見るだけ'; line.append(n);
    } else if (!editing && v.canControl) {
      const act = v.state === 'stopped' ? 'svstart' : 'svstop';
      const b = el('button', 'svbtn ' + act);
      b.type = 'button'; b.dataset.act = act;
      b.textContent = act === 'svstart' ? '起動' : '停止';
      b.setAttribute('aria-label', a.name + (act === 'svstart' ? 'のサーバーを起動する' : 'のサーバーを停止する'));
      line.append(b);
    }
    return line;
  }

  // 一番上の「サーバー管理」。アドレスは「設定」で入れたものを使う（このリポジトリには書かない）
  const mgrEl = document.getElementById('manager');
  function renderManager() {
    const S = window.OkiServer, base = S.base();
    const [tone, text] = !base ? ['unknown', 'アドレスが未設定です（押すと設定が開きます）']
      : !S.isTried() ? ['unknown', '確認中…']
      : S.isReachable() ? ['running', '起動・停止と、グラボの順番待ち']
      : ['unknown', 'つながりません（Tailscaleがオンか確認）'];
    mgrEl.href = base ? base + '/' : '#';
    document.getElementById('mgr-lamp').className = 'lamp ' + tone;
    document.getElementById('mgr-text').textContent = text;
  }

  function render() {
    renderManager();
    const { out, hidden } = ordered();
    listEl.textContent = '';
    out.forEach((a, i) => {
      const li = row(a);
      const same = x => x && x.server && x.server === a.server;
      if (a.server && (same(out[i - 1]) || same(out[i + 1]))) {      // 同じサーバーの仲間：つながった見た目にする
        li.classList.add('grp');
        if (!same(out[i - 1])) li.classList.add('grp-first');
        if (!same(out[i + 1])) li.classList.add('grp-last');
        const n = out.filter(x => x.server === a.server).length;
        const c = el('span', 'svgroup'); c.textContent = `同じサーバー（${n}つ）`;
        const line = li.querySelector('.svtext'); if (line) line.after(c);
      }
      listEl.append(li);
    });
    if (editing && hidden.length) {
      const h = el('li', 'sec'); h.textContent = '隠しているアプリ（「戻す」で一覧に復活）'; listEl.append(h);
      for (const a of hidden) listEl.append(row(a, { hiddenRow: true }));
    }
    document.body.classList.toggle('editing', editing);
    editBtn.textContent = editing ? '完了' : (hidden.length ? `整理する（隠し ${hidden.length}）` : '整理する');
    toolsEl.hidden = false;
    if (!out.length && !hidden.length) { msgEl.hidden = false; msgEl.textContent = '表示できるアプリがありません。'; }
    else msgEl.hidden = true;
  }

  /* ---------- 操作 ---------- */
  let toastTimer;
  function toast(t) {
    toastEl.textContent = t; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fallthrough */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove(); return ok;
  }
  listEl.addEventListener('click', e => {
    // アプリ本体のタップ：サーバーが止まっていれば、起動して立ち上がってから開く
    const link = e.target.closest('a.main');
    if (link) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const la = build().find(x => x.id === link.closest('.row').dataset.id);
      if (la && la.server && window.OkiPanel.needsStart(la)) { e.preventDefault(); window.OkiPanel.openWhenReady(la, { toast }); }
      return;
    }
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.closest('.row').dataset.id;
    const act = b.dataset.act;
    if (act === 'star') {
      favs.has(id) ? favs.delete(id) : favs.add(id); write(K_FAV, [...favs]); render();
      const nb = listEl.querySelector(`.row[data-id="${CSS.escape(id)}"] .star`); if (nb) nb.focus({ preventScroll: true });
    } else if (act === 'svstart') {
      const a = build().find(x => x.id === id); if (!a || b.disabled) return;
      b.disabled = true; window.OkiPanel.startApp(a, { toast });
    } else if (act === 'svstop') {
      const a = build().find(x => x.id === id); if (!a) return;
      const others = build().filter(x => x.server === a.server && x.id !== a.id).map(x => x.name);   // 同じサーバーを使うほかのアプリ
      window.OkiPanel.stopApp(a, { toast }, others);
    } else if (act === 'share') {
      const a = build().find(x => x.id === id); if (a) window.OkiShare.open(a, { toast, copyText });
    } else if (act === 'hide') {
      localHidden.add(id); write(K_HIDE, [...localHidden]); render(); toast('隠しました');
    } else if (act === 'unhide') {
      localHidden.delete(id); write(K_HIDE, [...localHidden]); render();
    }
  });
  editBtn.addEventListener('click', () => { editing = !editing; render(); });
  document.getElementById('settings').addEventListener('click', () => window.OkiPanel.openSettings({ toast }));

  mgrEl.addEventListener('click', e => {
    if (window.OkiServer.base()) return;
    e.preventDefault(); window.OkiPanel.openSettings({ toast });
  });

  const resync = () => { favs = new Set(read(K_FAV, [])); localHidden = new Set(read(K_HIDE, [])); render(); };
  window.addEventListener('pageshow', e => { if (e.persisted) { resync(); window.OkiServer.refresh(); } });
  window.addEventListener('storage', e => { if ([K_FAV, K_HIDE].includes(e.key)) resync(); });

  /* ---------- 読み込み ---------- */
  async function fetchRepos() {
    const res = await fetch(`https://api.github.com/users/${encodeURIComponent(cfg.github)}/repos?per_page=100&sort=pushed`,
      { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error('github ' + res.status);
    const data = await res.json();
    return data.map(r => ({ name: r.name, description: r.description, fork: r.fork, archived: r.archived, has_pages: r.has_pages, pushed_at: r.pushed_at }));
  }

  async function init() {
    try {
      const res = await fetch('apps.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      const j = await res.json();
      cfg = { github: j.github || '', ignore: j.ignore || [], hidden: j.hidden || [], apps: j.apps || [] };
    } catch {
      msgEl.hidden = false; msgEl.textContent = 'アプリ一覧を読み込めませんでした。'; return;
    }
    const cache = read(K_REPOS, null);
    if (cache && Array.isArray(cache.data)) repos = cache.data;
    render();                                   // まず手動分＋前回の取得分を即表示
    window.OkiServer.init(render);
    if (!cfg.github) return;
    if (cache && Date.now() - cache.t < TTL) return;
    try {                                       // 失敗しても前回分で動き続ける
      repos = await fetchRepos();
      write(K_REPOS, { t: Date.now(), data: repos });
      render();
    } catch { /* オフライン・上限超過など */ }
  }
  init();
})();
