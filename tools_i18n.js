/* 3D 模型工具的英文版：shared/ 裡的工具是中文、不能改，所以在它寫出文字的時候換成英文，切回中文時還原。
   只處理模型工具自己的外框，不會碰到病人姓名、備註。
   工具更新後如果出現沒有翻到的中文，就在 WORDS 加一行。長的詞會先比對。
   （照片的畫筆工具列本來就有雙語，由 app.js 直接標示。） */
(function () {
  const WORDS = {
    // 視角、上下顎（model_view）
    '正面': 'Frontal',
    '右側面': 'Right',
    '左側面': 'Left',
    '上顎咬合面': 'Upper occlusal',
    '下顎咬合面': 'Lower occlusal',
    '上下顎': 'Both arches',
    '上顎': 'Upper',
    '下顎': 'Lower',
    '只看上顎': 'Upper only',
    '只看下顎': 'Lower only',
    '放大到整個視窗': 'Fill the window',
    '放大': 'Enlarge',
    '縮小': 'Shrink',
    '左鍵拖曳＝旋轉　右鍵拖曳＝移動　滾輪＝縮放': 'Left-drag: rotate · Right-drag: move · Wheel: zoom',
    '單指＝旋轉　兩指＝縮放、移動': 'One finger: rotate · Two fingers: zoom, move',
    '讀取模型中…': 'Loading models…',
    '這個日期沒有可以顯示的模型': 'No model to show for this date',
    '這兩個檔案沒有咬合關係，上下顎的相對位置只是示意': 'These two scans have no bite record. The position between the arches is only illustrative',
    '上顎的檔案讀不到，請按「🔄」重新讀取': 'Could not read the upper model. Please open it again',
    '下顎的檔案讀不到，請按「🔄」重新讀取': 'Could not read the lower model. Please open it again',
    '上顎的 STL 檔案不完整，讀不到模型': 'The upper STL file is incomplete and cannot be read',
    '下顎的 STL 檔案不完整，讀不到模型': 'The lower STL file is incomplete and cannot be read',
    // 畫筆（draw_overlay）
    '手繪': 'Freehand',
    '直線': 'Straight line',
    '箭頭': 'Arrow',
    '角度：依序點第一邊、頂點、第二邊': 'Angle: click side, corner, side',
    '香檳金': 'Champagne gold',
    '白色': 'White',
    '紅色': 'Red',
    '青綠色': 'Teal',
    '橘色': 'Orange',
    '細筆': 'Fine',
    '中筆': 'Medium',
    '粗筆': 'Thick',
    '復原': 'Undo',
    '全部清除': 'Clear all',
    // 工具列（model_show）
    '畫筆': 'Draw',
    '裝置圖示': 'Appliances',
    '逆時針轉': 'Turn left',
    '順時針轉': 'Turn right',
    '遠心傾': 'Tip distal',
    '近心傾': 'Tip mesial',
    '翻轉': 'Flip',
    '刪除': 'Delete',
    '牙冠往遠心倒 10 度': 'Tip the crown 10° distally',
    '牙冠往近心倒 10 度': 'Tip the crown 10° mesially',
    '牙冠上下翻轉，換到另一顎': 'Turn the crown over, for the other arch',
    '在模型上拖曳＝畫線，在空白處拖曳＝轉動模型': 'Drag on the model to draw, on empty space to rotate',
    '拖 band 或中間可以調整位置': 'Drag a band or the middle part to adjust',
    '拖兩端可以換接在哪一顆牙': 'Drag either end to attach it to another tooth',
    '拖曳＝沿著畫面移動，可以移到模型外面': 'Drag to move it across the screen, even off the model',
    '把圖示拖到模型上': 'Drag an icon onto the model',
    '要放在模型上面': 'Drop it on the model',
    '這裡找不到兩顆牙，請換一個位置': 'Two teeth are needed here. Try another spot',
    '這個裝置要裝在上顎，請先顯示上顎': 'This goes on the upper arch. Show the upper arch first',
    '這個裝置要裝在下顎，請先顯示下顎': 'This goes on the lower arch. Show the lower arch first',
    '這個裝置連接上下顎，請先按「上下顎都看」': 'This connects both arches. Press "Both arches" first',
    // 裝置（model_show）
    '骨釘': 'Miniscrew',
    '骨釘露在外面的頭部': 'The visible head of the miniscrew',
    '矯正器': 'Bracket',
    '貼在牙面上的矯正器': 'Bracket bonded on the tooth',
    '附件': 'Attachment',
    '隱形牙套的附件（attachment）': 'Clear aligner attachment',
    '舌側扣': 'Button',
    '勾橡皮筋用的小扣子（button）': 'Small button for elastics',
    '咬合墊': 'Bite turbo',
    '墊高咬合的樹脂（bite turbo）': 'Resin that raises the bite (bite turbo)',
    '橡皮筋': 'Elastic',
    '兩端都可以拖；靠近骨釘、矯正器、扣子時會自動勾上': 'Drag either end; it hooks onto a nearby miniscrew, bracket or button',
    'Transpalatal arch：橫過上顎、連接左右大臼齒的鐵線': 'Transpalatal arch: a wire across the palate joining the molars',
    'Nance button：頂在上顎前方黏膜的樹脂，固定大臼齒': 'Nance button: resin resting on the front of the palate, holds the molars',
    'Maxillary skeletal expander：四支骨釘固定在上顎的骨性擴張器': 'Maxillary skeletal expander: fixed to the palate with four miniscrews',
    'Lingual holding arch：下顎舌側弧線，保持大臼齒的位置': 'Lingual holding arch: a wire behind the lower teeth, holds the molars',
    'Forsus：上顎大臼齒到下顎犬齒的彈簧推桿，把下顎往前推': 'Forsus: a spring and push rod from the upper molar to the lower canine, guides the lower jaw forward',
    'Open coil spring：套在弓線上的彈簧，把兩邊的牙推開': 'Open coil spring: a spring on the archwire that pushes the teeth on both sides apart',
    '門牙': 'Incisor',
    '犬齒': 'Canine',
    '小臼齒': 'Premolar',
    '大臼齒': 'Molar',
    '半透明門牙：示範牙齒要移到哪裡': 'See-through incisor: shows where the tooth will move',
    '半透明犬齒：示範牙齒要移到哪裡': 'See-through canine: shows where the tooth will move',
    '乳門齒': 'Primary incisor',
    '乳犬齒': 'Primary canine',
    '乳臼齒': 'Primary molar',
    '半透明乳門齒：乳牙比恆牙小、短、圓': 'See-through primary incisor: smaller, shorter and rounder than the permanent tooth',
    '半透明乳犬齒：乳牙比恆牙小、短、圓': 'See-through primary canine: smaller, shorter and rounder than the permanent tooth',
    '半透明乳臼齒：牙頸收縮、牙根張開，中間留位置給恆牙': 'See-through primary molar: narrow neck and spread roots, leaving room for the permanent tooth',
    '半透明小臼齒：示範牙齒要移到哪裡': 'See-through premolar: shows where the tooth will move',
    '半透明大臼齒：示範牙齒要移到哪裡': 'See-through molar: shows where the tooth will move',
  };
  const MARKS = { '（': ' (', '）': ')', '：': ': ', '、': ', ', '；': '; ', '，': ', ', '。': '.', '＋': '+', '－': '−', '＝': ' = ' };
  const list = Object.keys(WORDS).sort((a, b) => b.length - a.length);
  const find = new RegExp(list.map(w => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'), 'g');
  const wide = /[\u3001-\u9fff\uff00-\uffef]/;

  function english(s) {
    if (!wide.test(s)) return s;
    return s.replace(find, w => WORDS[w]).replace(/[（）：、；，。＋－＝]/g, c => MARKS[c]);
  }

  let root = null;                                       // 模型工具的外框（#btTool）；離開模型時會先拿下來，之後再放回去
  let on = false;
  const texts = new Map();                               // 換過的文字 → [中文, 英文]
  const tips = new Map();                                // 換過的 title → [中文, 英文]

  function translate(n) {
    if (n.nodeType === Node.TEXT_NODE) {
      const p = n.parentElement;
      if (!p || p.hasAttribute('data-en') || !wide.test(n.data)) return;                 // 有 data-en 的由 i18n.js 負責
      const zh = n.data, en = english(zh);
      if (en === zh) return;
      texts.set(n, [zh, en]);
      n.data = en;
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      if (n.title && wide.test(n.title)) {
        const zh = n.title;
        n.title = english(zh);
        tips.set(n, [zh, n.title]);
      }
      n.childNodes.forEach(translate);
    }
  }
  const watch = new MutationObserver(changes => {
    changes.forEach(m => {
      if (m.type === 'childList') m.addedNodes.forEach(translate);
      else translate(m.target);
    });
    if (texts.size > 300) texts.forEach((v, n) => { if (!root.contains(n)) texts.delete(n); });
  });

  function start() {
    translate(root);
    watch.observe(root, { childList: true, subtree: true, characterData: true });
  }
  function restore() {
    watch.disconnect();
    texts.forEach(([zh, en], n) => { if (n.data === en) n.data = zh; });
    tips.forEach(([zh, en], n) => { if (n.title === en) n.title = zh; });
    texts.clear();
    tips.clear();
  }
  function use(lang) {
    const want = lang === 'en';
    if (want === on) return;
    on = want;
    if (!root) return;
    if (on) start();
    else restore();
  }
  function attach(el) {                                  // 模型工具第一次出現時由 app.js 呼叫
    if (!el || el === root) return;
    root = el;
    if (on) start();
  }

  use(I18N.lang);
  I18N.onChange(use);
  window.ToolsI18N = { attach, english };
})();
