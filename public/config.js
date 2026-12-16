// ============================================
// ГЛОБАЛЬНЫЕ КОНСТАНТЫ И УТИЛИТЫ
// ============================================

// Константы пользователей
const FOUNDER_USERNAME = 'payk';
const POOP_USERNAME = 'krutoy_sigma';

// Проверка статуса
function isFounder(username) {
    return username && username.toLowerCase() === FOUNDER_USERNAME.toLowerCase();
}

function isPoop(username) {
    return username && username.toLowerCase() === POOP_USERNAME.toLowerCase();
}

// Глобальное состояние
let currentUser = null;
let tempUser = null;
let tempSecret = null;
let loginTargetUser = null;
let currentChannel = null;
let currentView = 'chat';
let currentPlaytestBuild = null;
let viewingProfile = null;
let peer = null;
let currentCall = null;
let activeCallId = null;
let localStream = null;
let socket = null;
let peerConnection = null;
let pendingCandidates = [];
let toastTimer = null;

// Состояние звонка
let callState = {
    active: false,
    incoming: false,
    ringing: false,
    muted: false,
    callPartner: null,
    startTime: null,
    timerInterval: null,
    ringToneNodes: []
};

// Активные PeerJS соединения (устаревшее, оставлено для совместимости)
const activeConnections = {};

// ============================================
// ЛИЧНЫЕ ЧАТЫ: имя канала <-> собеседник
// ============================================
// Раньше собеседник искался через split('_'), и чат ломался у ников с «_» (например krutoy_sigma).
function dmChannelName(a, b) { return 'dm_' + [a, b].sort().join('_'); }
function getDmPartner(channel, me) {
    me = me || (typeof currentUser !== 'undefined' && currentUser ? currentUser.username : null);
    if (!channel || !channel.startsWith('dm_') || !me) return null;
    const body = channel.slice(3);
    const candidates = [];
    if (body.startsWith(me + '_')) candidates.push(body.slice(me.length + 1));
    if (body.endsWith('_' + me)) candidates.push(body.slice(0, body.length - me.length - 1));
    const valid = candidates.filter(Boolean);
    if (!valid.length) return null;
    if (valid.length === 1) return valid[0];
    let known = {};
    try { known = JSON.parse(localStorage.getItem('kc_users')) || {}; } catch (_) {}
    return valid.find(c => known[c]) || valid[0];
}

// Непрочитанные: id собеседника -> количество
const unreadCounts = {};
function unreadForUsername(username) {
    let users = {};
    try { users = JSON.parse(localStorage.getItem('kc_users')) || {}; } catch (_) {}
    const id = users[username] && users[username].id;
    return id ? (unreadCounts[id] || 0) : 0;
}
function unreadBadgeHtml(username) {
    const n = unreadForUsername(username);
    return n > 0 ? `<span class="unread-badge">${n > 99 ? '99+' : n}</span>` : '';
}
const BASE_TITLE = document.title;
function updateTitleBadge() {
    const total = Object.values(unreadCounts).reduce((a, b) => a + (b || 0), 0);
    document.title = (total > 0 ? `(${total}) ` : '') + BASE_TITLE;
}

function setConnBanner(text, kind) {
    const el = document.getElementById('connBanner');
    if (!el) return;
    if (!text) { el.classList.remove('show'); return; }
    el.textContent = text;
    el.className = 'conn-banner show ' + (kind || '');
}

// ============================================
// БАЗА ДАННЫХ (localStorage)
// ============================================
const DB = {
    get(key, def) {
        try {
            return JSON.parse(localStorage.getItem('kc_' + key)) || def;
        } catch {
            return def;
        }
    },
    set(key, val) {
        localStorage.setItem('kc_' + key, JSON.stringify(val));
    },
    remove(key) {
        localStorage.removeItem('kc_' + key);
    }
};

// ============================================
// УТИЛИТЫ
// ============================================
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('show');
}

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
// В атрибут src можно подставлять только обычный https-адрес (иначе через «gif» можно внедрить скрипт).
function safeHttpsUrl(url) {
    return /^https:\/\/[^\s"'<>`]+$/.test(String(url || '')) ? String(url) : '';
}

function toast(message, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    
    el.textContent = message;
    el.className = 'toast show ' + type;
    
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

// ============================================
// ЗВЁЗДЫ НА ФОНЕ
// ============================================
(function createStars() {
    const container = document.getElementById('stars');
    if (!container) return;
    
    const colors = ['#97ce4c', '#00c9ff', '#f5d547'];

    for (let i = 0; i < 50; i++) {
        const star = document.createElement('div');
        star.className = 'star';
        star.style.left = Math.random() * 100 + '%';
        star.style.animationDuration = (Math.random() * 8 + 8) + 's';
        star.style.animationDelay = Math.random() * 8 + 's';

        const color = colors[Math.floor(Math.random() * colors.length)];
        star.style.background = color;
        star.style.boxShadow = `0 0 10px ${color}`;

        container.appendChild(star);
    }
})();

console.log('✅ config.js загружен');