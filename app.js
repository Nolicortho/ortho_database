/* 線上患者資料庫：待辦進度、清單、搜尋、六種檢視、燈箱、畫筆。全部只讀。
   病人資料只放在下面的變數和畫面上，不寫進 localStorage，也不放在網址（瀏覽器紀錄會留下姓名）。
   介面文字都寫成一對 ['English', '中文']，用 I18N.set 或下面的 tag() 放上畫面，切換語言時由 i18n.js 換字，不用重畫。 */
(function () {
  // 格式 v年.月.日；同一天再更新就在後面加 .1、.2。更新時，index.html 裡的 ?v= 也要一起改，瀏覽器才不會用舊檔。
  window.DB_VERSION = 'v2026.12.31.6';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CN = {
    IF: ['Frontal IO', '口內正面'],
    OJ: ['Overjet', '口內 OJ'],
    UO: ['Upper Occlusal', '上咬合面'],
    LO: ['Lower Occlusal', '下咬合面'],
    RB: ['Right Buccal', '右側頰側'],
    LB: ['Left Buccal', '左側頰側'],
    EF: ['Frontal', '口外正面'],
    ES: ['Smile', '口外微笑'],
    E45: ['45°', '口外 45°'],
    E45S: ['45° Smile', '45° 微笑'],
    EL: ['Profile', '口外側面'],
    ELS: ['Profile Smile', '側面微笑'],
    EX: ['Extraoral / Other', '口外／其他'],
    XP: ['Pano', 'Pano'],
    XC: ['Ceph', 'Ceph'],
    XH: ['Hand-Wrist', 'Hand wrist'],
  };
  const ORDER = ['EF', 'ES', 'E45', 'E45S', 'EL', 'ELS', 'EX', 'RB', 'IF', 'LB', 'OJ', 'UO', 'LO', 'XP', 'XC', 'XH'];
  const MODES = [
    ['all', ['Timeline (All)', '時間軸（全部）']],
    ['five', ['Intraoral (5)', '口內五張']],
    ['extra', ['Extraoral', '口外']],
    ['one', ['Single View', '單一角度']],
    ['cmp', ['Before / After', '前後比較']],
    ['model', ['3D Models', '模型']],
  ];
  const ARCH = { upper: ['Upper', '上顎'], lower: ['Lower', '下顎'] };
  const TAGS = { 代表病例: ['Showcase case', '代表病例'] };       // 其他標籤本來就是英文；自己新增的標籤照原樣顯示
  const NO_DATE = ['Unknown date', '日期不明'];
  const NO_CLASS = ['Unclassified', '未分類'];

  // ---------- 雙語文字 ----------
  const tr = I18N.t;
  const two = make => [make(0), make(1)];                // make(0) 英文、make(1) 中文
  const word = (pair, i) => (Array.isArray(pair) ? pair[i] : String(pair ?? ''));
  // 接成一行，空的跳過
  const join = (...parts) => two(i => parts.map(p => word(p, i)).filter(Boolean).join(i ? '　' : ' · '));
  // 元素的雙語屬性；attr 不填＝元素的文字
  function langs(pair, attr) {
    const end = attr ? '-' + attr : '';
    const both = Array.isArray(pair) ? ` data-en${end}="${esc(pair[0])}" data-zh${end}="${esc(pair[1])}"` : '';
    return both + (attr ? ` ${attr}="${esc(tr(pair))}"` : '');
  }
  // 一個只有文字的元素。pair 是一個字串時（姓名、日期）就照原樣，切換語言不會動它
  const tag = (name, attrs, pair) => `<${name}${attrs ? ' ' + attrs : ''}${langs(pair)}>${esc(tr(pair))}</${name}>`;
  const tagName = t => TAGS[t] || t;
  const fault = pair => Object.assign(new Error(pair[1]), { pair });
  const problem = e => e.pair || e.message;

  let DB = null;                                         // index_latest.json
  let P = null;                                          // 正在看的病人
  const filter = new Set();                              // 點了哪些標籤
  let dups = new Map();                                  // 病歷號重複的病人：代號 → 同編號的其他人
  let mode = 'all';
  let seq = 0;                                           // 每次換病人、登出加 1；舊的讀完了也不會畫上來
  let stop = new AbortController();                      // 換病人時，沒下載完的取消
  let ui = {};                                           // 這位病人的畫面狀態（展開哪幾天、比較哪兩次…）
  let who = '';                                          // 登入的帳號（讓醫師確認是 B 帳號）
  let docs = [];                                         // 開過的 PDF：[{ url, tab }]
  let photos = [];                                       // 目前畫面上的照片，順序和 data-i 一樣

  document.querySelectorAll('.ver').forEach(e => { e.textContent = window.DB_VERSION; });
  const gone = e => e.name === 'AbortError' || e.code === 'expired';                     // 取消的、要重新登入的：不用另外顯示錯誤

  // ---------- 登入、登出 ----------
  async function enter(button, say) {
    button.disabled = true;
    say(['Please sign in to Google in the pop-up window…', '請在跳出的視窗登入 Google…']);
    try {
      await Drive.login();
      say(['Loading database…', '讀取資料庫…']);
      const data = await Drive.connect();
      if (!Array.isArray(data.patients)) throw fault(['The patient list is not in the right format. Please push it again from the workstation.', '病人清單的格式不對，請在工作站重新推送一次。']);
      DB = data;
      dups = findDuplicates(DB.patients);
      say('');
      return true;
    } catch (e) {
      say(e.name === 'AbortError' ? '' : problem(e));
      return false;
    } finally {
      button.disabled = false;
    }
  }
  $('btnLogin').onclick = async () => {
    if (!await enter($('btnLogin'), t => { I18N.set($('loginMsg'), t); })) return;
    $('login').hidden = true;
    $('app').hidden = false;
    showStamp();
    showHome();
    firstPage();
  };
  function wipe(message) {                               // 清掉畫面和記憶體裡的病人資料
    seq += 1;
    stop.abort();
    stop = new AbortController();
    closeBox();
    if (window.ModelView) ModelView.close();
    dropPens();
    docs.forEach(d => {
      URL.revokeObjectURL(d.url);
      if (d.tab && !d.tab.closed) d.tab.close();
    });
    docs = [];
    DB = null;
    dups = new Map();
    who = '';
    P = null;
    ui = {};
    photos = [];
    mode = 'all';
    setDrawer(false);                                    // 打的字、標籤、名單也清掉
    clearTodo();
    setPage('db');
    $('main').replaceChildren();
    ['when', 'email', 'lbc', 'againMsg'].forEach(id => { I18N.set($(id), ''); });                  // 連 data-en／data-zh 一起清掉
    if ($('again').open) $('again').close();
    $('app').hidden = true;
    $('login').hidden = false;
    I18N.set($('loginMsg'), message);
  }
  function logout() {
    Drive.logout();
    wipe(['Signed out. The screen and all data have been cleared.', '已登出，畫面和資料都清掉了。']);
  }
  $('btnLogout').onclick = logout;
  document.querySelectorAll('.lang').forEach(b => { b.onclick = I18N.toggle; });
  $('againOut').onclick = logout;
  // 離開這個網頁（換網址、按上一頁）：先清乾淨，按「上一頁」回來也看不到
  window.addEventListener('pagehide', () => {
    Drive.forget();
    wipe('');
  });
  Drive.onEmail = email => {
    who = email;
    if (DB) $('email').textContent = who;
  };
  Drive.onExpired = () => {
    if ($('app').hidden || $('again').open) return;
    setDrawer(false);
    clearTodo();
    $('again').showModal();
  };
  $('again').addEventListener('cancel', e => e.preventDefault());
  $('againIn').onclick = async () => {
    if (!await enter($('againIn'), t => { I18N.set($('againMsg'), t); })) return;
    $('again').close();
    showStamp();
    const now = P && DB.patients.find(x => x.hash === P.hash);
    if (now) openPatient(now.hash, true);
    else showHome();
    loadTodo();
  };

  function showStamp() {                                 // 上面那一列：資料更新時間、登入的帳號
    const t = new Date(DB.generated_at);
    const when = locale => t.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
    I18N.set($('when'), isNaN(t) ? '' : ['Updated: ' + when('en-GB'), '資料更新：' + when('zh-TW')]);
    $('email').textContent = who;
  }

  // ---------- 病人清單（左邊滑出來的抽屜）----------
  /* 內容和工作站的「患者資料庫」（ortho_suite 的 timeline.html）左邊那一欄一樣：邊打字邊找、標籤篩選、人數、名單。
     工作站改了搜尋方式，這裡也要跟著改。
     選了病人、收起來、登出、登入過期，都會把打的字、標籤、名單清掉（resetFind）。 */

  const LIST_MAX = 600;                                  // 最多列幾位，和工作站一樣

  function drawTags() {
    const used = DB.tags_used || {};
    const all = [...new Set([...(DB.tags_preset || []), ...Object.keys(used)])];
    $('tagf').innerHTML = all.map(t => {
      const count = used[t] ? ` <small>${used[t]}</small>` : '';
      return `<button type="button" class="chip ${filter.has(t) ? 'on' : ''}" aria-pressed="${filter.has(t)}" data-t="${esc(t)}">${tag('span', '', tagName(t))}${count}</button>`;
    }).join('');
  }
  // 工作站比對「姓名 病歷號 資料夾名稱」；線上沒有資料夾名稱，用病歷號、姓名、[診所] 排成一樣的
  function matches(p, text) {
    const serial = p.serial || '';
    const target = `${p.name} ${serial} ${serial} ${p.name} [${p.clinic || ''}]`;
    return !text || target.toLowerCase().includes(text);
  }
  function drawList() {
    const text = $('q').value.trim().toLowerCase();
    const rows = DB.patients.filter(p => matches(p, text) && [...filter].every(t => p.tags.includes(t)));
    const count = `${rows.length} / ${DB.patients.length}`;
    const chosen = i => [...filter].map(t => word(tagName(t), i));
    I18N.set($('pcount'), filter.size
      ? [`${count} patients (tags: ${chosen(0).join(' + ')})`, `${count} 位（標籤：${chosen(1).join('＋')}）`]
      : [`${count} patients`, `${count} 位`]);
    $('plist').innerHTML = rows.slice(0, LIST_MAX).map(row).join('') || tag('div', 'class="empty"', ['No matching patients', '沒有符合的病人']);
  }
  function row(p) {
    const about = `${p.serial || ''}${p.clinic ? ' [' + p.clinic + ']' : ''}${p.has_pdf ? ' 📄' : ''}${p.has_stl ? ' 🦷' : ''}`;
    const tags = p.tags.map(t => tag('span', 'class="chip"', tagName(t))).join('');
    return `<button type="button" class="pi ${P && P.hash === p.hash ? 'on' : ''}" data-h="${esc(p.hash)}">${tag('b', '', p.name)} ${tag('span', 'class="sub"', about)}${dupBadge(p)}
      ${tags ? `<div class="tg">${tags}</div>` : ''}</button>`;
  }
  // 病歷號重複的提醒，規則和工作站一樣：同編號，而且同診所或其中一位沒寫診所
  function findDuplicates(patients) {
    const clinic = p => (p.clinic || '').trim().toUpperCase(), bySerial = new Map(), found = new Map();
    patients.forEach(p => { if (p.serial) bySerial.set(p.serial, [...(bySerial.get(p.serial) || []), p]); });
    bySerial.forEach(same => same.forEach(p => {
      const others = same.filter(x => x !== p && (!clinic(x) || !clinic(p) || clinic(x) === clinic(p)));
      if (others.length) found.set(p.hash, others);
    }));
    return found;
  }
  function dupBadge(p) {
    const others = dups.get(p.hash);
    if (!others) return '';
    const names = others.map(x => x.name + (x.clinic ? ` [${x.clinic}]` : ''));
    const tip = [`Chart ID ${p.serial} is used more than once. Photos are kept apart. Also used by: ${names.join(', ')}. Please fix the folder name on the workstation.`,
      `病歷號 ${p.serial} 有重複，照片已經分開。同編號的還有：${names.join('、')}。請在工作站修改病歷資料夾名稱。`];
    return ` <span class="dup"${langs(['⚠ Duplicate ID', '⚠ 編號重複'])}${langs(tip, 'title')}>${tr(['⚠ Duplicate ID', '⚠ 編號重複'])}</span>`;
  }
  $('q').oninput = () => { if (DB) drawList(); };
  $('tagf').onclick = e => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    if (!filter.delete(b.dataset.t)) filter.add(b.dataset.t);
    drawTags();
    drawList();
  };
  $('plist').onclick = e => {
    const b = e.target.closest('[data-h]');
    if (!b) return;
    const { h } = b.dataset;
    moved = true;
    setDrawer(false);
    setPage('db');
    openPatient(h);
  };

  // ---------- 抽屜的開關 ----------
  function resetFind() {
    $('q').value = '';
    filter.clear();
    $('tagf').replaceChildren();
    $('plist').replaceChildren();
    I18N.set($('pcount'), '');
  }
  const drawerOpen = () => $('app').classList.contains('finding');
  function setDrawer(on) {
    resetFind();
    $('app').classList.toggle('finding', on);
    [$('btnFind'), $('navFind')].forEach(b => {
      b.classList.toggle('on', on && b.id === 'navFind');
      b.setAttribute('aria-expanded', on);
    });
    setInert();
  }
  function openFind() {
    moved = true;
    setDrawer(true);
    drawTags();
    drawList();
    $('plist').scrollTop = 0;
    $('q').focus();
  }
  function closeFind() {
    if (!drawerOpen()) return;
    setDrawer(false);
    (PHONE.matches ? $('navFind') : $('btnFind')).focus();
  }
  function showHome() {                                  // 還沒選病人：抽屜先收著，主畫面放一顆按鈕
    P = null;
    setDrawer(false);
    $('main').innerHTML = `<div class="empty home">${tag('p', '', ['No patient selected yet', '還沒有選病人'])}
      ${tag('button', 'type="button" class="primary" id="homeFind"', ['Search patients', '搜尋患者'])}</div>`;
    $('homeFind').onclick = openFind;
  }
  $('btnFind').onclick = () => (drawerOpen() ? closeFind() : openFind());
  $('navFind').onclick = $('btnFind').onclick;
  $('findShut').onclick = closeFind;
  $('veil').onclick = closeFind;
  // 用 capture 比畫筆、模型工具先收到按鍵：抽屜開著時按 Esc 只會關抽屜
  window.addEventListener('keydown', e => {
    if ($('app').hidden || $('again').open || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape' && drawerOpen()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeFind();
    } else if (e.key === '/' && canSlash(e)) {
      e.preventDefault();
      openFind();
    }
  }, true);
  function canSlash(e) {                                 // 「/」打開抽屜：正在打字、照片放大、模型放大時不用
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return false;
    return !drawerOpen() && $('lb').hidden && !document.querySelector('#btTool.full');
  }

  // ---------- 分頁：待辦進度、患者資料庫 ----------
  /* 待辦進度蓋在患者資料庫上面（不是換掉），所以切來切去，病人、照片、3D 模型都還在原來的地方。 */
  const PHONE = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');      // 直的、橫的手機；和 app.css 的手機版面一樣
  let page = 'db';
  let moved = false;                                     // 登入後自己換過畫面，就不要再自動跳頁
  function setPage(name) {
    page = name;
    $('todo').hidden = name !== 'todo';
    document.querySelectorAll('[data-page]').forEach(b => {
      b.classList.toggle('on', b.dataset.page === name);
      b.setAttribute('aria-current', b.dataset.page === name ? 'page' : 'false');
    });
    setInert();
  }
  function setInert() {                                  // 被蓋住的畫面不能操作
    $('main').inert = drawerOpen() || page === 'todo';
    $('todo').inert = drawerOpen();
  }
  document.querySelectorAll('[data-page]').forEach(b => {
    b.onclick = () => {
      moved = true;
      if (drawerOpen()) setDrawer(false);
      setPage(b.dataset.page);
    };
  });

  // ---------- 待辦進度：每位待診斷病人還缺哪幾項 ----------
  /* 資料是工作站同步過來的 dx_progress.json，和工作站首頁的 5 個通知點點同一份計算。這裡只顯示，不重新判斷。
     只放在記憶體；登出、登入過期、離開網頁都要清掉（clearTodo）。 */
  const MARKS = [['ceph', 'Ceph'], ['bolton', 'Bolton'], ['dx', 'Dx'], ['tx', 'Tx'], ['handout', 'Handout']];
  const WEEK = 7;                                        // 幾天內要聽報告：琥珀色
  const HOT = 3;                                         // 幾天內要聽報告：紅色
  let PROGRESS = null;
  let pick = 'all';                                      // 選了哪一顆篩選
  let todoTurn = 0;

  function clearTodo() {
    todoTurn += 1;
    PROGRESS = null;
    pick = 'all';
    $('tq').value = '';
    ['todoSum', 'todoPick', 'todoList'].forEach(id => { $(id).replaceChildren(); });
    ['todoWhen', 'todoMsg'].forEach(id => { I18N.set($(id), ''); });
    document.querySelectorAll('.badge').forEach(b => {
      b.textContent = '';
      b.hidden = true;
    });
    $('todoBody').hidden = true;
    $('todoLoad').disabled = false;
  }
  // 讀不到回傳 false；還沒有檔案、讀好了都是 true
  async function loadTodo() {
    const mine = ++todoTurn;
    $('todoLoad').disabled = true;
    I18N.set($('todoMsg'), ['Loading…', '讀取中…']);
    try {
      const data = await Drive.progress();
      if (mine !== todoTurn) return false;
      if (data && !Array.isArray(data.items)) throw fault(['The progress file is not in the right format. Please open the workstation once to sync it again.', '待辦進度的格式不對，請打開工作站，讓它重新同步一次。']);
      PROGRESS = data;
      I18N.set($('todoMsg'), '');
      drawTodo();
      return true;
    } catch (e) {
      if (mine === todoTurn) I18N.set($('todoMsg'), gone(e) ? '' : problem(e));
      return false;
    } finally {
      if (mine === todoTurn) $('todoLoad').disabled = false;
    }
  }
  // 手機登入後先看待辦進度；沒有待辦就回到患者資料庫
  async function firstPage() {
    moved = false;
    setPage(PHONE.matches ? 'todo' : 'db');
    const ok = await loadTodo();
    if (ok && !moved && page === 'todo' && !(PROGRESS && PROGRESS.items.length)) setPage('db');
  }
  $('todoLoad').onclick = loadTodo;

  const lacks = (x, m) => !(x.milestones && x.milestones[m] === true);
  const lacking = x => MARKS.filter(([m]) => lacks(x, m));
  // 離聽報告還有幾天。用今天重新算，檔案放了幾天也不會錯；沒有日期是 null
  function daysLeft(x) {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x.due || '');
    if (!day) return null;
    const now = new Date();
    return Math.round((new Date(+day[1], day[2] - 1, +day[3]) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  }
  const within = (x, days) => daysLeft(x) !== null && daysLeft(x) <= days;                  // 包含已經過期的
  const PICKS = { all: () => true, week: x => within(x, WEEK), none: x => daysLeft(x) === null };
  const isPicked = (x, id) => (PICKS[id] ? PICKS[id](x) : lacks(x, id));

  function drawTodo() {
    const items = PROGRESS ? PROGRESS.items : [], counts = (PROGRESS && PROGRESS.counts) || {};
    document.querySelectorAll('.badge').forEach(b => {
      b.textContent = String(items.length);
      b.hidden = !items.length;
    });
    const t = new Date(PROGRESS ? PROGRESS.generated_at : NaN), pad = n => String(n).padStart(2, '0');
    const at = isNaN(t) ? '' : `${t.getFullYear() === new Date().getFullYear() ? '' : t.getFullYear() + '/'}${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
    I18N.set($('todoWhen'), at ? [`Updated ${at}`, `更新於 ${at}`] : '');
    $('todoBody').hidden = !items.length;
    if (!items.length) {
      $('todoList').innerHTML = PROGRESS
        ? `<div class="card empty">${tag('b', 'class="fine"', ['No pending diagnosis ✓', '目前沒有待辦診斷項目 ✓'])}</div>`
        : `<div class="card empty">${tag('b', '', ['No progress data yet', '還沒有待辦進度'])}${tag('p', '',
          ['Open ortho_suite on the workstation and keep Google Drive running. It will appear here automatically.', '在工作站打開 ortho_suite，並讓 Google Drive 保持同步，這裡就會自動出現。'])}</div>`;
      return;
    }
    const open = items.reduce((n, x) => n + lacking(x).length, 0);
    const box = (number, name, look = '') => `<div class="kpi ${look}"><b>${esc(number)}</b>${tag('span', '', name)}</div>`;
    const soon = items.filter(PICKS.week).length, look = items.some(x => within(x, HOT)) ? 'late' : soon ? 'soon' : '';
    $('todoSum').innerHTML = box(counts.dx ?? items.length, ['To diagnose', '待診斷']) + box(soon, ['Consult within 7 d', '7 天內聽報告'], look) + box(open, ['Steps left', '總待補項目'])
      + (counts.file > 0 ? box(counts.file, ['To archive', '待歸檔']) : '');
    drawPicks();
    drawCards();
  }
  function drawPicks() {
    const count = id => PROGRESS.items.filter(x => isPicked(x, id)).length;
    if (!count(pick)) pick = 'all';                      // 重新整理後那一類已經沒有人了
    const all = [['week', ['Within 7 d', '7天內聽報告']], ['all', ['All', '全部']], ...MARKS.map(([m, name]) => [m, [`Needs ${name}`, `缺 ${name}`]]), ['none', ['No date', '未排日期']]]
      .map(([id, name]) => [id, name, count(id)]).filter(([id, , n]) => n || !['week', 'none'].includes(id));
    $('todoPick').innerHTML = all.map(([id, name, n]) =>
      `<button type="button" class="chip ${pick === id ? 'on' : ''}" aria-pressed="${pick === id}" data-pick-todo="${id}">${tag('span', '', two(i => `${name[i]} (${n})`))}</button>`).join('');
  }
  function drawCards() {
    const text = $('tq').value.trim().toLowerCase();
    const rows = PROGRESS.items.filter(x => isPicked(x, pick)
      && (!text || `${x.name} ${x.code || ''} [${x.clinic || ''}]`.toLowerCase().includes(text)));
    $('todoList').innerHTML = rows.map(card).join('') || tag('div', 'class="empty"', ['No matching patients', '沒有符合的病人']);
  }
  function dueTag(x) {                                   // 用手機今天的日期算，不用檔案裡的 days_left（隔天就不對了）
    const left = daysLeft(x);
    if (left === null) return tag('span', 'class="due none"', ['No consult date', '未排聽報告日']);
    const day = x.due.slice(5).split('-').map(Number).join('/');
    if (left < 0) return tag('span', 'class="due late"', [`⚠ Overdue by ${-left}d (${day})`, `⚠ 聽報告已過 ${-left} 天（${day}）`]);
    if (left <= HOT) return tag('span', 'class="due hot"', [`⚠ Consult ${left ? `in ${left}d` : 'today'} (${day})`, `⚠ ${left ? `剩 ${left} 天` : '今天'}聽報告（${day}）`]);
    return tag('span', `class="due ${left <= WEEK ? 'soon' : ''}"`, [`Consult in ${left}d (${day})`, `聽報告 ${day}・剩 ${left} 天`]);
  }
  function card(x) {
    const age = /^(\d+)y (\d+)m$/.exec(x.age || ''), M = x.milestones || {}, left = lacking(x).length;
    const about = join(x.code || '', x.date || '', age ? [`${age[1]}y ${age[2]}m`, `${age[1]} 歲 ${age[2]} 個月`] : '');
    const half = M.handout_pdf === true && M.handout_nolic !== true ? ['no .nolic', '缺 .nolic'] : M.handout_nolic === true && M.handout_pdf !== true ? ['no PDF', '缺 PDF'] : '';
    const marks = MARKS.map(([m, name]) => {
      const need = lacks(x, m), more = m === 'handout' && need && half ? tag('small', '', half) : '';
      return `<span class="mark ${need ? 'need' : 'done'}" role="listitem"${langs(need ? [`${name}: not done`, `${name}：未完成`] : [`${name}: done`, `${name}：完成`], 'title')}>${need ? '' : '✓ '}${name}${more}</span>`;
    }).join('');
    const online = DB.patients.some(p => p.hash === x.hash);
    return `<article class="tcard ${within(x, HOT) ? 'hot' : ''}"><div class="thead"><div><b class="tname">${esc(x.name)}</b>${x.clinic ? ` <span class="chip">${esc(x.clinic)}</span>` : ''} ${tag('span', 'class="sub"', about)}</div>
      ${online ? tag('button', `type="button" class="go" data-go="${esc(x.hash)}"`, ['Records →', '病歷 →']) : ''}</div>
      ${dueTag(x)}<div class="marks" role="list">${marks}</div>${left ? '' : tag('div', 'class="fine"', ['✓ All 5 steps done', '✓ 5 項皆已完成'])}${x.note ? `<p class="noted">${esc(x.note)}</p>` : ''}</article>`;
  }
  $('tq').oninput = () => { if (PROGRESS) drawCards(); };
  $('todoPick').onclick = e => {
    const b = e.target.closest('[data-pick-todo]');
    if (!b || !PROGRESS) return;
    pick = b.dataset.pickTodo;
    drawPicks();
    drawCards();
    const on = $('todoPick').querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  $('todoList').onclick = e => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    moved = true;
    setPage('db');
    openPatient(b.dataset.go);
  };

  // ---------- 一位病人 ----------
  async function openPatient(hash, keep) {
    const mine = ++seq;
    stop.abort();
    stop = new AbortController();
    dropPens();
    closeBox();
    if (window.ModelView) ModelView.close();
    $('main').innerHTML = tag('div', 'class="empty"', ['Loading…', '讀取中…']);
    $('main').scrollTop = 0;
    let data;
    try {
      data = await Drive.json(`patients/${hash}.json`, stop.signal);
    } catch (e) {
      if (mine === seq && !gone(e)) $('main').innerHTML = tag('div', 'class="empty"', problem(e));
      if (mine === seq && e.code === 'expired') P = { hash };                       // 重新登入後接著開這位
      return;
    }
    if (mine !== seq) return;
    const same = keep && P && P.hash === hash && P.sessions;
    P = data;
    if (!same) {
      const n = P.sessions.length;
      ui = { open: new Set(P.sessions.filter((s, i) => i === 0 || i >= n - 2).map(s => s.date || '')), view: 'IF', angles: ['IF'], a: 0, b: null, day: null, picks: {}, pen: false };
      if (mode === 'model') mode = 'all';                // 換病人：先看照片，不自動下載模型
    }
    drawPatient();
  }
  function monthText(s) {
    if (s.fu != null) return [`F/U ${s.fu} mo`, `F／U ${s.fu} 個月`];
    if (s.label && /W$/.test(s.label)) {
      const weeks = parseInt(s.label, 10);
      return [`Tx ${weeks} wk`, `治療 ${weeks} 週`];
    }
    if (s.months == null) return '';
    if (s.months < 0) {
      const before = (-s.months).toFixed(1);
      return [`Pre-tx ${before} mo`, `治療前 ${before} 個月`];
    }
    return s.months === 0 ? ['Tx Start', '治療開始'] : [`Tx ${s.months} mo`, `治療 ${s.months} 個月`];
  }
  const stageText = s => (s.stages.length ? [s.stages.join(', '), s.stages.join('・')] : '');
  function duration() {
    const dates = P.sessions.map(s => s.date).filter(Boolean), last = P.end || dates[dates.length - 1];
    if (!P.start || !last || last < P.start) return '';
    const months = ((new Date(last) - new Date(P.start)) / 864e5 / 30.4375).toFixed(1);
    return [`${months} mo${P.end ? '' : ' (to last record)'}`, `${months} 個月${P.end ? '' : '（到最後一次紀錄）'}`];
  }
  function drawPatient() {
    const total = P.sessions.reduce((n, s) => n + s.files.length, 0);
    const none = ['Not recorded', '沒有紀錄'];
    const fact = (name, value) => `<div>${tag('span', '', name)} ${tag('b', '', value)}</div>`;
    $('main').innerHTML = `<div class="card"><h1>${esc(P.name)}<small>${esc(P.serial || '')}${P.clinic ? ' [' + esc(P.clinic) + ']' : ''}${dupBadge(P)}</small></h1>
      <div class="facts">${fact(['Tx start', '治療開始'], P.start || none)}${fact(['Tx end', '治療結束'], P.end || (P.start ? ['In treatment', '治療中'] : none))}
        ${duration() ? fact(['Tx time', '治療時間'], duration()) : ''}${fact(['Photos', '照片'], [String(total), `${total} 張`])}</div>
      ${P.tags.length ? `<div class="tags" style="margin-top:8px">${P.tags.map(t => tag('span', 'class="chip"', tagName(t))).join('')}</div>` : ''}
      ${P.note ? `<p class="noted">${esc(P.note)}</p>` : ''}${docsHtml()}</div>
      <div class="tabs" id="modes">${MODES.map(([m, t]) => `<button data-m="${m}">${tag('span', '', t)}${m === 'model' && P.models.length ? ` (${P.models.length})` : ''}</button>`).join('')}</div><div id="view"></div>`;
    $('modes').onclick = e => {
      const b = e.target.closest('[data-m]');
      if (b) setMode(b.dataset.m);
    };
    bindDocs();
    setMode(mode);
  }
  function setMode(m) {
    mode = m;
    $('modes').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    showTab($('modes'));
    if (m !== 'model' && window.ModelView) ModelView.close();                            // 離開模型：釋放顯示卡的記憶體
    dropPens();
    ({ all: viewAll, five: viewFive, extra: viewExtra, one: viewOne, cmp: viewCompare, model: viewModel })[m]();
  }

  function showTab(tabs) {                               // 手機上分頁只有一行，可以左右滑：選到的那一個要看得到
    const on = tabs.querySelector('.on');
    if (on) tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
  }

  // ---------- 報告 ----------
  const byType = t => P.reports.filter(r => r.type === t);
  function docsHtml() {
    const pdf = byType('pdf'), pack = byType('nolic');
    if (!pdf.length && !pack.length) return '';
    // 預設最新的 Diagnosis summary；沒有才用最新的 PDF（同意書、計畫書也是 PDF）
    const first = Math.max(0, pdf.findIndex(r => /diagnosis\s*summary/i.test(r.name)));
    const menu = (id, list, on) => (list.length > 1 ? `<select id="${id}"${langs(['Choose a version', '選擇版本'], 'aria-label')}>${list.map((r, i) => `<option value="${i}" ${i === on ? 'selected' : ''}>${esc(r.mtime.slice(0, 10))}　${esc(r.name)}</option>`).join('')}</select>` : `<span class="sub">${esc(list[0].name)}</span>`);
    return `<div class="docs">${pdf.length ? `<div class="row">${tag('button', 'id="pdfGo"', ['📄 View PDF', '📄 檢視診斷 PDF'])}${tag('button', 'id="pdfSave"', ['⬇ Download', '⬇ 下載'])}${menu('pdfPick', pdf, first)}</div>` : ''}
      ${pack.length ? `<div class="row" style="margin-top:8px">${tag('button', 'id="packSave"', ['📦 Download .nolic', '📦 下載簡報檔 (.nolic)'])}${tag('a', `class="btn" href="${esc(DB_CONFIG.ORTHO_REPORT_URL)}" target="_blank" rel="noopener"`, ['↗ Open Ortho Report', '↗ 開啟 Ortho Report'])}${menu('packPick', pack, 0)}</div>` : ''}
      <p class="sub" id="docMsg" role="status" style="margin:6px 0 0"></p></div>`;
  }
  function bindDocs() {
    const pick = (id, list) => list[$(id) ? +$(id).value : 0];
    if ($('pdfGo')) {
      $('pdfGo').onclick = () => showPdf(pick('pdfPick', byType('pdf')));
      $('pdfSave').onclick = () => save(pick('pdfPick', byType('pdf')));
    }
    if ($('packSave')) $('packSave').onclick = () => save(pick('packPick', byType('nolic')));
  }
  async function getDoc(r) {
    const mine = seq, say = t => { if (mine === seq && $('docMsg')) I18N.set($('docMsg'), t); };
    say(['Downloading…', '下載中…']);
    try {
      const b = await Drive.blob(r.path, { signal: stop.signal, progress: (got, all) => say(two(i => `${i ? '下載中' : 'Downloading'} ${mb(got)}${all ? ' / ' + mb(all) : ''}`)) });
      if (mine !== seq) return null;
      say('');
      return b;
    } catch (e) {
      say(gone(e) ? '' : problem(e));
      return null;
    }
  }
  const mb = n => (n / 1048576).toFixed(1) + ' MB';
  async function showPdf(r) {
    const tab = window.open('', '_blank');               // 先開分頁再下載，不然會被當成廣告視窗擋掉
    if (!tab) {
      I18N.set($('docMsg'), ['The browser blocked the new tab. Please allow pop-ups, or press Download.', '新分頁被瀏覽器擋住了，請允許彈出式視窗，或按「下載」。']);
      return;
    }
    tab.document.title = 'PDF';
    tab.document.body.textContent = tr(['Loading PDF…', '讀取 PDF 中…']);
    const entry = { url: '', tab };
    docs.push(entry);                                    // 下載到一半登出，這個分頁也要關掉
    const b = await getDoc(r);
    if (!b) {
      tab.close();
      return;
    }
    entry.url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
    tab.location.replace(entry.url);
  }
  async function save(r) {
    const b = await getDoc(r);
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = r.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // ---------- 照片格子：看得到才下載 ----------
  const seen = new IntersectionObserver(list => list.forEach(x => {
    if (!x.isIntersecting) return;
    seen.unobserve(x.target);
    load(x.target.querySelector('img'), 'thumb', photos[+x.target.dataset.i].f.thumb);
  }), { root: $('main'), rootMargin: '300px' });
  async function load(img, kind, path) {
    const box = img.closest('.ph');
    try {
      const url = await Drive.url(kind, path, { signal: stop.signal });
      if (img.isConnected) img.src = url;
    } catch (e) {
      if (!gone(e) && box) {
        box.classList.add('fail');
        I18N.set(box, problem(e), 'title');
      }
    }
  }
  function photo(f, s, label) {
    photos.push({ f, s });
    return `<div class="ph" data-i="${photos.length - 1}" title="${esc(f.name)}"><img${langs(CN[f.cls] || ['Photo', '照片'], 'alt')}>${label ? tag('span', 'class="cl"', CN[f.cls] || NO_CLASS) : ''}</div>`;
  }
  function show(html) {
    seen.disconnect();
    $('view').innerHTML = html;
  }
  function watch(root) {
    root.querySelectorAll('.ph[data-i]').forEach(el => seen.observe(el));
  }
  function start() {                                     // 每種檢視開始時：清掉上一種的照片清單
    photos = [];
  }
  $('main').addEventListener('click', e => {
    const el = e.target.closest('#view .ph[data-i]');
    if (el && !e.target.closest('.penning')) openBox(+el.dataset.i);
  });
  const byClass = (s, c) => s.files.filter(f => f.cls === c);
  const sorted = s => [...s.files].sort((a, b) => ORDER.indexOf(a.cls) - ORDER.indexOf(b.cls) || a.name.localeCompare(b.name));
  const nothing = () => tag('div', 'class="empty"', ['This patient has no photos of this kind', '這位病人沒有這類照片']);

  // ---------- 1 時間軸（全部）----------
  function viewAll() {
    start();
    show(`<div class="row" style="margin-bottom:8px">${tag('button', 'data-all="1"', ['Expand all', '全部展開'])}${tag('button', 'data-all=""', ['Collapse all', '全部收合'])}${tag('span', 'class="sub"', ['Click a date to expand or collapse', '點日期可以展開／收合'])}</div>`
      + P.sessions.map((s, i) => {
        const kind = s.fu != null ? 'fu' : s.months == null || s.months < 0 ? 'pre' : '';
        const model = s.date && P.models.some(g => g.date === s.date) ? tag('button', `class="pill stl" data-stl="${esc(s.date)}"`, ['🦷 Models', '🦷 模型']) : '';
        const open = ui.open.has(s.date || '');
        return `<div class="sess ${open ? '' : 'closed'}" data-s="${i}"><div class="sh ${kind}"><span class="ar">▾</span>${tag('b', '', s.date || NO_DATE)}
          ${s.stages.length ? tag('span', 'class="pill"', stageText(s)) : ''}${monthText(s) ? tag('span', `class="pill ${s.fu != null ? 'fu' : 'mo'}"`, monthText(s)) : ''}${model}
          ${tag('span', 'class="cnt"', [`${s.files.length} ${s.files.length === 1 ? 'photo' : 'photos'}`, `${s.files.length} 張`])}</div><div class="thumbs"></div></div>`;
      }).join('') + (P.sessions.length ? '' : nothing()));
    const boxes = [...$('view').querySelectorAll('.sess')];
    const list = P.sessions.map(s => sorted(s).map(f => ({ f, s })));
    photos = list.flat();                                // 燈箱可以一路翻到沒展開的日期
    let first = 0;
    boxes.forEach((el, i) => {
      el.first = first;
      first += list[i].length;
      if (!el.classList.contains('closed')) unfold(el);
    });
    function unfold(el) {                                // 第一次展開才放照片
      const box = el.querySelector('.thumbs');
      if (box.childElementCount) return;
      box.innerHTML = list[+el.dataset.s].map(({ f }, n) => `<div class="ph" data-i="${el.first + n}" title="${esc(f.name)}"><img alt="">${tag('span', 'class="cl"', CN[f.cls] || NO_CLASS)}</div>`).join('');
      watch(box);
    }
    function toggle(el, open) {
      const day = P.sessions[+el.dataset.s].date || '';
      el.classList.toggle('closed', !open);
      if (open) {
        ui.open.add(day);
        unfold(el);
      } else ui.open.delete(day);
    }
    $('view').onclick = e => {
      const stl = e.target.closest('[data-stl]'), all = e.target.closest('[data-all]'), head = e.target.closest('.sh');
      if (stl) {
        ui.day = stl.dataset.stl;
        setMode('model');
      } else if (all) boxes.forEach(el => toggle(el, !!all.dataset.all));
      else if (head) toggle(head.parentElement, head.parentElement.classList.contains('closed'));
    };
  }

  // ---------- 2、3 口內五張、口外：每次回診一列 ----------
  function viewRows(cols) {
    start();
    const grid = `style="grid-template-columns:minmax(84px,130px) repeat(${cols.length},1fr);--n:${cols.length}"`;
    const rows = P.sessions.filter(s => cols.some(c => byClass(s, c).length)).map(s => `<div class="sess"><div class="grid" ${grid}>
      <div class="day">${tag('b', '', s.date || NO_DATE)}<br>${tag('span', '', stageText(s))}<br>${tag('span', 'class="mo-t"', monthText(s))}</div>
      ${cols.map(c => (byClass(s, c)[0] ? photo(byClass(s, c)[0], s, true) : `<div class="none">—${tag('span', 'class="cl"', CN[c])}</div>`)).join('')}</div></div>`).join('');
    show(rows ? `<div class="sess grid-names"><div class="grid" ${grid}><div></div>${cols.map(c => tag('div', 'class="hd"', CN[c])).join('')}</div></div>${rows}` : nothing());
    $('view').onclick = null;
    watch($('view'));
  }
  const viewFive = () => viewRows(['RB', 'IF', 'LB', 'UO', 'LO']);
  const viewExtra = () => viewRows(['EF', 'ES', 'E45', 'EL', 'EX']);

  // ---------- 4 單一角度 ----------
  function viewOne() {
    start();
    const have = ORDER.filter(c => P.sessions.some(s => byClass(s, c).length));
    if (!have.length) {
      show(nothing());
      return;
    }
    const c = have.includes(ui.view) ? ui.view : have.includes('IF') ? 'IF' : have[0];
    show(`<div class="tabs">${have.map(x => tag('button', `data-v="${x}" class="${x === c ? 'on' : ''}"`, CN[x])).join('')}</div><div class="one">${P.sessions.map(s => byClass(s, c).map(f =>
      `<figure>${photo(f, s)}<figcaption><b>${esc(s.date || '')}</b>${tag('span', 'class="mo-t"', monthText(s))}${tag('span', 'class="sub"', stageText(s))}</figcaption></figure>`).join('')).join('')}</div>`);
    showTab($('view').querySelector('.tabs'));
    $('view').onclick = e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      ui.view = b.dataset.v;
      viewOne();
    };
    watch($('view'));
  }

  // ---------- 5 前後比較 ----------
  function viewCompare() {
    start();
    dropPens();
    const S = P.sessions.filter(s => s.files.length);
    if (!S.length) {
      show(nothing());
      return;
    }
    if (ui.b == null || ui.b >= S.length) ui.b = S.length - 1;
    if (ui.a >= S.length) ui.a = 0;
    const have = ORDER.filter(c => S.some(s => byClass(s, c).length));
    ui.angles = ui.angles.filter(c => have.includes(c));
    if (!ui.angles.length && have.length) ui.angles = [have.includes('IF') ? 'IF' : have[0]];
    const options = v => S.map((s, i) => tag('option', `value="${i}"${i === v ? ' selected' : ''}`, join(s.date || NO_DATE, stageText(s), monthText(s)))).join('');
    const side = (c, s) => {
      const f = byClass(s, c)[0];
      return f ? photo(f, s).replace('</div>', `${tag('span', 'class="cap"', join(s.date || NO_DATE, monthText(s)))}</div>`)
        : tag('div', 'class="none"', [`No ${CN[c][0]} photo at this visit`, `這次沒有 ${CN[c][1]}`]);
    };
    show(`<div class="card"><div class="row">${tag('span', '', ['Before', '前'])}<select id="ca">${options(ui.a)}</select>${tag('span', '', ['After', '後'])}<select id="cb">${options(ui.b)}</select>${tag('button', `id="cPen"${langs(['Lines are not saved and are cleared when the photo changes.', '畫的線不會存檔，換照片就清掉。'], 'title')}`, ['✏ Draw', '✏ 畫筆'])}</div>
      <div class="tabs" style="margin-top:10px">${have.map(c => tag('button', `data-cv="${c}" class="${ui.angles.includes(c) ? 'on' : ''}"`, CN[c])).join('')}</div>
      ${tag('span', 'class="sub"', ['You can choose several views (for example, all five intraoral views).', '角度可以多選（例如口內五張全選）'])}</div>
      <div id="cmpBox">${ui.angles.map(c => `${tag('h3', 'class="cmp-h"', CN[c])}<div class="cmp">${side(c, S[ui.a])}${side(c, S[ui.b])}</div>`).join('') || nothing()}<div id="penDock"></div></div>`);
    $('view').querySelectorAll('.ph[data-i]').forEach(el => load(el.querySelector('img'), 'big', photos[+el.dataset.i].f.big));
    $('ca').onchange = e => { ui.a = +e.target.value; viewCompare(); };
    $('cb').onchange = e => { ui.b = +e.target.value; viewCompare(); };
    $('cPen').onclick = () => {
      ui.pen = !ui.pen;
      penCompare();
    };
    $('view').onclick = e => {
      const b = e.target.closest('[data-cv]');
      if (!b) return;
      const c = b.dataset.cv;                            // 新選的排在最後面，和工作站一樣
      ui.angles = ui.angles.includes(c) ? ui.angles.filter(x => x !== c) : [...ui.angles, c];
      if (!ui.angles.length) ui.angles = [c];
      viewCompare();
    };
    if (ui.pen) penCompare();
  }
  async function penCompare() {
    const box = $('cmpBox');
    if (ui.pen && !box.board) {
      try {
        await needs(['draw_overlay.js']);
      } catch (e) {
        ui.pen = false;
        alert(tr(problem(e)));
        return;
      }
      if (!box.isConnected || box.board) return;
      box.board = board([...box.querySelectorAll('.ph[data-i]')]);
      $('penDock').append(box.board.bar);
    }
    if (!box.isConnected) return;
    $('cPen').classList.toggle('on', ui.pen);
    box.classList.toggle('penning', ui.pen);
    if (box.board) box.board.bar.hidden = !ui.pen;
  }

  // ---------- 6 模型 ----------
  function picked(g) {                                   // 醫師自己指定的上下顎只在這次有效
    const files = [g.upper, g.lower, ...g.others].filter(Boolean), saved = ui.picks[g.date] || {};
    const choose = a => (saved[a] === '' ? null : files.find(f => f.file === saved[a]) || g[a]);
    return { files, upper: choose('upper'), lower: choose('lower') };
  }
  function viewModel() {
    start();
    if (!P.models.length) {
      if (window.ModelView) ModelView.close();
      const left = P.models_left_out;
      show(tag('div', 'class="empty"', left
        ? [`This patient has ${left} scan file(s) that were not put online (see the STL sync setting in the workstation).`, `這位病人有 ${left} 個口掃檔案，但沒有放到線上（工作站的「STL 同步範圍」設定）。`]
        : ['This patient has no scan models.', '這位病人沒有口掃模型。']));
      return;
    }
    const g = P.models.find(x => x.date === ui.day) || P.models[P.models.length - 1], m = picked(g);
    ui.day = g.date;
    const day = x => {
      const v = picked(x), jaws = v.upper && v.lower ? '' : v.upper ? ['upper only', '只有上顎'] : v.lower ? ['lower only', '只有下顎'] : ['choose the arches', '請指定上下顎'];
      const parts = [monthText(x), jaws, x.date_src === 'mtime' ? ['date from file time', '日期依檔案時間'] : ''].filter(Boolean);
      const notes = two(i => parts.map(p => word(p, i)).join(i ? '・' : ', '));
      return `<button data-day="${esc(x.date)}" class="${x === g ? 'on' : ''}" title="${esc(v.files.map(f => f.name).join('\n'))}"><b>${esc(x.date)}</b> ${tag('small', '', notes)}</button>`;
    };
    const menu = a => `<label>${tag('span', '', ARCH[a])} <select data-pick="${a}">${tag('option', 'value=""', ['(hidden)', '（不顯示）'])}${m.files.map(f => `<option value="${esc(f.file)}" ${m[a] && m[a].file === f.file ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>`;
    show(`<div class="mdays">${P.models.map(day).join('')}</div>${g.others.length ? `<div class="row mpick">${tag('span', 'class="sub"', [`${m.files.length} model files on this date. Choose:`, `這一天有 ${m.files.length} 個模型檔，可以自己選：`])}${menu('upper')}${menu('lower')}</div>` : ''}<div class="sub" id="modelMsg" role="status"></div><div id="modelBox"></div>`);
    $('view').onclick = e => {
      const b = e.target.closest('[data-day]');
      if (!b) return;
      ui.day = b.dataset.day;
      viewModel();
    };
    $('view').querySelectorAll('[data-pick]').forEach(el => {
      el.onchange = () => {
        const now = { upper: m.upper ? m.upper.file : '', lower: m.lower ? m.lower.file : '' }, other = el.dataset.pick === 'upper' ? 'lower' : 'upper';
        now[el.dataset.pick] = el.value;
        if (el.value && now[other] === el.value) now[other] = '';                        // 同一個檔案不能同時是上顎和下顎
        ui.picks[g.date] = now;
        viewModel();
      };
    });
    showModel(g, m);
  }
  async function showModel(g, m) {
    const box = $('modelBox'), msg = $('modelMsg'), done = {};
    const say = () => {
      const size = mb(Object.values(done).reduce((a, b) => a + b, 0));
      I18N.set(msg, ['Downloading models ' + size, '下載模型中 ' + size]);
    };
    const get = f => (f ? Drive.url('stl', f.file, { signal: stop.signal, progress: n => { done[f.file] = n; say(); } }) : '');
    I18N.set(msg, ['Loading…', '載入中…']);
    try {
      const [upperUrl, lowerUrl] = await Promise.all([get(m.upper), get(m.lower), needs(window.SHARED_MODULES.map(x => x.file))]);
      if (!box.isConnected) return;                      // 等的時候已經換到別的地方
      I18N.set(msg, '');
      const title = join(g.date, monthText(g)), ready = ModelView.show(box, { upperUrl, lowerUrl, title: tr(title) });
      ToolsI18N.attach($('btTool'));                     // 模型工具的外框在上一行就放好了；文字由 tools_i18n.js 翻譯
      I18N.set($('mvTitle'), title);
      await ready;
    } catch (e) {
      if (box.isConnected) I18N.set(msg, gone(e) ? '' : problem(e));
    }
  }
  // 共用模組（shared/）用到才載入，照 manifest.js 的順序
  const loaded = new Map();
  function needs(files) {
    return window.SHARED_MODULES.filter(x => files.includes(x.file)).reduce((before, x) => before.then(() => {
      if (!loaded.has(x.file)) {
        loaded.set(x.file, new Promise((ok, fail) => {
          const el = document.createElement('script');
          el.src = `shared/${x.file}?v=${x.v}`;
          el.onload = ok;
          el.onerror = () => {
            loaded.delete(x.file);
            fail(fault(['A component did not load. Please check the network and try again.', '元件沒有載入，請檢查網路再試一次']));
          };
          document.head.append(el);
        }));
      }
      return loaded.get(x.file);
    }), Promise.resolve());
  }

  // ---------- 畫筆：直接用共用的 draw_overlay.js，不存檔 ----------
  let boards = [];
  function dropPens() {
    boards.forEach(b => b.close());
    boards = [];
  }
  // holders：每個元素裡有一張 <img>。一組照片共用一條工具列，復原是復原最後畫的那一筆
  function board(holders) {
    const style = DrawOverlay.defaults(), panes = holders.map(h => pane(h, style, p => { order.push(p); }));
    let order = [];
    const self = {
      undo() {
        const busy = panes.find(p => p.pen.busy);
        if (busy) return busy.pen.undo();
        const last = order.pop();
        return last ? last.pen.undo() : false;
      },
      clear() {
        order = [];
        panes.forEach(p => p.pen.clear());
      },
      cancel: () => panes.map(p => p.pen.cancel()).some(Boolean),
      close() {
        panes.forEach(p => p.close());
        self.bar.remove();
      },
    };
    self.bar = DrawOverlay.toolbar({ style, change: prop => { if (prop === 'mode') self.cancel(); }, undo: self.undo, clear: self.clear, label: (button, name) => I18N.set(button, name, 'title') });
    boards.push(self);
    return self;
  }
  function pane(holder, style, added) {
    const img = holder.querySelector('img'), cv = document.createElement('canvas'), c = cv.getContext('2d');
    cv.className = 'ink';
    holder.append(cv);
    // 照片在格子裡真正的位置（object-fit: contain）。筆畫用照片座標記，視窗大小改了也會跟著照片
    const fit = () => {
      const w = img.clientWidth, h = img.clientHeight, nw = img.naturalWidth || 1, nh = img.naturalHeight || 1, k = Math.min(w / nw, h / nh) || 1;
      return { x: img.offsetLeft + (w - nw * k) / 2, y: img.offsetTop + (h - nh * k) / 2, k };
    };
    const pen = DrawOverlay.create({ toImage: (x, y) => { const f = fit(); return [(x - f.x) / f.k, (y - f.y) / f.k]; }, scale: () => fit().k, redraw, style });
    function redraw() {
      const r = window.devicePixelRatio || 1, w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r), f = fit();
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      c.setTransform(f.k * r, 0, 0, f.k * r, f.x * r, f.y * r);
      pen.draw(c);
    }
    const at = e => {
      const b = cv.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const self = { pen, close() { size.disconnect(); cv.remove(); } };
    cv.onpointerdown = e => {
      if (!e.isPrimary) return;
      cv.setPointerCapture(e.pointerId);
      pen.down(...at(e), e.button);
    };
    cv.onpointermove = e => { if (e.isPrimary) pen.move(...at(e)); };
    cv.onpointerup = e => {
      if (!e.isPrimary) return;
      const n = pen.strokes.length;
      pen.up(...at(e));
      if (pen.strokes.length > n) added(self);
    };
    cv.onpointercancel = () => pen.abort();
    cv.oncontextmenu = e => e.preventDefault();
    cv.onclick = e => e.stopPropagation();
    const size = new ResizeObserver(redraw);
    size.observe(holder);
    size.observe(img);
    return self;
  }

  // ---------- 燈箱 ----------
  let at = 0, boxTurn = 0, boxPen = null;
  function openBox(i) {
    at = i;
    $('lb').hidden = false;
    showBox();
  }
  function closeBox() {
    boxTurn += 1;
    penOff();
    $('lb').hidden = true;
    $('lbi').removeAttribute('src');
    I18N.set($('lbc'), '');
  }
  function penOff() {
    if (boxPen) {
      boards = boards.filter(b => b !== boxPen);
      boxPen.close();
    }
    boxPen = null;
    $('lb').classList.remove('penning');
    $('lbPen').classList.remove('on');
  }
  async function showBox() {
    const mine = ++boxTurn, x = photos[at], n = photos.length, near = i => photos[(i + n) % n];
    if (boxPen) boxPen.clear();                          // 換照片：線條清掉，畫筆留著可以繼續畫
    const text = join(x.s.date || NO_DATE, stageText(x.s), monthText(x.s), CN[x.f.cls] || NO_CLASS, x.f.name, PHONE.matches ? `${at + 1}/${n}` : [`${at + 1}/${n}, ←→ to switch`, `（${at + 1}/${n}，←→ 換張）`]);
    I18N.set($('lbc'), text);
    $('lbi').removeAttribute('src');
    try {
      $('lbi').src = await Drive.url('thumb', x.f.thumb, { signal: stop.signal }).then(u => (mine === boxTurn ? u : Promise.reject(new DOMException('', 'AbortError'))));      // 先放縮圖，大圖好了再換
    } catch (e) {
      if (mine !== boxTurn) return;
      $('lbi').removeAttribute('src');
    }
    try {
      const url = await Drive.url('big', x.f.big, { signal: stop.signal });
      if (mine !== boxTurn) return;
      if (boxPen) boxPen.clear();                        // 縮圖和大圖的座標不同
      $('lbi').src = url;
      if (n > 1) [near(at + 1), near(at - 1)].forEach(y => { Drive.url('big', y.f.big, { signal: stop.signal }).catch(() => {}); });
    } catch (e) {
      if (mine === boxTurn && !gone(e)) I18N.set($('lbc'), join(text, problem(e)));
    }
  }
  const step = d => {
    at = (at + d + photos.length) % photos.length;
    showBox();
  };
  $('lbp').onclick = () => step(-1);
  $('lbn').onclick = () => step(1);
  $('lbx').onclick = closeBox;
  $('lbPen').onclick = async () => {
    if (boxPen) {
      penOff();
      return;
    }
    try {
      await needs(['draw_overlay.js']);
    } catch (e) {
      I18N.set($('lbc'), problem(e));
      return;
    }
    if ($('lb').hidden || boxPen) return;
    boxPen = board([$('lbBox')]);
    $('lbBox').append(boxPen.bar);
    $('lb').classList.add('penning');
    $('lbPen').classList.add('on');
  };
  // 手機：左右滑換照片。畫筆開著、兩指放大時不換
  let swipe = null;
  $('lbBox').addEventListener('touchstart', e => {
    const zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
    swipe = boxPen || zoomed || e.touches.length !== 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  $('lbBox').addEventListener('touchend', e => {
    const from = swipe, to = e.changedTouches[0];
    swipe = null;
    if (!from || boxPen || photos.length < 2) return;
    const dx = to.clientX - from.x, dy = to.clientY - from.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  });
  $('lbBox').addEventListener('touchcancel', () => { swipe = null; });
  document.addEventListener('keydown', e => {
    if ($('again').open || drawerOpen() || page === 'todo') return;
    const boxOpen = !$('lb').hidden, pens = boxOpen ? boxPen : mode === 'cmp' && ui.pen && $('cmpBox') ? $('cmpBox').board : null;
    if (pens && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      pens.undo();
    } else if (pens && e.key === 'Escape' && pens.cancel()) e.preventDefault();
    else if (boxOpen && e.key === 'Escape') closeBox();
    else if (boxOpen && e.key === 'ArrowLeft') step(-1);
    else if (boxOpen && e.key === 'ArrowRight') step(1);
  });
})();
