// ============================================
// ПРИЛОЖЕНИЕ: КАНАЛЫ, ЧАТ, СТИКЕРЫ
// ============================================

// ============================================
// ОТКРЫТИЕ ПРИЛОЖЕНИЯ
// ============================================
function openApp() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    initUI();
    if (typeof initSocket === 'function') initSocket();
    if (typeof loadContactsFromServer === 'function') loadContactsFromServer();
}


function toggleMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('mobileBackdrop');
    if (!sidebar || !backdrop) return;
    const open = sidebar.classList.toggle('mobile-open');
    backdrop.classList.toggle('show', open);
    document.body.classList.toggle('mobile-menu-open', open);
}

function closeMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('mobileBackdrop');
    if (sidebar) sidebar.classList.remove('mobile-open');
    if (backdrop) backdrop.classList.remove('show');
    document.body.classList.remove('mobile-menu-open');
}

function closeMobileSidebarOnNavigation() {
    if (window.matchMedia('(max-width: 768px)').matches) closeMobileSidebar();
}

function logout() {
    if (!confirm('Выйти из Cash-Line?')) return;

    if (peer) {
        try { peer.destroy(); } catch (e) {}
        peer = null;
    }

    if (localStream) {
        try { localStream.getTracks().forEach(t => t.stop()); } catch (e) {}
        localStream = null;
    }

    try { socket && socket.disconnect(); } catch (e) {}
    fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => { DB.remove('user'); location.reload(); });
}

function initUI() {
    document.getElementById('myAvatar').textContent = currentUser.username[0].toUpperCase();
    document.getElementById('myAvatar').style.background = isFounder(currentUser.username)
        ? '#f5d547'
        : currentUser.color;
    document.getElementById('myName').textContent = currentUser.username;
    document.getElementById('myEngine').textContent = isFounder(currentUser.username)
        ? '👑 ЛЕГЕНДА'
        : 'Путешественник';

    if (isFounder(currentUser.username)) {
        document.getElementById('myCrown').style.display = 'block';
    }

    renderChannels();
    selectChannel('general');
    document.body.classList.remove('mobile-in-chat');
    renderFriends();
    renderMobileChatList();
    refreshStats();
    renderBuilds();
    renderFeedback();

    updateActivity();
    setInterval(updateActivity, 60000);

}

// ============================================
// КАНАЛЫ
// ============================================
function renderChannels() {
    const channels = DB.get('channels', ['general']);
    const container = document.getElementById('channelsList');
    const icons = { general: 'fa-hashtag' };

    container.innerHTML = channels.map(ch => {
        const isDM = ch.startsWith('dm_');
        let displayName = ch;
        let dmOther = null;

        if (isDM) {
            dmOther = getDmPartner(ch) || ch.substring(3);
            displayName = '@' + dmOther;
        }

        const icon = isDM ? 'fa-user' : (icons[ch] || 'fa-hashtag');
        const isFounderDM = isDM && displayName.toLowerCase().includes(FOUNDER_USERNAME);
        const isPoopDM = isDM && displayName.toLowerCase().includes(POOP_USERNAME);

        let prefix = '';
        if (isFounderDM) prefix = '👑 ';
        else if (isPoopDM) prefix = '💩 ';

        return `
            <div class="channel ${currentChannel === ch ? 'active' : ''}" onclick="selectChannel('${ch}')">
                <span class="channel-icon"><i class="fas ${icon}"></i></span>
                <span>${prefix}${displayName}</span>
                ${isDM ? unreadBadgeHtml(dmOther) : ''}
            </div>
        `;
    }).join('') + `
        <div class="channel" onclick="addChannel()" style="color: var(--text2); font-size: 13px;">
            <span class="channel-icon"><i class="fas fa-plus"></i></span>
            <span>Новый канал</span>
        </div>
    `;
}

function addChannel() {
    const name = prompt('Название измерения:');
    if (!name) return;
    const clean = name.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!clean) return;

    const channels = DB.get('channels', ['general']);
    if (channels.includes(clean)) return toast('Уже существует', 'error');

    channels.push(clean);
    DB.set('channels', channels);
    renderChannels();
    toast(`#${clean} создано`, 'success');
}

function selectChannel(name) {
    closeMobileSidebarOnNavigation();
    const savedChannels = DB.get('channels', ['general']);
    if (!savedChannels.includes(name)) { savedChannels.push(name); DB.set('channels', savedChannels); }
    currentChannel = name;
    renderChannels();
    renderMessages();

    const callBtn = document.getElementById('callBtn');

    if (name.startsWith('dm_')) {
        const other = getDmPartner(name) || name.substring(3);

        document.getElementById('currentChannel').textContent = '💬 ' + other;

        let sub = 'частный канал';
        if (isFounder(other)) sub = '👑 Легенда';
        else if (isPoop(other)) sub = '💩 Какашка';
        document.getElementById('currentChannelSub').textContent = sub;

        callBtn.style.display = 'flex';
    } else {
        document.getElementById('currentChannel').textContent = '#' + name;
        document.getElementById('currentChannelSub').textContent = 'измерение';
        callBtn.style.display = 'none';
    }
    updateChatActions();
    renderMobileChatList();
    if (window.matchMedia('(max-width: 768px)').matches) document.body.classList.add('mobile-in-chat');
}

function switchView(view, btn) {
    closeMobileSidebarOnNavigation();
    currentView = view;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('view-' + view).classList.add('active');

    if (view === 'playtests') {
        refreshStats();
        renderBuilds();
    }
    if (view === 'feedback') renderFeedback();
}

// ============================================
// ЧАТ — ОТОБРАЖЕНИЕ СООБЩЕНИЙ
// ============================================
function renderMessages() {
    const messages = DB.get('messages', {});
    const msgs = messages[currentChannel] || [];
    const container = document.getElementById('chatMessages');

    if (msgs.length === 0) {
        container.innerHTML = `
            <div style="text-align:center;padding:60px 20px;color:var(--text2);font-style:italic;">
                Пока нет сообщений. Начни разговор первым.
            </div>`;
        return;
    }

    const users = DB.get('users', {});

    container.innerHTML = msgs.map(m => {
        const isFound = isFounder(m.author);
        const isPoopUser = isPoop(m.author);
        const color = users[m.author]?.color || (isFound ? '#f5d547' : '#97ce4c');
        const time = new Date(m.time).toLocaleTimeString('ru-RU', {
            hour: '2-digit', minute: '2-digit'
        });

        let badge = '';
        if (isFound) badge = '<span class="founder-crown">👑</span>';
        else if (isPoopUser) badge = '<span class="poop-badge">💩</span>';

        let msgBadge = '';
        if (isFound) msgBadge = '<span class="msg-badge badge-founder">ЛЕГЕНДА</span>';
        else if (isPoopUser) msgBadge = '<span class="msg-badge badge-poop">КАКАШКА</span>';

        let content;
        if (m.type === 'sticker') {
            content = `<div class="msg-sticker">${m.text}</div>`;
        } else if (m.type === 'gif') {
            content = `<img src="${m.text}" class="msg-gif">`;
        } else {
            content = `<div class="msg-text">${escapeHtml(m.text)}</div>`;
        }

        return `
            <div class="msg ${isFound ? 'msg-founder' : ''} ${isPoopUser ? 'msg-poop' : ''}">
                <div class="msg-avatar avatar-wrap" style="background:${color}">
                    ${m.author[0].toUpperCase()}
                    ${badge}
                </div>
                <div class="msg-body">
                    <div class="msg-header">
                        <span class="msg-author" style="color:${color}">${escapeHtml(m.author)}</span>
                        ${msgBadge}
                        <span class="msg-time">${time}</span>
                    </div>
                    ${content}
                </div>
            </div>
        `;
    }).join('');

    container.scrollTop = container.scrollHeight;
}

// ============================================
// ОТПРАВКА СООБЩЕНИЯ
// ============================================
function sendMessage() {
    const input = document.getElementById('messageInput');
    const text = input.value.trim();
    if (!text) return;

    const messages = DB.get('messages', {});
    if (!messages[currentChannel]) messages[currentChannel] = [];

    messages[currentChannel].push({
        author: currentUser.username,
        text: text,
        time: Date.now()
    });
    DB.set('messages', messages);

    if (currentChannel.startsWith('dm_')) {
        const parts = currentChannel.substring(3).split('_');
        const other = parts.find(p => p !== currentUser.username);
        sendDataToPeer(other, {
            type: 'message',
            text: text,
            author: currentUser.username
        });
    }

    input.value = '';
    input.style.height = 'auto';
    renderMessages();
    renderMobileChatList();
}

function handleInputKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

function autoResize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

// ============================================
// СТИКЕРЫ / ЭМОДЗИ / GIF
// ============================================
const EMOJIS = [
    '😀','😃','😄','😁','😆','😅','🤣','😂','🙂','😉','😊','🥰','😍','🤩','😘','😋',
    '😛','😜','🤪','😝','🤑','🤗','🤭','🤔','🤐','😐','😏','😒','🙄','😬','😴','😷',
    '🤒','🥵','🥶','😵','🤯','🥳','😎','🤓','🧐','😕','😢','😭','😱','😡','🤬','😈',
    '💀','💩','🤡','👻','👽','👾','🤖','❤️','🧡','💛','💚','💙','💜','🖤','💔','💕',
    '💖','👍','👎','👌','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','👇','✋','🤚','👋',
    '🤝','🙏','💪','👀','🧪','⚗️','🧬','🔬','🛸','🚀','🪐','⭐','🌌','🌀'
];

const STICKERS = [
    '🧪','⚗️','🧬','🔬','🛸','🚀','🪐','⭐','🌌','🌀','👽','🤖','👾','🎮','💀','👻',
    '🐱','🐶','🐸','🦄','🐙','🦑','🐉','🦖','🦕','🌈','☄️','🔥','⚡','❄️','💎','👑',
    '🎩','🍕','🍔','🌮','🍩','🧁','🍺','🥃','💊','🚬','🎸','🎤','🎧','💻','📱','📺'
];

const GIFS = [
    'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif',
    'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif',
    'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
    'https://media.giphy.com/media/blSTtZehjAZ8I/giphy.gif',
    'https://media.giphy.com/media/XsUtdIeJ0MWMo/giphy.gif',
    'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif',
    'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.gif',
    'https://media.giphy.com/media/7rj2ZgttvgomY/giphy.gif',
    'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif'
];

let currentEmojiTab = 'emoji';

function toggleEmojiPicker(e) {
    e.stopPropagation();
    const picker = document.getElementById('emojiPicker');
    picker.classList.toggle('show');
    if (picker.classList.contains('show')) renderEmojiGrid();
}

function switchEmojiTab(tab, btn) {
    currentEmojiTab = tab;
    document.querySelectorAll('.emoji-picker-tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    renderEmojiGrid();
}

function renderEmojiGrid() {
    const grid = document.getElementById('emojiGrid');

    if (currentEmojiTab === 'emoji') {
        grid.style.gridTemplateColumns = 'repeat(8, 1fr)';
        grid.innerHTML = EMOJIS.map(e =>
            `<div class="emoji-item" onclick="insertEmoji('${e}')">${e}</div>`
        ).join('');
    } else if (currentEmojiTab === 'stickers') {
        grid.style.gridTemplateColumns = 'repeat(4, 1fr)';
        grid.innerHTML = STICKERS.map(s =>
            `<div class="sticker-item" onclick="sendSticker('${s}')">${s}</div>`
        ).join('');
    } else {
        grid.style.gridTemplateColumns = 'repeat(3, 1fr)';
        grid.innerHTML = GIFS.map((g, i) =>
            `<div class="sticker-item" onclick="sendGif(${i})" 
                style="background-image:url('${g}');background-size:cover;background-position:center;">
            </div>`
        ).join('');
    }
}

function insertEmoji(emoji) {
    document.getElementById('messageInput').value += emoji;
    document.getElementById('messageInput').focus();
}

function sendSticker(sticker) {
    if (!currentChannel) return;

    const messages = DB.get('messages', {});
    if (!messages[currentChannel]) messages[currentChannel] = [];

    messages[currentChannel].push({
        author: currentUser.username,
        text: sticker,
        time: Date.now(),
        type: 'sticker'
    });
    DB.set('messages', messages);

    if (currentChannel.startsWith('dm_')) {
        const other = currentChannel.substring(3).split('_').find(p => p !== currentUser.username);
        sendDataToPeer(other, {
            type: 'message', text: sticker,
            author: currentUser.username, msgType: 'sticker'
        });
    }

    document.getElementById('emojiPicker').classList.remove('show');
    renderMessages();
}

function sendGif(index) {
    if (!currentChannel) return;

    const messages = DB.get('messages', {});
    if (!messages[currentChannel]) messages[currentChannel] = [];

    messages[currentChannel].push({
        author: currentUser.username,
        text: GIFS[index],
        time: Date.now(),
        type: 'gif'
    });
    DB.set('messages', messages);

    if (currentChannel.startsWith('dm_')) {
        const other = currentChannel.substring(3).split('_').find(p => p !== currentUser.username);
        sendDataToPeer(other, {
            type: 'message', text: GIFS[index],
            author: currentUser.username, msgType: 'gif'
        });
    }

    document.getElementById('emojiPicker').classList.remove('show');
    renderMessages();
}

function openGifPicker() {
    document.getElementById('emojiPicker').classList.add('show');
    switchEmojiTab('gifs', document.querySelectorAll('.emoji-picker-tab')[2]);
}

// ============================================
// ЗАКРЫТИЕ PICKER ПО КЛИКУ
// ============================================
document.addEventListener('click', (e) => {
    const picker = document.getElementById('emojiPicker');
    if (picker && picker.classList.contains('show') &&
        !picker.contains(e.target) &&
        !e.target.closest('button[onclick*="toggleEmojiPicker"]') &&
        !e.target.closest('button[onclick*="openGifPicker"]')) {
        picker.classList.remove('show');
    }
});

// Закрытие модалок по клику вне
document.querySelectorAll('.modal-bg').forEach(bg => {
    bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.remove('show');
    });
});

console.log('✅ app.js загружен');
// ===== SERVER-BACKED CHAT =====
// Источник правды — сервер. localStorage хранит только список каналов и кеш пользователей.
// Сообщения отправляются обычным HTTP-запросом (с повтором при сбое), а Socket.IO нужен для мгновенной доставки.
const dmState = {};   // id собеседника -> { msgs: [], loaded: boolean }
let renderToken = 0;

function dmGet(contactId) {
    const key = Number(contactId);
    return dmState[key] || (dmState[key] = { msgs: [], loaded: false });
}

function cachedUserById(id) {
    if (currentUser && Number(id) === Number(currentUser.userId)) return currentUser.username;
    const users = DB.get('users', {});
    return Object.keys(users).find(name => Number(users[name].id) === Number(id)) || null;
}

async function resolveUsername(id) {
    const cached = cachedUserById(id);
    if (cached) return cached;
    try {
        const u = await apiJson('/api/user/' + Number(id));
        if (u && u.username) {
            const users = DB.get('users', {});
            users[u.username] = { username: u.username, id: u.id, color: u.avatar_color, eternalStatus: u.eternal_status, status: u.status };
            DB.set('users', users);
            return u.username;
        }
    } catch (_) {}
    return null;
}

async function getCurrentContactId() {
    const other = getDmPartner(currentChannel);
    if (!other) return null;
    const cached = DB.get('users', {})[other];
    if (cached && cached.id) return Number(cached.id);
    try {
        const u = await apiJson('/api/user-by-name/' + encodeURIComponent(other));
        if (u && u.id) {
            const users = DB.get('users', {});
            users[other] = { username: u.username, id: u.id, color: u.avatar_color, eternalStatus: u.eternal_status };
            DB.set('users', users);
            return Number(u.id);
        }
    } catch (_) {}
    return null;
}

function currentContactIdSync() {
    const other = getDmPartner(currentChannel);
    const user = other && DB.get('users', {})[other];
    return user && user.id ? Number(user.id) : null;
}

function isViewingDm(username) {
    return !!currentChannel && currentChannel.startsWith('dm_') && getDmPartner(currentChannel) === username
        && currentView === 'chat' && document.visibilityState === 'visible';
}

function ensureDmChannel(username, quiet) {
    if (!username || username === currentUser.username) return;
    const name = dmChannelName(currentUser.username, username);
    const channels = [...new Set(DB.get('channels', ['general']))];
    if (!channels.includes(name)) channels.push(name);
    DB.set('channels', channels);
    if (!quiet) renderChannels();
}

function serverRowToMsg(m) {
    const senderId = Number(m.sender_id);
    return {
        id: m.id,
        clientId: m.clientId || m.client_id || null,
        author: senderId === Number(currentUser.userId) ? currentUser.username : (cachedUserById(senderId) || m.author || 'User'),
        text: m.message !== undefined ? m.message : m.text,
        type: m.type || 'text',
        time: new Date(m.created_at).getTime() || Date.now(),
        sender_id: senderId
    };
}

// История с сервера + всё, что пришло/отправилось, пока она грузилась (снимок истории мог устареть).
// Сообщения никогда не выбрасываем: объединяем по id/clientId, подтверждённые сортируем по id, неотправленные — в конец.
function mergeHistory(st, rows) {
    const fromServer = rows.map(serverRowToMsg);
    const ids = new Set(fromServer.map(m => m.id));
    const clientIds = new Set(fromServer.map(m => m.clientId).filter(Boolean));
    const local = st.msgs.filter(m => !(m.id && ids.has(m.id)) && !(m.clientId && clientIds.has(m.clientId)));
    const confirmed = fromServer.concat(local.filter(m => m.id)).sort((a, b) => a.id - b.id);
    const unsent = local.filter(m => !m.id).sort((a, b) => a.time - b.time);
    return confirmed.concat(unsent);
}

// Убираем возможные дубли подтверждённых сообщений (одинаковый id), порядок сохраняем.
function dedupeById(st) {
    const seen = new Set();
    st.msgs = st.msgs.filter(m => { if (!m.id) return true; if (seen.has(m.id)) return false; seen.add(m.id); return true; });
}

// Добавляет сообщение или обновляет уже существующее (по id или clientId) ПРЯМО В ТОМ ЖЕ объекте.
// true — сообщение новое, false — оно уже было (дубль от сокета/повтора).
function upsertMessage(st, msg) {
    const idx = st.msgs.findIndex(x => (x.id && msg.id && x.id === msg.id) || (x.clientId && msg.clientId && x.clientId === msg.clientId));
    if (idx >= 0) { Object.assign(st.msgs[idx], msg, { pending: false, failed: false }); dedupeById(st); return false; }
    st.msgs.push(msg);
    return true;
}

function updateChatActions() {
    const actions = document.getElementById('chatActions');
    if (actions) actions.style.display = currentChannel && currentChannel.startsWith('dm_') ? 'flex' : 'none';
}
async function clearCurrentChat() {
    if (!currentChannel || !currentChannel.startsWith('dm_')) return;
    const other = getDmPartner(currentChannel);
    const id = await getCurrentContactId();
    if (!id || !confirm('Очистить всю переписку с @' + other + '? Сообщения будут удалены у обоих пользователей.')) return;
    try {
        await apiJson('/api/messages/' + id, { method: 'DELETE' });
        dmState[id] = { msgs: [], loaded: true };
        renderMessages();
        toast('Переписка очищена', 'success');
    } catch (e) { toast('Не удалось очистить чат: ' + e.message, 'error'); }
}
async function deleteCurrentChat() {
    if (!currentChannel || !currentChannel.startsWith('dm_')) return;
    const other = getDmPartner(currentChannel);
    const id = await getCurrentContactId();
    if (!id || !confirm('Удалить чат с @' + other + '? Переписка будет удалена у обоих, а пользователь исчезнет из друзей.')) return;
    try {
        await apiJson('/api/contacts/' + id, { method: 'DELETE' });
        delete dmState[id];
        const friends = DB.get('friends', {});
        friends[currentUser.username] = (friends[currentUser.username] || []).filter(n => n !== other);
        DB.set('friends', friends);
        const channels = DB.get('channels', ['general']).filter(n => n !== currentChannel);
        DB.set('channels', channels);
        currentChannel = 'general';
        renderFriends(); renderChannels(); selectChannel('general');
        toast('Чат удалён', 'success');
    } catch (e) { toast('Не удалось удалить чат: ' + e.message, 'error'); }
}

// ---------------------------------------------------------------- отрисовка
function renderLocalMessages(msgs, container, forceScroll) {
    if (!msgs.length) {
        container.innerHTML = '<div style="text-align:center;padding:60px 20px;color:var(--text2);font-style:italic;">Тут пусто, как в голове Джерри...</div>';
        return;
    }
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 140;
    const users = DB.get('users', {});
    container.innerHTML = msgs.map(m => {
        const author = m.author || 'User';
        const isFound = isFounder(author);
        const isPoopUser = isPoop(author);
        const color = (users[author] && users[author].color) || (isFound ? '#f5d547' : '#97ce4c');
        const time = new Date(m.time || Date.now()).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        const badge = isFound ? '<span class="founder-crown">👑</span>' : (isPoopUser ? '<span class="poop-badge">💩</span>' : '');
        const msgBadge = isFound ? '<span class="msg-badge badge-founder">ЛЕГЕНДА</span>' : (isPoopUser ? '<span class="msg-badge badge-poop">КАКАШКА</span>' : '');
        let content;
        if (m.type === 'sticker') {
            content = `<div class="msg-sticker">${escapeHtml(m.text)}</div>`;
        } else if (m.type === 'gif' && safeHttpsUrl(m.text)) {
            content = `<img src="${escapeHtml(safeHttpsUrl(m.text))}" class="msg-gif" alt="GIF" loading="lazy">`;
        } else {
            content = `<div class="msg-text">${escapeHtml(m.text)}</div>`;
        }
        let state = '';
        if (m.pending) state = '<span class="msg-state">⏳ отправка…</span>';
        else if (m.failed) state = `<span class="msg-state msg-state-failed" onclick="retryMessage('${escapeHtml(m.clientId)}')">❌ не отправлено · повторить</span>`;
        const own = !!currentUser && author === currentUser.username;
        return `<div class="msg ${own ? 'msg-own' : 'msg-incoming'} ${isFound ? 'msg-founder' : ''} ${isPoopUser ? 'msg-poop' : ''} ${m.pending ? 'msg-pending' : ''}">${own ? '' : '<div class="msg-avatar avatar-wrap" style="background:' + escapeHtml(color) + '">' + escapeHtml((author[0] || '?').toUpperCase()) + badge + '</div>'}<div class="msg-body"><div class="msg-header"><span class="msg-author" style="color:${escapeHtml(color)}">${escapeHtml(author)}</span>${msgBadge}<span class="msg-time">${time}</span>${state}</div>${content}</div></div>`;
    }).join('');
    if (forceScroll || nearBottom) container.scrollTop = container.scrollHeight;
}

function renderDm(contactId, forceScroll) {
    const container = document.getElementById('chatMessages');
    if (!container || currentContactIdSync() !== Number(contactId)) return; // открыт другой чат
    renderLocalMessages(dmGet(contactId).msgs, container, forceScroll);
}

async function renderMessages() {
    const container = document.getElementById('chatMessages');
    if (!container) return;
    if (!currentChannel || !currentChannel.startsWith('dm_')) {
        renderLocalMessages(DB.get('messages', {})[currentChannel] || [], container, true);
        return;
    }
    const token = ++renderToken;
    const contactId = await getCurrentContactId();
    if (token !== renderToken) return;
    if (!contactId) { renderLocalMessages([], container); return; }
    const st = dmGet(contactId);
    unreadCounts[contactId] = 0; renderChannels(); renderFriends(); updateTitleBadge();
    if (st.loaded) renderLocalMessages(st.msgs, container, true);
    else container.innerHTML = '<div style="text-align:center;padding:60px 20px;color:var(--text2);">⏳ Загружаю сообщения...</div>';
    try {
        const rows = await apiJson('/api/messages/' + contactId);
        st.msgs = mergeHistory(st, rows);
        st.loaded = true;
        unreadCounts[contactId] = 0;
        if (token === renderToken) renderLocalMessages(st.msgs, container, true);
        renderChannels(); renderFriends(); updateTitleBadge();
    } catch (e) {
        if (token === renderToken && !st.loaded) {
            container.innerHTML = '<div style="text-align:center;padding:60px 20px;color:var(--red);">❌ ' + escapeHtml(e.message) +
                '<br><button class="btn btn-primary" style="margin-top:14px" onclick="renderMessages()">Повторить</button></div>';
        }
    }
}

// ---------------------------------------------------------------- отправка
function newClientId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

async function sendChatMessage(text, type) {
    const receiverId = await getCurrentContactId();
    if (!receiverId) { toast('❌ Собеседник не найден', 'error'); return false; }
    const st = dmGet(receiverId);
    const msg = { clientId: newClientId(), author: currentUser.username, text, type: type || 'text', time: Date.now(), sender_id: currentUser.userId, receiverId, pending: true };
    st.msgs.push(msg);
    deliverMessage(msg, true);
    return true;
}

// Сообщение сразу появляется в чате («отправка…») и уходит на сервер; при сбое можно нажать «повторить».
// clientId делает повтор безопасным: сервер не создаст дубль.
async function deliverMessage(msg, forceScroll) {
    msg.pending = true; msg.failed = false;
    renderDm(msg.receiverId, forceScroll);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000); // бесплатный Render просыпается до ~минуты
    try {
        const saved = await apiJson('/api/messages', {
            method: 'POST',
            signal: ctrl.signal,
            body: JSON.stringify({ receiverId: msg.receiverId, message: msg.text, type: msg.type, clientId: msg.clientId })
        });
        const st = dmGet(msg.receiverId);
        const real = serverRowToMsg(saved);
        real.clientId = msg.clientId;
        Object.assign(msg, real, { pending: false, failed: false });
        // Запись в списке могла быть заменена (эхо сокета или перезагрузка истории) — ищем её по id/clientId.
        const idx = st.msgs.findIndex(x => x === msg || (x.id && x.id === real.id) || (x.clientId && x.clientId === msg.clientId));
        if (idx >= 0) Object.assign(st.msgs[idx], real, { pending: false, failed: false });
        else st.msgs.push(msg);
        dedupeById(st);
    } catch (e) {
        msg.pending = false; msg.failed = true;
        toast('❌ ' + (e.name === 'AbortError' ? 'Сервер не отвечает. Нажми «повторить» под сообщением.' : e.message), 'error');
    } finally { clearTimeout(timer); }
    renderDm(msg.receiverId);
}

function retryMessage(clientId) {
    for (const key of Object.keys(dmState)) {
        const msg = dmState[key].msgs.find(m => m.clientId === clientId && !m.id);
        if (msg) { deliverMessage(msg, true); return; }
    }
}

async function sendMessage() {
    const input = document.getElementById('messageInput');
    const text = input.value.trim();
    if (!text || !currentChannel) return;
    if (!currentChannel.startsWith('dm_')) {
        // Общие каналы пока локальные (хранятся только в этом браузере) — как и раньше.
        const messages = DB.get('messages', {});
        if (!messages[currentChannel]) messages[currentChannel] = [];
        messages[currentChannel].push({ author: currentUser.username, text, time: Date.now(), type: 'text' });
        DB.set('messages', messages);
        input.value = ''; input.style.height = 'auto';
        renderMessages();
        return;
    }
    input.value = ''; input.style.height = 'auto';
    if (!(await sendChatMessage(text, 'text'))) input.value = text;
}

async function sendSticker(sticker) {
    document.getElementById('emojiPicker').classList.remove('show');
    if (!currentChannel || !currentChannel.startsWith('dm_')) return toast('❌ Открой личный чат', 'error');
    await sendChatMessage(sticker, 'sticker');
}

async function sendGif(index) {
    document.getElementById('emojiPicker').classList.remove('show');
    if (!currentChannel || !currentChannel.startsWith('dm_')) return toast('❌ Открой личный чат', 'error');
    await sendChatMessage(GIFS[index], 'gif');
}

// ---------------------------------------------------------------- приём
let pingCtx = null;
function playPing() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        pingCtx = pingCtx || new AudioCtx();
        if (pingCtx.state === 'suspended') pingCtx.resume().catch(() => {});
        const t = pingCtx.currentTime, osc = pingCtx.createOscillator(), gain = pingCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t); osc.frequency.exponentialRampToValueAtTime(1175, t + 0.08);
        gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.06, t + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(gain); gain.connect(pingCtx.destination); osc.start(t); osc.stop(t + 0.25);
    } catch (_) {}
}

function notifyIncoming(name, msg) {
    const preview = msg.type === 'sticker' ? msg.text : (msg.type === 'gif' ? 'GIF' : String(msg.text).slice(0, 60));
    toast(`💬 ${name}: ${preview}`, 'info');
    updateTitleBadge();
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}
    playPing();
}

// Событие Socket.IO «new_message»: приходит и получателю, и (эхом) другим вкладкам отправителя.
async function handleSocketMessage(data) {
    if (!currentUser || !data) return;
    const mine = Number(data.sender_id) === Number(currentUser.userId);
    const otherId = mine ? Number(data.receiver_id) : Number(data.sender_id);
    const st = dmGet(otherId);
    const msg = serverRowToMsg(data);
    upsertMessage(st, msg); // копим всегда: история могла быть ещё в пути
    const otherName = await resolveUsername(otherId);
    if (!otherName) return;
    const viewing = isViewingDm(otherName);
    if (mine) { if (viewing) renderDm(otherId); return; }
    ensureDmChannel(otherName, true);
    if (viewing) {
        renderDm(otherId);
        apiJson('/api/messages/' + otherId + '/read', { method: 'POST' }).catch(() => {});
    } else {
        unreadCounts[otherId] = (unreadCounts[otherId] || 0) + 1;
        notifyIncoming(otherName, msg);
    }
    renderChannels(); renderFriends(); updateTitleBadge();
}

// После обрыва связи (в том числе когда сервер «просыпается») подтягиваем пропущенное.
async function resyncAfterReconnect() {
    if (!currentUser) return;
    await loadContactsFromServer();
    if (currentChannel && currentChannel.startsWith('dm_')) renderMessages();
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !currentUser) return;
    if (socket && !socket.connected && !socket.active) socket.connect();
    const name = getDmPartner(currentChannel);
    const id = currentContactIdSync();
    if (name && id && isViewingDm(name) && unreadCounts[id]) {
        unreadCounts[id] = 0;
        apiJson('/api/messages/' + id + '/read', { method: 'POST' }).catch(() => {});
        renderChannels(); renderFriends(); updateTitleBadge();
    }
});
window.addEventListener('online', () => { if (socket && !socket.connected && !socket.active) socket.connect(); });


// Mobile navigation actions — reuse existing application flows.
function mobileNavChats(button) {
    document.body.classList.remove('mobile-in-chat','mobile-profile-open');
    renderMobileChatList();
    document.querySelectorAll('.mobile-bottom-nav button').forEach(b=>b.classList.remove('active'));
    if(button) button.classList.add('active');
    const chatTab=document.querySelector('.tabs .tab');
    if(chatTab) switchView('chat',chatTab);
}
function mobileNavCalls() {
    if(typeof currentChannel==='string' && currentChannel.startsWith('dm_')) startCall();
    else { toast('Открой личный чат, чтобы начать звонок'); }
}
function mobileNavContacts() {
    document.querySelectorAll('.mobile-bottom-nav button').forEach(b=>b.classList.remove('active'));
    const buttons=document.querySelectorAll('.mobile-bottom-nav button'); if(buttons[3]) buttons[3].classList.add('active');
    document.body.classList.remove('mobile-in-chat','mobile-profile-open');
    const chatTab=document.querySelector('.tabs .tab');
    if(chatTab) switchView('chat',chatTab);
    toggleMobileSidebar();
}
function mobileNavSettings() {
    document.body.classList.remove('mobile-in-chat');
    document.body.classList.add('mobile-profile-open');
    document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
    const profile=document.getElementById('view-profile');
    if(profile) profile.classList.add('active');
    document.querySelectorAll('.mobile-bottom-nav button').forEach(b=>b.classList.remove('active'));
    const buttons=document.querySelectorAll('.mobile-bottom-nav button'); if(buttons[4]) buttons[4].classList.add('active');
    renderMobileProfile();
}
function renderMobileProfile() {
    if(!currentUser) return;
    const name=document.getElementById('mobileProfileName');
    const id=document.getElementById('mobileProfileId');
    const bio=document.getElementById('mobileProfileBio');
    const privacy=document.getElementById('mobileProfilePrivacy');
    if(name) name.textContent=currentUser.username;
    if(id) id.textContent=currentUser.dedsecId?'ID '+currentUser.dedsecId:'@'+currentUser.username;
    if(bio) bio.textContent=currentUser.bio||'Лучший мессенджер для твоих целей!';
    if(privacy) privacy.textContent=currentUser.has2FA?'2FA включена':'Защищённая сессия';
}
function mobileOpenSupport() {
    document.body.classList.remove('mobile-profile-open','mobile-in-chat');
    document.querySelectorAll('.mobile-bottom-nav button').forEach(b=>b.classList.remove('active'));
    const chatTab=document.querySelector('.tabs .tab');
    const supportTab=document.querySelectorAll('.tabs .tab')[3];
    if(supportTab) switchView('support',supportTab);
    const nav=document.querySelector('.mobile-bottom-nav button:last-child');
    if(nav) nav.classList.add('active');
}


/* Mobile Cash-Line chat list — rendered from the current account's real data. */
let mobileChatFilter = 'all';
function setMobileChatFilter(filter, button) {
    mobileChatFilter = filter;
    document.querySelectorAll('.mobile-chat-filters button').forEach(b=>b.classList.toggle('active',b===button));
    renderMobileChatList();
}
function mobileChatBack() {
    document.body.classList.remove('mobile-in-chat');
    renderMobileChatList();
}
function renderMobileChatList() {
    const list=document.getElementById('mobileChatList');
    if(!list || typeof currentUser==='undefined' || !currentUser) return;
    const search=(document.getElementById('mobileChatSearch')?.value||'').trim().toLowerCase();
    const users=DB.get('users',{});
    const messages=DB.get('messages',{});
    const channels=DB.get('channels',['general']);
    const entries=[];
    const seen=new Set();
    const add=(channel,type,name,online,color,contactId)=>{
        if(seen.has(channel)) return;
        seen.add(channel);
        // Личные переписки хранятся в серверном кеше dmState, а общие каналы — в DB.
        const cachedDm=contactId&&typeof dmState!=='undefined'?dmState[Number(contactId)]?.msgs:null;
        const msgs=type==='personal'?(cachedDm||messages[channel]||[]):(messages[channel]||[]);
        const last=msgs.length?msgs[msgs.length-1]:null;
        const preview=last?(last.type==='sticker'?'Стикер':last.type==='gif'?'GIF':String(last.text||'')):(type==='channel'?'Канал Cash-Line':'Начни общение');
        const time=last?.time?new Date(last.time).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
        const unread=type==='personal'&&contactId&&typeof unreadCounts!=='undefined'?(Number(unreadCounts[Number(contactId)])||0):0;
        entries.push({channel,type,name,online:!!online,color:color||'#163322',preview,time,lastTime:last?.time||0,unread});
    };
    getFriends(currentUser.username).forEach(name=>{
        const channel=dmChannelName(currentUser.username,name),u=users[name]||{};
        add(channel,'personal',name,isUserOnline(name),u.color,u.id);
    });
    channels.forEach(ch=>{
        if(ch.startsWith('dm_')){
            const name=getDmPartner(ch)||ch.slice(3),u=users[name]||{};
            add(ch,'personal',name,isUserOnline(name),u.color,u.id);
        } else add(ch,'channel','#'+ch,false,'#123A2B',null);
    });
    entries.sort((a,b)=>b.lastTime-a.lastTime);
    // В текущей серверной модели есть личные диалоги и каналы; групповые чаты пока не поддерживаются.
    const counts={all:entries.length,personal:entries.filter(e=>e.type==='personal').length,groups:0,channels:entries.filter(e=>e.type==='channel').length};
    document.querySelectorAll('.mobile-chat-filters button').forEach(button=>{
        const filter=(button.getAttribute('onclick')||'').match(/setMobileChatFilter\('([^']+)'/);
        if(!filter) return;
        const label={all:'Все',personal:'Личные',groups:'Группы',channels:'Каналы'}[filter[1]];
        button.textContent=label+' '+(counts[filter[1]]||0);
    });
    const filtered=entries.filter(e=>{
        const matches=e.name.toLowerCase().includes(search)||e.preview.toLowerCase().includes(search);
        const category=mobileChatFilter==='all'||(mobileChatFilter==='personal'&&e.type==='personal')||(mobileChatFilter==='channels'&&e.type==='channel');
        return matches&&category;
    });
    if(!filtered.length){
        list.innerHTML='<div class="mobile-chat-empty">'+(mobileChatFilter==='groups'?'Групповые чаты пока не поддерживаются.':'Ничего не найдено')+'</div>';
        return;
    }
    list.innerHTML=filtered.map(e=>{
        const crown=e.type==='personal'&&isFounder(e.name)?'<span style="color:#D9B65D;margin-left:4px">♛</span>':'';
        const icon=e.type==='channel'?'<i class="fas fa-hashtag"></i>':escapeHtml(e.name.slice(0,1).toUpperCase());
        const online=e.online?'<span class="mobile-online-dot"></span>':'';
        const badge=e.unread>0?'<span class="mobile-unread">'+(e.unread>99?'99+':e.unread)+'</span>':'';
        const channelArg=JSON.stringify(e.channel).replace(/</g,'\\u003c');
        return '<button class="mobile-chat-item" type="button" onclick="selectChannel('+channelArg+')"><span class="mobile-chat-avatar">'+icon+online+'</span><span class="mobile-chat-copy"><span class="mobile-chat-line"><span class="mobile-chat-name">'+escapeHtml(e.name)+crown+'</span><span class="mobile-chat-meta"><span class="mobile-chat-time">'+escapeHtml(e.time)+'</span>'+badge+'</span></span><span class="mobile-chat-preview">'+escapeHtml(e.preview)+'</span></span></button>';
    }).join('');
}
