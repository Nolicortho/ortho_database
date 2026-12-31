/* Google 登入＋Google Drive（只讀）。

   ・權限只要 drive.readonly：這個網頁不能新增、修改、刪除任何檔案。
   ・通行碼（access token）只放在下面的變數 token，不寫進 localStorage、sessionStorage、Cookie；關掉分頁就沒了。
   ・圖片用 Blob URL 顯示，太多時丟掉最久沒看的（UrlCache）；登出時全部釋放。

   Drive.login()          跳出 Google 登入（一定要在按鈕的 click 裡直接呼叫，不然瀏覽器會擋視窗）
   Drive.connect()        找到 Nolic_DB，回傳 index_latest.json
   Drive.json(路徑)       讀一個 JSON
   Drive.progress()       待診斷病人的進度 dx_progress.json；還沒有這個檔案就是 null
   Drive.url(種類, 路徑)  thumb／big／stl → Blob URL
   Drive.blob(路徑)       PDF、.nolic
   Drive.logout()         登出、清掉記憶體
   Drive.onExpired        通行碼過期時呼叫 */
(function () {
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  const API = 'https://www.googleapis.com/drive/v3/';
  const FOLDER = 'application/vnd.google-apps.folder';
  const CONFIG = window.DB_CONFIG;
  const PARALLEL = 8;                                    // 同時下載幾個檔案
  const BATCH = 40;                                      // 一次查詢幾個檔名
  const EXPIRED = ['Your sign-in has expired. Please sign in again.', '登入已逾時，請重新點擊登入'];

  let token = '';
  let email = '';
  let rootId = '';                                       // Nolic_DB 資料夾的 ID
  let life = new AbortController();                      // 登出、重新連線時，還沒下載完的全部取消
  let catalogs = new Map();                              // 資料夾路徑 → { id, names: 檔名 → 檔案 ID, … }

  class DriveError extends Error {
    constructor(pair, code) {                            // pair：['English', '中文']，由 app.js 顯示
      super(pair[1]);
      this.pair = pair;
      this.code = code;
    }
  }
  const wait = ms => new Promise(ok => { setTimeout(ok, ms); });
  const quote = s => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

  // ---------- 登入 ----------
  function login() {
    return new Promise((ok, fail) => {
      if (!CONFIG.GOOGLE_CLIENT_ID) return fail(new DriveError(['GOOGLE_CLIENT_ID is not set. Follow README.md and put it in config.js.', '還沒設定 GOOGLE_CLIENT_ID。請照 README.md 的步驟申請，填進 config.js。'], 'setup'));
      if (!window.google || !google.accounts || !google.accounts.oauth2) return fail(new DriveError(['Google sign-in did not load. Please check the network and reload the page.', 'Google 登入元件沒有載入，請檢查網路，再重新整理頁面。'], 'gis'));
      const client = google.accounts.oauth2.initTokenClient({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        scope: SCOPE,
        include_granted_scopes: false,                   // 不要順便帶入其他權限
        prompt: 'select_account',                        // 每次都讓醫師選帳號，不會誤用診所電腦上別人的帳號
        callback: r => {
          if (r.error || !r.access_token) {
            const why = r.error_description || r.error || '';
            return fail(new DriveError(['Google sign-in was not completed: ' + why, 'Google 沒有完成登入：' + why], 'login'));
          }
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return fail(new DriveError(['Drive access was not allowed, so the database cannot be opened. Please sign in again and tick the box to allow it.', '沒有同意讀取雲端硬碟，所以不能打開資料庫。請再登入一次，並勾選同意。'], 'scope'));
          token = r.access_token;
          ok();
        },
        error_callback: e => fail(new DriveError(e.type === 'popup_failed_to_open'
          ? ['The browser blocked the sign-in window. Please allow pop-ups for this site. On iPhone: if the Home Screen icon cannot open the sign-in window, turn off Block Pop-ups in Settings → Safari, or open this page in Safari and sign in there.', '登入視窗被瀏覽器擋住了，請允許這個網站開啟彈出式視窗。若使用 iPhone 主畫面圖示無法跳出登入視窗，請到 iPhone「設定 → Safari」關閉「阻擋彈出式視窗」，或先在 Safari 開啟登入。']
          : ['The sign-in window was closed. You are not signed in.', '登入視窗已關閉，還沒有登入。'], 'popup')),
      });
      client.requestAccessToken();
    });
  }
  function expired() {
    if (!token) return;
    token = '';
    if (Drive.onExpired) Drive.onExpired();
  }

  // ---------- 送出請求 ----------
  async function request(url, signal) {
    const signals = [life.signal, signal].filter(Boolean);
    const stop = new AbortController();
    const abort = () => stop.abort();
    signals.forEach(s => (s.aborted ? abort() : s.addEventListener('abort', abort)));
    try {
      for (let turn = 0; ; turn++) {
        if (stop.signal.aborted) throw new DOMException('已取消', 'AbortError');
        if (!token) throw new DriveError(EXPIRED, 'expired');
        const sent = token;
        let r;
        try {
          // no-store：不要把病人資料留在診所電腦的瀏覽器快取
          r = await fetch(url, { headers: { Authorization: 'Bearer ' + sent }, cache: 'no-store', signal: stop.signal });
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          if (turn >= 2) throw new DriveError(['Network problem. Please try again.', '網路連線有問題，請再試一次'], 'network');
          await wait(600 * 2 ** turn);
          continue;
        }
        if (r.ok) return { r, done: () => signals.forEach(s => s.removeEventListener('abort', abort)) };
        if (r.status === 401) {
          if (sent !== token) continue;                  // 等的時候已經重新登入
          expired();
          throw new DriveError(EXPIRED, 'expired');
        }
        const text = await r.text().catch(() => '');
        const busy = r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimitExceeded/i.test(text));
        if (busy && turn < 4) {
          await wait(500 * 2 ** turn + Math.random() * 300);
          continue;
        }
        if (r.status === 404) throw new DriveError(['This file was not found in Drive.', '雲端找不到這個檔案'], 'missing');
        if (r.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(text)) throw new DriveError(['The Google Drive API is not enabled in the Google Cloud project (see README.md).', 'Google Cloud 專案還沒有啟用 Google Drive API（步驟在 README.md）'], 'setup');
        throw new DriveError([`Google Drive did not respond (code ${r.status}). Please try again later.`, `Google Drive 沒有回應（代碼 ${r.status}），請稍後再試`], 'http');
      }
    } catch (e) {
      signals.forEach(s => s.removeEventListener('abort', abort));
      throw e;
    }
  }
  async function getJson(url, signal) {
    const { r, done } = await request(url, signal);
    try {
      return await r.json();
    } finally {
      done();
    }
  }
  function list(q, more = {}) {
    return getJson(API + 'files?' + new URLSearchParams({ q, fields: 'nextPageToken,files(id,name,mimeType)', pageSize: 1000, ...more }));
  }

  // ---------- 檔名 → 檔案 ID ----------
  function addCatalog(path, id) {
    const c = { id, names: new Map(), asked: new Map(), timer: 0, whole: false };
    catalogs.set(path, c);
    return c;
  }
  // 剛好要用的檔名先收集起來，一次查 40 個
  function ask(c, name) {
    let q = c.asked.get(name);
    if (!q) {
      q = {};
      q.promise = new Promise((ok, fail) => { q.ok = ok; q.fail = fail; });
      c.asked.set(name, q);
      if (!c.timer) c.timer = setTimeout(() => flush(c), 25);
    }
    return q.promise;
  }
  function flush(c) {
    const all = [...c.asked];
    c.asked = new Map();
    c.timer = 0;
    for (let i = 0; i < all.length; i += BATCH) {
      const part = all.slice(i, i + BATCH);
      const names = part.map(([n]) => 'name = ' + quote(n)).join(' or ');
      list(`(${names}) and ${quote(c.id)} in parents and trashed = false`, { orderBy: 'modifiedTime desc' }).then(r => {
        const got = new Map();
        r.files.forEach(f => { if (!got.has(f.name)) got.set(f.name, f.id); });         // 同名時用最新的
        part.forEach(([n, q]) => {
          if (got.has(n)) c.names.set(n, got.get(n));
          q.ok(got.get(n) || null);
        });
      }, e => part.forEach(([, q]) => q.fail(e)));
    }
  }
  async function idOf(path, fresh) {
    const cut = path.lastIndexOf('/');
    const dir = path.slice(0, cut), name = path.slice(cut + 1);
    let c = catalogs.get(dir);
    if (!c && dir.includes('/')) {                       // reports/<病人代號>/
      const id = await idOf(dir);
      if (id) c = catalogs.get(dir) || addCatalog(dir, id);
    }
    if (!c) return null;
    if (fresh) c.names.delete(name);
    return c.names.get(name) || ask(c, name);
  }
  // 背景把整個資料夾的對照表建好，之後就不用再查
  async function fill(path) {
    const c = catalogs.get(path);
    if (!c || c.whole) return;
    let page = '';
    do {
      const r = await list(`${quote(c.id)} in parents and trashed = false`,
        { fields: 'nextPageToken,files(id,name)', ...(path === 'patients' ? { orderBy: 'modifiedTime desc' } : {}), ...(page ? { pageToken: page } : {}) });
      r.files.forEach(f => { if (!c.names.has(f.name)) c.names.set(f.name, f.id); });
      page = r.nextPageToken || '';
    } while (page);
    c.whole = true;
  }
  async function fillAll() {
    try {
      for (const path of ['patients', 'thumbs', 'big']) await fill(path);
    } catch (e) { /* 沒建好也沒關係，用到時會自己查 */ }
  }

  // ---------- 下載 ----------
  const queue = [];
  let active = 0;
  function slot() {                                      // 排隊：後來要的先下載（醫師正在看的那幾張）
    if (active < PARALLEL) {
      active++;
      return Promise.resolve();
    }
    return new Promise(ok => { queue.push(ok); });
  }
  function release() {
    const next = queue.pop();
    if (next) next();
    else active--;
  }
  async function read(id, signal, progress) {
    const { r, done } = await request(`${API}files/${encodeURIComponent(id)}?alt=media`, signal);
    try {
      if (!progress || !r.body) return await r.blob();
      const total = +r.headers.get('Content-Length') || 0, parts = [];
      let got = 0;
      for (const reader = r.body.getReader(); ;) {
        const x = await reader.read();
        if (x.done) break;
        parts.push(x.value);
        got += x.value.length;
        progress(got, total);
      }
      return new Blob(parts);
    } finally {
      done();
    }
  }
  async function blob(path, { signal, progress } = {}) {
    const missing = () => new DriveError(['This file was not found in Drive. It may still be syncing. Try again later, or push it again from the workstation.', '雲端找不到這個檔案，可能還在同步。請稍後再試，或在工作站重新推送一次。'], 'missing');
    const id = await idOf(path);                         // 先查 ID 再排隊，才能很多張一起查
    if (!id) throw missing();
    await slot();
    try {
      if (signal && signal.aborted) throw new DOMException('已取消', 'AbortError');
      try {
        return await read(id, signal, progress);
      } catch (e) {
        if (e.code !== 'missing') throw e;
        const now = await idOf(path, true);              // 推送後檔案 ID 會換，重新查一次
        if (!now || now === id) throw missing();
        return await read(now, signal, progress);
      }
    } finally {
      release();
    }
  }

  class UrlCache {                                       // 最多留幾個 Blob URL，超過就丟掉最久沒用的
    constructor(max, type) {
      this.max = max;
      this.type = type;
      this.urls = new Map();
      this.loading = new Map();
    }
    get(path, options = {}) {
      const old = this.urls.get(path);
      if (old) {
        this.urls.delete(path);
        this.urls.set(path, old);
        return Promise.resolve(old);
      }
      const now = this.loading.get(path);
      if (now && !(now.signal && now.signal.aborted)) return now.promise;
      const mine = life, entry = { signal: options.signal };
      entry.promise = blob(path, options).then(b => {
        if (mine !== life) throw new DOMException('已取消', 'AbortError');              // 下載完已經登出：不可以留下來
        const url = URL.createObjectURL(new Blob([b], { type: this.type }));
        this.urls.set(path, url);
        while (this.urls.size > this.max) this.drop(this.urls.keys().next().value);
        return url;
      }).finally(() => { if (this.loading.get(path) === entry) this.loading.delete(path); });
      this.loading.set(path, entry);
      return entry.promise;
    }
    drop(path) {
      URL.revokeObjectURL(this.urls.get(path));
      this.urls.delete(path);
    }
    clear() {
      [...this.urls.keys()].forEach(p => this.drop(p));
      this.loading.clear();
    }
  }
  const caches = { thumb: new UrlCache(250, 'image/jpeg'), big: new UrlCache(20, 'image/jpeg'), stl: new UrlCache(8, 'model/stl') };

  // ---------- 連到 Nolic_DB ----------
  function forget() {
    life.abort();
    life = new AbortController();
    rootId = '';
    catalogs = new Map();
    Object.values(caches).forEach(c => c.clear());
  }
  async function connect() {
    forget();
    const name = CONFIG.DB_FOLDER_NAME;
    getJson(API + 'about?fields=user(emailAddress)').then(r => {
      email = r.user.emailAddress;
      if (Drive.onEmail) Drive.onEmail(email);
    }).catch(() => {});
    // 'me' in owners：別人分享過來的同名資料夾不算
    const roots = (await list(`name = ${quote(name)} and mimeType = '${FOLDER}' and trashed = false and 'me' in owners`)).files;
    for (const root of roots) {
      const inside = (await list(`${quote(root.id)} in parents and trashed = false`, { orderBy: 'modifiedTime desc' })).files;
      const index = inside.find(f => f.name === 'index_latest.json');
      if (!index) continue;
      rootId = root.id;
      inside.filter(f => f.mimeType === FOLDER).forEach(f => { if (!catalogs.has(f.name)) addCatalog(f.name, f.id); });
      const data = await getJson(`${API}files/${encodeURIComponent(index.id)}?alt=media`);
      fillAll();
      return data;
    }
    throw new DriveError(roots.length
      ? [`The "${name}" folder has no patient list yet. Push to the online database from the workstation first, then wait for Google Drive to sync.`,
        `「${name}」資料夾裡還沒有病人清單。請先在工作站按「☁ 推送至線上資料庫」，並等 Google Drive 同步完成。`]
      : [`This Google account has no "${name}" folder in its Drive. Please check that you signed in with the account that stores the database.`,
        `這個 Google 帳號的雲端硬碟裡沒有「${name}」資料夾。請確認登入的是 B 帳號。`], 'nodb');
  }
  // 每次都重新查檔案 ID：工作站剛同步完，按「重新整理」就要拿到最新的
  async function progress(signal) {
    if (!rootId) return null;
    const { files } = await list(`name = 'dx_progress.json' and ${quote(rootId)} in parents and trashed = false`, { orderBy: 'modifiedTime desc', pageSize: 5 });
    if (!files.length) return null;
    return getJson(`${API}files/${encodeURIComponent(files[0].id)}?alt=media`, signal);
  }
  async function json(path, signal) {
    return JSON.parse(await (await blob(path, { signal })).text());
  }
  function logout() {
    const old = token;
    token = '';
    email = '';
    forget();
    if (old && window.google) google.accounts.oauth2.revoke(old, () => {});              // 請 Google 讓這個通行碼立刻失效
  }

  const Drive = {
    login, connect, json, progress, blob, logout,
    url: (kind, path, options) => caches[kind].get(path, options),
    forget: () => { token = ''; forget(); },
    onExpired: null,
    onEmail: null,
    get signedIn() { return !!token; },
  };
  window.Drive = Drive;
})();
