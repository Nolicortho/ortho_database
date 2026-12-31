/* 口掃模型純檢視：直接給上顎、下顎的網址就能看，不用 Bolton 工具，也不會動到診斷頁的紀錄。
   患者資料庫的「模型」頁籤、線上版 ortho_db 在用（線上版直接給 blob: 網址）。需要先載入：three.min.js、draw_overlay.js、bolton_core_v6.js、model_show_v4.js。

   ModelView.show(要放在哪個元素, { upperUrl, lowerUrl, title })   顯示一組模型（單顎也可以）
   ModelView.close()                                                拿掉畫面、清掉畫筆和裝置、釋放顯示卡的記憶體
   手機、平板：單指旋轉，兩指縮放和移動；畫筆開著時單指畫線（bindTouch）

   最外層的 id 用 btTool，因為 theme.css 和 model_show 的按鈕樣式都認這個名字；
   所以這個檔案不可以和 bolton_tool 放在同一頁。
   座標和 Bolton 工具的「模型檢視」一樣：x＝病人右側、y＝前、z＝上，單位 mm。 */
(function () {
  const Core = window.BoltonCore;
  const COLOR = { upper: 0xd9cdb8, lower: 0xe9e1d3 };
  const NAME = { upper: '上顎', lower: '下顎' };
  const ARCHES = ['upper', 'lower'];
  const KEEP = 6;                                        // 最多記住幾個讀好的檔案，切換日期才會快
  const HTML = `
    <div class="mv-top">
      <div class="mv-row" id="mvViews">
        <button data-view="front">正面</button>
        <button data-view="right">右側面</button>
        <button data-view="left">左側面</button>
        <button data-view="uocc">上顎咬合面</button>
        <button data-view="locc">下顎咬合面</button>
      </div>
      <div class="mv-row" id="mvArches">
        <button data-arch="both">上下顎</button>
        <button data-arch="upper">只看上顎</button>
        <button data-arch="lower">只看下顎</button>
      </div>
      <div class="mv-row">
        <span id="mvTitle"></span>
        <button id="mvFull" title="放大到整個視窗">⛶ 放大</button>
      </div>
    </div>
    <div id="mvMsg"></div>
    <div id="mvNote"></div>
    <div class="mv-help">${window.matchMedia('(pointer: coarse)').matches ? '單指＝旋轉　兩指＝縮放、移動' : '左鍵拖曳＝旋轉　右鍵拖曳＝移動　滾輪＝縮放'}</div>`;
  const CSS = `
    #btTool.mv{position:relative;height:max(480px,calc(100vh - 190px));overflow:hidden;border:1px solid var(--line-gold);border-radius:10px;font-size:13px}
    #btTool.mv.full{position:fixed;inset:0;z-index:55;height:auto;border:0;border-radius:0}
    #btTool.mv>canvas:first-child{position:absolute;left:0;top:0;display:block;touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
    #btTool .mv-top{position:absolute;left:10px;right:10px;top:10px;z-index:8;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;pointer-events:none}
    #btTool .mv-row{display:flex;flex-wrap:wrap;align-items:center;gap:5px;pointer-events:auto}
    #btTool.mv button{padding:6px 11px;border-radius:7px;font-family:inherit;font-size:13px;cursor:pointer}
    #btTool.mv button:disabled{opacity:.4;cursor:default}
    #mvTitle{color:var(--on);font-size:14px;font-variant-numeric:tabular-nums}
    #mvMsg{position:absolute;left:50%;top:45%;z-index:6;transform:translate(-50%,-50%);max-width:80%;color:var(--text);font-size:16px;text-align:center;pointer-events:none}
    #mvNote{position:absolute;left:10px;top:56px;z-index:6;color:var(--warn);font-size:13px;pointer-events:none}
    #btTool .mv-help{position:absolute;left:10px;bottom:10px;z-index:4;padding:5px 10px;border-radius:6px;background:rgba(0,0,0,.55);color:#cfc6b6;font-size:12px;pointer-events:none}`;

  let root = null, gl, scene, camera, rig;
  let zoom = 60;                                         // 畫面高度是幾 mm
  let want = 'both';                                     // 醫師選的上下顎；看咬合面時會暫時只留一顎
  let view = '';                                         // 目前的視角；拖曳轉動後清空
  let shown = { upperUrl: '', lowerUrl: '' };
  let turn = 0;                                          // 每次換模型加 1，舊的讀完了也不會蓋掉新的
  const VIEW = { upper: null, lower: null };             // model_show 從這裡拿模型
  const DATA = { upper: null, lower: null };             // 讀好的檔案（算牙位用）
  const cache = new Map();                               // 網址 → 讀好的檔案
  const $ = s => root.querySelector(s);
  const vec = a => new THREE.Vector3(a[0], a[1], a[2]);

  // ---------- 建立一次 ----------
  function build() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    root = document.createElement('div');
    root.id = 'btTool';
    root.className = 'mv';
    root.innerHTML = HTML;

    gl = new THREE.WebGLRenderer({ antialias: true });
    gl.setPixelRatio(window.devicePixelRatio || 1);
    root.prepend(gl.domElement);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0b0a);
    scene.add(new THREE.AmbientLight(0xffffff, .42));
    camera = new THREE.OrthographicCamera(-50, 50, 50, -50, -3000, 3000);
    camera.position.set(0, 0, 1000);
    scene.add(camera);
    const light = new THREE.DirectionalLight(0xffffff, .62);
    light.position.set(30, 40, 100);
    camera.add(light);
    rig = new THREE.Group();
    scene.add(rig);

    root.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => setView(b.dataset.view); });
    root.querySelectorAll('[data-arch]').forEach(b => {
      b.onclick = () => {
        want = b.dataset.arch;
        showArch(want);
        draw();
      };
    });
    $('#mvFull').onclick = () => setFull(!root.classList.contains('full'));
    bindMouse();
    bindTouch();
    new ResizeObserver(resize).observe(root);
    ModelShow.mount({ box: root, gl, scene, camera, rig, VIEW, draw, teeth: teethOf });
  }
  function setFull(on) {
    root.classList.toggle('full', on);
    $('#mvFull').textContent = on ? '✕ 縮小（Esc）' : '⛶ 放大';
    resize();
  }

  // ---------- 畫面 ----------
  let size = null;                                       // 上次的寬和高
  const WIDE = 72;                                       // 一整排牙弓大約多寬（mm）
  const isNarrow = s => s.w / s.h < 1.2;                 // 直的手機。電腦的畫面夠寬，大小和以前一樣
  function fitZoom(base, s) {                            // 畫面太窄時縮小一點，牙弓左右兩側才不會被切掉
    return isNarrow(s) ? Math.max(base, Math.min(250, WIDE * s.h / s.w)) : base;
  }
  function resize() {
    if (!root.isConnected || !root.clientWidth) return;
    const before = size, now = { w: root.clientWidth, h: root.clientHeight };
    size = now;
    if (before && isNarrow(now)) zoom = isNarrow(before) ? Math.min(250, zoom * now.h / before.h) : fitZoom(zoom, now);     // 手機放大、轉直的：模型不要突然超出兩側
    gl.setSize(now.w, now.h);
    draw();
  }
  function draw() {
    if (!root.isConnected) return;
    const half = zoom / 2, wide = half * root.clientWidth / Math.max(1, root.clientHeight);
    Object.assign(camera, { left: -wide, right: wide, top: half, bottom: -half });
    camera.updateProjectionMatrix();
    ModelShow.update(true);
    gl.render(scene, camera);
  }
  function bindMouse() {
    const el = gl.domElement;
    let last = null;
    el.oncontextmenu = e => e.preventDefault();
    el.addEventListener('mousedown', e => {
      last = { x: e.clientX, y: e.clientY, button: e.button };
    });
    window.addEventListener('mousemove', e => {
      if (!last) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y, mm = zoom / el.clientHeight;
      if (last.button === 2) {
        rig.position.x += dx * mm;
        rig.position.y -= dy * mm;
      } else {
        const side = new THREE.Quaternion().setFromAxisAngle(vec([0, 1, 0]), dx * .008);
        const tilt = new THREE.Quaternion().setFromAxisAngle(vec([1, 0, 0]), dy * .008);
        rig.quaternion.premultiply(side).premultiply(tilt);
        if (dx || dy) view = '';
      }
      last.x = e.clientX;
      last.y = e.clientY;
      markView();
      draw();
    });
    window.addEventListener('mouseup', () => { last = null; });
    el.addEventListener('wheel', e => {                  // 以滑鼠的位置為中心縮放
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .002));
      draw();
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && root.isConnected && root.classList.contains('full') && !e.defaultPrevented) setFull(false);
    });
  }

  function zoomAt(clientX, clientY, step) {              // 畫面上這一點的位置不動，放大或縮小
    const r = gl.domElement.getBoundingClientRect();
    const x = (clientX - r.left - r.width / 2) / r.height, y = -(clientY - r.top - r.height / 2) / r.height;
    const next = Math.max(5, Math.min(250, zoom * step));
    rig.position.x += x * (next - zoom);
    rig.position.y += y * (next - zoom);
    zoom = next;
  }
  /* 手指。一指換成滑鼠左鍵：旋轉、畫線、拖裝置都走原本的程式，和電腦一樣。
     兩指自己處理：手指張合＝縮放，一起移動＝移動模型。
     只在模型的畫布上攔下來（preventDefault），網頁其他地方照常捲動。 */
  function bindTouch() {
    const el = gl.domElement;
    let one = null;                                      // 一指：現在的位置
    let two = null;                                      // 兩指：中間點和距離
    const mouse = (type, at) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: at.x, clientY: at.y, button: 0, buttons: type === 'mouseup' ? 0 : 1 }));
    const point = t => ({ x: t.clientX, y: t.clientY });
    const middle = ([a, b]) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, far: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) });
    const letGo = giveUp => {                            // giveUp：變成兩指了，畫到一半的線不要留下
      if (!one) return;
      if (giveUp) ModelShow.pen.abort();
      mouse('mouseup', one);
      one = null;
    };
    el.addEventListener('touchstart', e => {
      e.preventDefault();
      const list = e.targetTouches;
      if (list.length === 1) {
        two = null;
        one = point(list[0]);
        mouse('mousedown', one);
      } else {
        letGo(true);
        two = list.length === 2 ? middle(list) : null;
      }
    }, { passive: false });
    el.addEventListener('touchmove', e => {
      e.preventDefault();
      const list = e.targetTouches;
      if (one && list.length === 1) {
        one = point(list[0]);
        mouse('mousemove', one);
      } else if (two && list.length === 2) {
        const now = middle(list), mm = zoom / el.clientHeight;
        rig.position.x += (now.x - two.x) * mm;
        rig.position.y -= (now.y - two.y) * mm;
        zoomAt(now.x, now.y, two.far / now.far);
        two = now;
        draw();
      }
    }, { passive: false });
    const end = e => {
      e.preventDefault();
      if (!e.targetTouches.length) letGo(e.type === 'touchcancel');
      two = null;                                        // 放開其中一指：剩下那指不接著旋轉，模型才不會跳
    };
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
  }

  // ---------- 視角、上下顎 ----------
  const AXES = {                                         // 模型的 x、y、z 軸在畫面上的方向
    front: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    right: [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    left: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    uocc: [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
    locc: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  };
  function setView(name) {
    view = name;
    rig.position.set(0, 0, 0);
    rig.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...AXES[name].map(vec)));
    zoom = fitZoom(name.endsWith('occ') ? 80 : 60, { w: root.clientWidth || 2, h: root.clientHeight || 1 });
    showArch(name === 'uocc' ? 'upper' : name === 'locc' ? 'lower' : want);
    markView();
    draw();
  }
  function markView() {
    root.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  }
  function showArch(arch) {
    const only = VIEW.upper && VIEW.lower ? arch : VIEW.upper ? 'upper' : 'lower';           // 只有單顎時一定看得到
    ARCHES.forEach(a => {
      if (VIEW[a]) VIEW[a].visible = only === 'both' || only === a;
    });
    root.querySelectorAll('[data-arch]').forEach(b => b.classList.toggle('on', b.dataset.arch === only && !!(VIEW.upper || VIEW.lower)));
  }
  function updateButtons() {
    const has = { upper: !!VIEW.upper, lower: !!VIEW.lower };
    has.both = has.upper && has.lower;
    root.querySelectorAll('[data-arch]').forEach(b => { b.disabled = !has[b.dataset.arch]; });
    $('[data-view=uocc]').disabled = !has.upper;
    $('[data-view=locc]').disabled = !has.lower;
  }

  // ---------- 讀檔、對位 ----------
  async function load(url, arch) {
    const key = arch + '|' + url, old = cache.get(key);
    if (old) {
      cache.delete(key);                                 // 重新放到最後面＝最近用過
      cache.set(key, old);
      return old;
    }
    const r = await fetch(url);
    if (!r.ok) throw new Error(NAME[arch] + '的檔案讀不到，請按「🔄」重新讀取');
    const pos = Core.parseSTL(await r.arrayBuffer());
    if (!pos.length) throw new Error(NAME[arch] + '的 STL 檔案不完整，讀不到模型');
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const data = { pos, geometry, frame: Core.frame(pos, arch) };
    cache.set(key, data);
    return data;
  }
  function trimCache() {                                 // 太多就丟掉最久沒看的
    for (const [key, data] of cache) {
      if (cache.size <= KEEP) break;
      if (data === DATA.upper || data === DATA.lower) continue;
      data.geometry.dispose();
      cache.delete(key);
    }
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function matrixOf(F) {
    const turned = new THREE.Matrix4().makeBasis(vec(F.x), vec(F.y), vec(F.z)).transpose();
    return turned.multiply(new THREE.Matrix4().makeTranslation(-F.c[0], -F.c[1], -F.c[2]));
  }
  // 上顎自己的座標 z 朝下（咬合面），轉成和下顎一樣 z 朝上
  function upperAlone(F) {
    return new THREE.Matrix4().makeRotationY(Math.PI).multiply(matrixOf(F));
  }
  /* 掃描時有咬合關係的兩顎：用同一個矩陣，相對位置才會和檔案裡一樣。
     回傳 false＝兩個檔案沒有咬合關係，各自擺正、上下分開 */
  function placeBoth(U, L) {
    const facing = dot(U.frame.z, L.frame.z) < -.8;
    if (facing && dot(U.frame.y, L.frame.y) < .3) {      // 有一顎的前後判斷反了：比較沒把握的那一顎，用另一顎的方向重算
      const [weak, arch, sure] = (U.frame.sc || 0) >= (L.frame.sc || 0) ? [L, 'lower', U] : [U, 'upper', L];
      weak.frame = Core.frame(weak.pos, arch, sure.frame.y);
    }
    const apart = Math.hypot(...U.frame.c.map((v, i) => v - L.frame.c[i]));
    const bite = facing && dot(U.frame.y, L.frame.y) > .3 && apart < 40;
    const lower = matrixOf(L.frame);
    if (bite) return { upper: lower.clone(), lower, bite };
    const up = new THREE.Matrix4().makeTranslation(0, 0, 14);
    return { upper: up.multiply(upperAlone(U.frame)), lower, bite };
  }
  function putMesh(arch, matrix) {
    const material = new THREE.MeshPhongMaterial({ color: COLOR[arch], specular: 0x333333, shininess: 30, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(DATA[arch].geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    rig.add(mesh);
    VIEW[arch] = mesh;
  }
  function clearMeshes() {
    ModelShow.reset();
    ARCHES.forEach(a => {
      if (VIEW[a]) {
        rig.remove(VIEW[a]);
        VIEW[a].material.dispose();
      }
      VIEW[a] = null;
      DATA[a] = null;
    });
  }
  // 每顆牙的近心、遠心點（自動預估），TPA、MSE 這類裝置用它找大臼齒
  function teethOf(arch) {
    const out = {};
    if (!DATA[arch] || !VIEW[arch]) return out;
    const put = p => vec(p).applyMatrix4(VIEW[arch].matrix).toArray();
    try {
      Core.predict(DATA[arch].pos, arch, [], false, DATA[arch].frame).teeth.forEach(t => {
        out[t.t] = { m: put(t.m), d: put(t.d) };
      });
    } catch (e) {
      return {};                                         // 找不到牙齒：這些裝置會說放不上去
    }
    return out;
  }

  // ---------- 對外 ----------
  async function show(holder, files) {
    if (!root) build();
    if (root.parentNode !== holder) holder.append(root);
    $('#mvTitle').textContent = files.title || '';
    const upperUrl = files.upperUrl || '', lowerUrl = files.lowerUrl || '';
    if (shown.upperUrl === upperUrl && shown.lowerUrl === lowerUrl) {        // 同一組（例如存了備註，頁面重畫）：畫的東西留著
      resize();
      return;
    }
    const mine = ++turn, first = !view && !shown.upperUrl && !shown.lowerUrl;
    shown = { upperUrl, lowerUrl };
    clearMeshes();
    $('#mvNote').textContent = '';
    $('#mvMsg').textContent = '讀取模型中…';
    updateButtons();
    resize();
    const urls = { upper: upperUrl, lower: lowerUrl }, errors = [];
    const got = await Promise.all(ARCHES.map(a => (urls[a] ? load(urls[a], a).catch(e => { errors.push(e.message); return null; }) : null)));
    if (mine !== turn) return;                           // 已經換到別的日期
    [DATA.upper, DATA.lower] = got;
    trimCache();
    const [U, L] = got;
    if (U && L) {
      const place = placeBoth(U, L);
      ARCHES.forEach(a => putMesh(a, place[a]));
      if (!place.bite) errors.push('這兩個檔案沒有咬合關係，上下顎的相對位置只是示意');
    } else if (U) {
      putMesh('upper', upperAlone(U.frame));
    } else if (L) {
      putMesh('lower', matrixOf(L.frame));
    }
    $('#mvMsg').textContent = U || L ? '' : errors.splice(0).join('、') || '這個日期沒有可以顯示的模型';
    $('#mvNote').textContent = errors.length ? '⚠ ' + errors.join('、') : '';
    if (errors.length && !(U && L)) shown = { upperUrl: '', lowerUrl: '' };     // 讀失敗：再點一次會重試
    updateButtons();
    const needs = view === 'uocc' ? U : view === 'locc' ? L : true;
    if (first || !needs) setView('front');               // 換日期時保留角度和大小，才好前後對照
    else showArch(view === 'uocc' ? 'upper' : view === 'locc' ? 'lower' : want);
    draw();
  }
  function close() {
    turn += 1;
    if (!root) return;
    setFull(false);
    clearMeshes();
    cache.forEach(data => data.geometry.dispose());
    cache.clear();
    shown = { upperUrl: '', lowerUrl: '' };
    view = '';
    want = 'both';
    root.remove();
    gl.renderLists.dispose();
  }
  window.ModelView = { show, close };
})();
