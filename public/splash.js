// Заставка при запуске приложения: чёрный фон, картинка /splash.png, золотая вспышка, плавное исчезновение.
// Показывается: в Android-приложении, в установленном PWA, а также по адресу /?splash=1 (удобно смотреть в браузере).
// Один раз за запуск: повторные перезагрузки страницы в этом же сеансе заставку не показывают. Нажатие по экрану пропускает её.
(function () {
  'use strict';
  var SPLASH_SRC = '/splash.png?v=1';   // заменил картинку — поменяй v=1 на v=2, чтобы телефон не держал старую
  var FADE_IN_MS = 450;                 // появление логотипа
  var FLASH_DELAY_MS = 0;               // без яркой вспышки
  var HOLD_MS = 1900;                   // время заставки
  var FADE_OUT_MS = 650;                // плавное исчезновение
  var MAX_WAIT_MS = 7000;               // если картинка не загрузилась — не блокируем приложение

  var force = /(?:^|[?&])splash=1(?:&|$)/.test(location.search);
  var inApp = /KiberChatApp/.test(navigator.userAgent || '') ||
    !!(window.Capacitor && (typeof window.Capacitor.isNativePlatform === 'function' ? window.Capacitor.isNativePlatform() : true));
  var standalone = false;
  try { standalone = !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); } catch (e) {}
  if (!force && !inApp && !standalone) return;
  try {
    if (!force) {
      if (sessionStorage.getItem('kcSplashShown')) return;
      sessionStorage.setItem('kcSplashShown', '1');
    }
  } catch (e) {}

  var css =
    '#kcSplash{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:#000;display:flex;align-items:center;justify-content:center;overflow:hidden;opacity:1;transition:opacity ' + FADE_OUT_MS + 'ms ease;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '#kcSplash.kc-hide{opacity:0;pointer-events:none}' +
    '#kcSplash img{width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity ' + FADE_IN_MS + 'ms ease;-webkit-user-drag:none;user-select:none}' +
    '#kcSplash img.kc-in{opacity:1;animation:kcZoom 3.4s ease-out forwards}' +
    '@keyframes kcZoom{from{transform:scale(1)}to{transform:scale(1.045)}}' +
    '#kcSplash .kc-glow{position:absolute;inset:0;pointer-events:none;opacity:.16;background:radial-gradient(ellipse at 50% 48%,rgba(25,105,75,.28),transparent 68%)}' +
    '.kc-cash{position:absolute;top:-18vh;left:var(--x);width:clamp(58px,15vw,104px);height:clamp(27px,7vw,48px);border:1px solid rgba(157,190,157,.48);border-radius:5px;background:linear-gradient(135deg,#a8b79b,#536f55 48%,#b5c3a5);box-shadow:0 5px 18px rgba(0,0,0,.35);color:#17291e;display:flex;align-items:center;justify-content:center;font:700 clamp(12px,3vw,20px) Georgia,serif;opacity:0;animation:kcCashFall var(--duration) linear var(--delay) forwards;pointer-events:none}' +
    '.kc-cash:before,.kc-cash:after{content:"";position:absolute;inset:4px;border:1px solid rgba(20,48,30,.35);border-radius:3px}.kc-cash:after{inset:8px 36%;border-radius:50%}' +
    '@keyframes kcCashFall{0%{transform:translate3d(0,-8vh,0) rotate(var(--tilt));opacity:0}8%{opacity:.78}88%{opacity:.7}100%{transform:translate3d(var(--drift),125vh,0) rotate(calc(var(--tilt) + 250deg));opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){#kcSplash img.kc-in{animation:none}.kc-cash{display:none}}';

  var style = document.createElement('style');
  style.textContent = css;
  var root = document.createElement('div');
  root.id = 'kcSplash';
  root.setAttribute('aria-hidden', 'true');
  var img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  var glow = document.createElement('div');
  glow.className = 'kc-glow';
  root.appendChild(img);
  // Десять спокойных стилизованных купюр падают на фоне, не перекрывая логотип.
  for (var i = 0; i < 10; i++) {
    var bill = document.createElement('div');
    bill.className = 'kc-cash';
    bill.textContent = '$100';
    bill.style.setProperty('--x', (4 + ((i * 37) % 91)) + 'vw');
    bill.style.setProperty('--delay', (i * 115) + 'ms');
    bill.style.setProperty('--duration', (2500 + (i % 4) * 420) + 'ms');
    bill.style.setProperty('--tilt', ((i % 2 ? 1 : -1) * (12 + i * 3)) + 'deg');
    bill.style.setProperty('--drift', ((i % 2 ? 1 : -1) * (25 + (i % 3) * 18)) + 'px');
    root.appendChild(bill);
  }
  root.appendChild(glow);
  document.documentElement.appendChild(style);
  document.documentElement.appendChild(root);

  var done = false;
  function hide() {
    if (done) return;
    done = true;
    root.classList.add('kc-hide');
    setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
      if (style.parentNode) style.parentNode.removeChild(style);
    }, FADE_OUT_MS + 100);
  }
  root.addEventListener('click', hide);

  var failTimer = setTimeout(hide, MAX_WAIT_MS);
  img.onload = function () {
    clearTimeout(failTimer);
    img.classList.add('kc-in');
    setTimeout(function () { root.classList.add('kc-flash'); }, FLASH_DELAY_MS);
    setTimeout(hide, FADE_IN_MS + HOLD_MS);
  };
  img.onerror = function () { clearTimeout(failTimer); setTimeout(hide, 200); };
  img.src = SPLASH_SRC;
})();
