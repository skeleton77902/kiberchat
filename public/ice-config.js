// ============================================
// ICE SERVERS — ЗАПАСНОЙ вариант для WebRTC
// ============================================
// Основной список приходит с сервера (GET /api/ice) и собирается из переменных окружения
// (METERED_DOMAIN + METERED_API_KEY, либо TURN_URLS + TURN_USERNAME + TURN_CREDENTIAL, либо TURN_URLS + TURN_SECRET).
// Этот файл используется только если /api/ice недоступен. Публичный TURN без регистрации нестабилен,
// поэтому для звонков между разными сетями (Wi-Fi <-> мобильный интернет) настрой собственный TURN.
window.ICE_CONFIG = {
    iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        {
            urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443?transport=tcp'],
            username: 'openrelayproject',
            credential: 'openrelayproject'
        }
    ],
    iceCandidatePoolSize: 0
};
