/* 線上患者資料庫：清單、搜尋、六種檢視、燈箱、畫筆。全部只讀。
   病人資料只放在下面的變數和畫面上，不寫進 localStorage，也不放在網址（瀏覽器紀錄會留下姓名）。 */
(function () {
  // 格式 v年.月.日；同一天再更新就在後面加 .1、.2。更新時，index.html 裡的 ?v= 也要一起改，瀏覽器才不會用舊檔。
  window.DB_VERSION = 'v2026.12.30.1';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CN = { IF: '口內正面', OJ: '口內 OJ', UO: '上咬合面', LO: '下咬合面', RB: '右側頰側', LB: '左側頰側', EF: '口外正面', ES: '口外微笑', E45: '口外 45°', E45S: '45° 微笑', EL: '口外側面', ELS: '側面微笑', EX: '口外／其他', XP: 'Pano', XC: 'Ceph', XH: 'Hand wrist' };
  const ORDER = ['EF', 'ES', 'E45', 'E45S', 'EL', 'ELS', 'EX', 'RB', 'IF', 'LB', 'OJ', 'UO', 'LO', 'XP', 'XC', 'XH'];
  const MODES = [['all', '時間軸（全部）'], ['five', '口內五張'], ['extra', '口外'], ['one', '單一角度'], ['cmp', '前後比較'], ['model', '模型']];
  const ARCH = { upper: '上顎', lower: '下顎' };

  let DB = null;                                         // index_latest.json
  let P = null;                                          // 正在看的病人
  let filter = new Set();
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
    say('請在跳出的視窗登入 Google…');
    try {
      await Drive.login();
      say('讀取病人清單…');
      const data = await Drive.connect();
      if (!Array.isArray(data.patients)) throw new Error('病人清單的格式不對，請在工作站重新推送一次。');
      DB = data;
      say('');
      return true;
    } catch (e) {
      say(e.name === 'AbortError' ? '' : e.message);
      return false;
    } finally {
      button.disabled = false;
    }
  }
  $('btnLogin').onclick = async () => {
    if (!await enter($('btnLogin'), t => { $('loginMsg').textContent = t; })) return;
    $('login').hidden = true;
    $('app').hidden = false;
    drawAll();
    $('main').innerHTML = '<div class="empty">從左邊選一位病人</div>';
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
    who = '';
    P = null;
    ui = {};
    photos = [];
    filter = new Set();
    mode = 'all';
    ['main', 'plist', 'tagf', 'pcount', 'when', 'email', 'lbc'].forEach(id => { $(id).replaceChildren(); });
    $('q').value = '';
    if ($('again').open) $('again').close();
    $('app').classList.remove('has-patient');
    $('app').hidden = true;
    $('login').hidden = false;
    $('loginMsg').textContent = message;
  }
  function logout() {
    Drive.logout();
    wipe('已登出，畫面和資料都清掉了。');
  }
  $('btnLogout').onclick = logout;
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
    if (!$('app').hidden && !$('again').open) $('again').showModal();
  };
  $('again').addEventListener('cancel', e => e.preventDefault());
  $('againIn').onclick = async () => {
    if (!await enter($('againIn'), t => { $('againMsg').textContent = t; })) return;
    $('again').close();
    drawAll();
    const now = P && DB.patients.find(x => x.hash === P.hash);
    if (now) openPatient(now.hash, true);
    else if (P) {
      P = null;
      $('main').innerHTML = '<div class="empty">從左邊選一位病人</div>';
    }
  };

  // ---------- 病人清單 ----------
  function drawAll() {
    const t = new Date(DB.generated_at);
    $('when').textContent = isNaN(t) ? '' : '資料更新：' + t.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' });
    $('email').textContent = who;
    drawTags();
    drawList();
  }
  function drawTags() {
    const used = DB.tags_used || {};
    const all = [...new Set([...(DB.tags_preset || []), ...Object.keys(used)])].filter(t => used[t]);
    $('tagf').innerHTML = all.map(t => `<button class="chip ${filter.has(t) ? 'on' : ''}" data-t="${esc(t)}">${esc(t)} <small>${used[t]}</small></button>`).join('');
  }
  $('tagf').onclick = e => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    if (!filter.delete(b.dataset.t)) filter.add(b.dataset.t);
    drawTags();
    drawList();
  };
  function drawList() {
    const words = $('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const text = p => `${p.name} ${p.name.replace(/\s/g, '')} ${p.serial || ''} ${p.clinic}`.toLowerCase();
    const rows = DB.patients.filter(p => words.every(w => text(p).includes(w)) && [...filter].every(t => p.tags.includes(t)));
    $('pcount').textContent = `${rows.length} / ${DB.patients.length} 位`;
    $('plist').innerHTML = rows.map(p => `<button class="pi ${P && P.hash === p.hash ? 'on' : ''}" data-h="${esc(p.hash)}"><b>${esc(p.name)}</b>
      <span class="sub">${esc(p.serial || '')}${p.clinic ? ' [' + esc(p.clinic) + ']' : ''}${p.has_pdf ? ' 📄' : ''}${p.has_stl ? ' 🦷' : ''}</span>
      ${p.tags.length ? `<div class="tg">${p.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}</button>`).join('') || '<div class="empty">沒有符合的病人</div>';
  }
  $('q').oninput = () => { if (DB) drawList(); };
  $('plist').onclick = e => {
    const b = e.target.closest('[data-h]');
    if (b) openPatient(b.dataset.h);
  };
  $('btnList').onclick = () => $('app').classList.remove('has-patient');

  // ---------- 一位病人 ----------
  async function openPatient(hash, keep) {
    const mine = ++seq;
    stop.abort();
    stop = new AbortController();
    dropPens();
    closeBox();
    if (window.ModelView) ModelView.close();
    $('plist').querySelectorAll('.pi').forEach(b => b.classList.toggle('on', b.dataset.h === hash));
    $('app').classList.add('has-patient');
    $('main').innerHTML = '<div class="empty">讀取中…</div>';
    $('main').scrollTop = 0;
    let data;
    try {
      data = await Drive.json(`patients/${hash}.json`, stop.signal);
    } catch (e) {
      if (mine === seq && !gone(e)) $('main').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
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
  const monthText = s => (s.fu != null ? `F／U ${s.fu} 個月` : s.label && /W$/.test(s.label) ? `治療 ${parseInt(s.label, 10)} 週` : s.months == null ? ''
    : s.months < 0 ? `治療前 ${(-s.months).toFixed(1)} 個月` : s.months === 0 ? '治療開始' : `治療 ${s.months} 個月`);
  function duration() {
    const dates = P.sessions.map(s => s.date).filter(Boolean), last = P.end || dates[dates.length - 1];
    if (!P.start || !last || last < P.start) return '';
    return `${((new Date(last) - new Date(P.start)) / 864e5 / 30.4375).toFixed(1)} 個月${P.end ? '' : '（到最後一次紀錄）'}`;
  }
  function drawPatient() {
    const total = P.sessions.reduce((n, s) => n + s.files.length, 0);
    $('main').innerHTML = `<div class="card"><h1>${esc(P.name)}<small>${esc(P.serial || '')}${P.clinic ? ' [' + esc(P.clinic) + ']' : ''}</small></h1>
      <div class="facts"><div><span>治療開始</span> ${esc(P.start || '沒有紀錄')}</div><div><span>治療結束</span> ${esc(P.end || (P.start ? '治療中' : '沒有紀錄'))}</div>
        ${duration() ? `<div><span>治療時間</span> ${duration()}</div>` : ''}<div><span>照片</span> ${total} 張</div></div>
      ${P.tags.length ? `<div class="tags" style="margin-top:8px">${P.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
      ${P.note ? `<p class="noted">${esc(P.note)}</p>` : ''}${docsHtml()}</div>
      <div class="tabs" id="modes">${MODES.map(([m, t]) => `<button data-m="${m}">${t}${m === 'model' && P.models.length ? ` (${P.models.length})` : ''}</button>`).join('')}</div><div id="view"></div>`;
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
    if (m !== 'model' && window.ModelView) ModelView.close();                            // 離開模型：釋放顯示卡的記憶體
    dropPens();
    ({ all: viewAll, five: viewFive, extra: viewExtra, one: viewOne, cmp: viewCompare, model: viewModel })[m]();
  }

  // ---------- 報告 ----------
  const byType = t => P.reports.filter(r => r.type === t);
  function docsHtml() {
    const pdf = byType('pdf'), pack = byType('nolic');
    if (!pdf.length && !pack.length) return '';
    // 預設最新的 Diagnosis summary；沒有才用最新的 PDF（同意書、計畫書也是 PDF）
    const first = Math.max(0, pdf.findIndex(r => /diagnosis\s*summary/i.test(r.name)));
    const menu = (id, list, on) => (list.length > 1 ? `<select id="${id}" aria-label="選擇版本">${list.map((r, i) => `<option value="${i}" ${i === on ? 'selected' : ''}>${esc(r.mtime.slice(0, 10))}　${esc(r.name)}</option>`).join('')}</select>` : `<span class="sub">${esc(list[0].name)}</span>`);
    return `<div class="docs">${pdf.length ? `<div class="row"><button id="pdfGo">📄 檢視診斷 PDF</button><button id="pdfSave">⬇ 下載</button>${menu('pdfPick', pdf, first)}</div>` : ''}
      ${pack.length ? `<div class="row" style="margin-top:8px"><button id="packSave">📦 下載簡報檔 (.nolic)</button><a class="btn" href="${esc(DB_CONFIG.ORTHO_REPORT_URL)}" target="_blank" rel="noopener">↗ 開啟 Ortho Report</a>${menu('packPick', pack, 0)}</div>` : ''}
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
    const mine = seq, say = t => { if (mine === seq && $('docMsg')) $('docMsg').textContent = t; };
    say('下載中…');
    try {
      const b = await Drive.blob(r.path, { signal: stop.signal, progress: (got, all) => say(`下載中 ${mb(got)}${all ? ' / ' + mb(all) : ''}`) });
      if (mine !== seq) return null;
      say('');
      return b;
    } catch (e) {
      say(gone(e) ? '' : e.message);
      return null;
    }
  }
  const mb = n => (n / 1048576).toFixed(1) + ' MB';
  async function showPdf(r) {
    const tab = window.open('', '_blank');               // 先開分頁再下載，不然會被當成廣告視窗擋掉
    if (!tab) {
      $('docMsg').textContent = '新分頁被瀏覽器擋住了，請允許彈出式視窗，或按「下載」。';
      return;
    }
    tab.document.title = 'PDF';
    tab.document.body.textContent = '讀取 PDF 中…';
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
        box.title = e.message;
      }
    }
  }
  function photo(f, s, label) {
    photos.push({ f, s });
    return `<div class="ph" data-i="${photos.length - 1}" title="${esc(f.name)}"><img alt="${esc(CN[f.cls] || '照片')}">${label ? `<span class="cl">${esc(CN[f.cls] || '未分類')}</span>` : ''}</div>`;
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
  const nothing = '<div class="empty">這位病人沒有這類照片</div>';

  // ---------- 1 時間軸（全部）----------
  function viewAll() {
    start();
    show(`<div class="row" style="margin-bottom:8px"><button data-all="1">全部展開</button><button data-all="">全部收合</button><span class="sub">點日期可以展開／收合</span></div>`
      + P.sessions.map((s, i) => {
        const kind = s.fu != null ? 'fu' : s.months == null || s.months < 0 ? 'pre' : '';
        const model = s.date && P.models.some(g => g.date === s.date) ? `<button class="pill stl" data-stl="${esc(s.date)}">🦷 模型</button>` : '';
        const open = ui.open.has(s.date || '');
        return `<div class="sess ${open ? '' : 'closed'}" data-s="${i}"><div class="sh ${kind}"><span class="ar">▾</span><b>${esc(s.date || '日期不明')}</b>
          ${s.stages.length ? `<span class="pill">${esc(s.stages.join('・'))}</span>` : ''}${monthText(s) ? `<span class="pill ${s.fu != null ? 'fu' : 'mo'}">${monthText(s)}</span>` : ''}${model}
          <span class="cnt">${s.files.length} 張</span></div><div class="thumbs"></div></div>`;
      }).join('') + (P.sessions.length ? '' : nothing));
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
      box.innerHTML = list[+el.dataset.s].map(({ f }, n) => `<div class="ph" data-i="${el.first + n}" title="${esc(f.name)}"><img alt=""><span class="cl">${esc(CN[f.cls] || '未分類')}</span></div>`).join('');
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
    const grid = `style="grid-template-columns:minmax(84px,130px) repeat(${cols.length},1fr)"`;
    const rows = P.sessions.filter(s => cols.some(c => byClass(s, c).length)).map(s => `<div class="sess"><div class="grid" ${grid}>
      <div class="day"><b>${esc(s.date || '日期不明')}</b><br>${esc(s.stages.join('・'))}<br><span class="mo-t">${monthText(s)}</span></div>
      ${cols.map(c => (byClass(s, c)[0] ? photo(byClass(s, c)[0], s) : '<div class="none">—</div>')).join('')}</div></div>`).join('');
    show(rows ? `<div class="sess"><div class="grid" ${grid}><div></div>${cols.map(c => `<div class="hd">${CN[c]}</div>`).join('')}</div></div>${rows}` : nothing);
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
      show(nothing);
      return;
    }
    const c = have.includes(ui.view) ? ui.view : have.includes('IF') ? 'IF' : have[0];
    show(`<div class="tabs">${have.map(x => `<button data-v="${x}" class="${x === c ? 'on' : ''}">${CN[x]}</button>`).join('')}</div><div class="one">${P.sessions.map(s => byClass(s, c).map(f =>
      `<figure>${photo(f, s)}<figcaption><b>${esc(s.date || '')}</b><span class="mo-t">${monthText(s)}</span><span class="sub">${esc(s.stages.join('・'))}</span></figcaption></figure>`).join('')).join('')}</div>`);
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
      show(nothing);
      return;
    }
    if (ui.b == null || ui.b >= S.length) ui.b = S.length - 1;
    if (ui.a >= S.length) ui.a = 0;
    const have = ORDER.filter(c => S.some(s => byClass(s, c).length));
    ui.angles = ui.angles.filter(c => have.includes(c));
    if (!ui.angles.length && have.length) ui.angles = [have.includes('IF') ? 'IF' : have[0]];
    const options = v => S.map((s, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${esc(s.date || '日期不明')}　${esc(s.stages.join('・'))}　${monthText(s)}</option>`).join('');
    const side = (c, s) => {
      const f = byClass(s, c)[0];
      return f ? photo(f, s).replace('</div>', `<span class="cap">${esc(s.date || '日期不明')}　${monthText(s)}</span></div>`) : `<div class="none">這次沒有 ${CN[c]}</div>`;
    };
    show(`<div class="card"><div class="row">前 <select id="ca">${options(ui.a)}</select> 後 <select id="cb">${options(ui.b)}</select><button id="cPen">✏ 畫筆</button></div>
      <div class="tabs" style="margin-top:10px">${have.map(c => `<button data-cv="${c}" class="${ui.angles.includes(c) ? 'on' : ''}">${CN[c]}</button>`).join('')}</div>
      <span class="sub">角度可以多選。畫的線不會存檔，換照片就清掉。</span></div>
      <div id="cmpBox">${ui.angles.map(c => `<h3 class="cmp-h">${CN[c]}</h3><div class="cmp">${side(c, S[ui.a])}${side(c, S[ui.b])}</div>`).join('') || nothing}<div id="penDock"></div></div>`);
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
      const c = b.dataset.cv, left = ui.angles.filter(x => x !== c);
      ui.angles = left.length < ui.angles.length ? (left.length ? left : [c]) : ORDER.filter(x => x === c || ui.angles.includes(x));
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
        alert(e.message);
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
      show(`<div class="empty">${P.models_left_out ? `這位病人有 ${P.models_left_out} 個口掃檔案，但沒有放到線上（工作站的「STL 同步範圍」設定）。` : '這位病人沒有口掃模型。'}</div>`);
      return;
    }
    const g = P.models.find(x => x.date === ui.day) || P.models[P.models.length - 1], m = picked(g);
    ui.day = g.date;
    const day = x => {
      const v = picked(x), jaws = v.upper && v.lower ? '' : v.upper ? '只有上顎' : v.lower ? '只有下顎' : '請指定上下顎';
      const notes = [monthText(x), jaws, x.date_src === 'mtime' ? '日期依檔案時間' : ''].filter(Boolean).join('・');
      return `<button data-day="${esc(x.date)}" class="${x === g ? 'on' : ''}" title="${esc(v.files.map(f => f.name).join('\n'))}"><b>${esc(x.date)}</b> <small>${esc(notes)}</small></button>`;
    };
    const menu = a => `<label>${ARCH[a]} <select data-pick="${a}"><option value="">（不顯示）</option>${m.files.map(f => `<option value="${esc(f.file)}" ${m[a] && m[a].file === f.file ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>`;
    show(`<div class="mdays">${P.models.map(day).join('')}</div>${g.others.length ? `<div class="row mpick"><span class="sub">這一天有 ${m.files.length} 個模型檔，可以自己選：</span>${menu('upper')}${menu('lower')}</div>` : ''}<div class="sub" id="modelMsg" role="status"></div><div id="modelBox"></div>`);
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
    const say = () => { msg.textContent = '下載模型中 ' + mb(Object.values(done).reduce((a, b) => a + b, 0)); };
    const get = f => (f ? Drive.url('stl', f.file, { signal: stop.signal, progress: n => { done[f.file] = n; say(); } }) : '');
    msg.textContent = '載入中…';
    try {
      const [upperUrl, lowerUrl] = await Promise.all([get(m.upper), get(m.lower), needs(window.SHARED_MODULES.map(x => x.file))]);
      if (!box.isConnected) return;                      // 等的時候已經換到別的地方
      msg.textContent = '';
      await ModelView.show(box, { upperUrl, lowerUrl, title: `${g.date}　${monthText(g)}` });
    } catch (e) {
      if (box.isConnected) msg.textContent = gone(e) ? '' : e.message;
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
            fail(new Error('元件沒有載入，請檢查網路再試一次'));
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
    self.bar = DrawOverlay.toolbar({ style, change: prop => { if (prop === 'mode') self.cancel(); }, undo: self.undo, clear: self.clear });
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
    const text = `${x.s.date || '日期不明'}　${x.s.stages.join('・')}　${monthText(x.s)}　${CN[x.f.cls] || '未分類'}　（${at + 1}/${n}）`;
    $('lbc').textContent = text;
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
      if (mine === boxTurn && !gone(e)) $('lbc').textContent = text + '　' + e.message;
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
      $('lbc').textContent = e.message;
      return;
    }
    if ($('lb').hidden || boxPen) return;
    boxPen = board([$('lbBox')]);
    $('lbBox').append(boxPen.bar);
    $('lb').classList.add('penning');
    $('lbPen').classList.add('on');
  };
  document.addEventListener('keydown', e => {
    if ($('again').open) return;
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
