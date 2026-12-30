/* 中英文切換，和矯正報告（ortho_report）同一種做法。每段文字都是一對：['English', '中文']。
   文字寫在元素的 data-en／data-zh 上，切換時只換文字，不重畫畫面，所以打開的病人、照片、畫的線都不會動。
   瀏覽器只記住選了哪個語言（dbLang），沒有病人資料。 */
(function () {
  const KEY = 'dbLang';
  const ATTRS = ['title', 'aria-label', 'alt', 'placeholder'];
  const subs = [];
  let lang = 'en';
  try {
    if (localStorage.getItem(KEY) === 'zh') lang = 'zh';
  } catch (e) { /* 瀏覽器不給存就用英文 */ }

  // 一對文字 → 現在語言的那一個；只有一個字串（姓名、檔名）就照原樣
  function t(pair) {
    if (Array.isArray(pair)) return pair[lang === 'en' ? 0 : 1];
    return pair == null ? '' : String(pair);
  }
  // 把一對文字放進元素；attr 不填＝元素的文字，也可以是 ATTRS 裡的屬性。
  // 給空字串或一般字串時，舊的 data-en／data-zh 會一起拿掉（登出後不可以留著）
  function set(el, pair, attr) {
    const end = attr ? '-' + attr : '';
    if (Array.isArray(pair)) {
      el.setAttribute('data-en' + end, pair[0]);
      el.setAttribute('data-zh' + end, pair[1]);
    } else {
      el.removeAttribute('data-en' + end);
      el.removeAttribute('data-zh' + end);
    }
    if (attr) el.setAttribute(attr, t(pair));
    else el.textContent = t(pair);
    return el;
  }
  function apply() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
    document.querySelectorAll('[data-en]').forEach(el => {
      el.textContent = el.getAttribute('data-' + lang);
    });
    ATTRS.forEach(a => {
      document.querySelectorAll(`[data-en-${a}]`).forEach(el => {
        el.setAttribute(a, el.getAttribute(`data-${lang}-${a}`));
      });
    });
  }
  function toggle() {
    lang = lang === 'en' ? 'zh' : 'en';
    try {
      localStorage.setItem(KEY, lang);
    } catch (e) { /* 下次再選一次 */ }
    apply();
    subs.forEach(f => f(lang));
  }

  window.I18N = { t, set, toggle, onChange: f => subs.push(f), get lang() { return lang; } };
  apply();
})();
