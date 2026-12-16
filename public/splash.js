// Заставка при запуске приложения: чёрный фон, картинка /splash.png, золотая вспышка, плавное исчезновение.
// Показывается: в Android-приложении, в установленном PWA, а также по адресу /?splash=1 (удобно смотреть в браузере).
// Один раз за запуск: повторные перезагрузки страницы в этом же сеансе заставку не показывают. Нажатие по экрану пропускает её.
(function () {
  'use strict';
  var SPLASH_SRC = '/splash.png?v=1';   // заменил картинку — поменяй v=1 на v=2, чтобы телефон не держал старую
  var FADE_IN_MS = 600;                 // появление картинки
  var FLASH_DELAY_MS = 800;             // через сколько после появления «вспыхивает искра»
  var HOLD_MS = 2000;                   // сколько держим картинку на экране
  var FADE_OUT_MS = 700;                // плавное исчезновение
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
    '#kcSplash .kc-glow{position:absolute;top:0;right:0;bottom:0;left:0;pointer-events:none;opacity:0;mix-blend-mode:screen;' +
      'background:radial-gradient(circle at 50% 46%,rgba(255,205,80,.95) 0,rgba(255,170,30,.5) 30%,rgba(0,0,0,0) 72%)}' +
    '#kcSplash.kc-flash .kc-glow{animation:kcFlash 1.2s ease-out forwards}' +
    '@keyframes kcFlash{0%{opacity:0}30%{opacity:1}100%{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){#kcSplash img.kc-in{animation:none}#kcSplash .kc-glow{display:none}}';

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
