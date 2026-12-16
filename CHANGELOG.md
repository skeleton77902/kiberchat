# KiberChat — журнал изменений

## 1.1.0 — исправлены сообщения и звонки, добавлена основа Android-приложения

### Главная причина «ничего не работает»
- В `index.html` не была подключена клиентская библиотека Socket.IO (`/socket.io/socket.io.js`). Из-за этого `io` не существовал, соединение не создавалось: сообщения не отправлялись, звонки не начинались.

### Сообщения
- Отправка идёт через `POST /api/messages` с `clientId`: сообщение сразу видно в чате («отправка…»), при сбое есть «повторить», дублей нет.
- История берёт **последние** 200 сообщений (раньше первые 200: в длинных чатах новые не показывались).
- Новое сообщение от собеседника создаёт чат, показывает счётчик непрочитанных, всплывающее уведомление, звук и счётчик в заголовке вкладки.
- Исправлена потеря сообщений при гонке «ответ на отправку / эхо сокета / загрузка истории».
- Время сообщений показывалось со сдвигом на часовой пояс: сервер теперь отдаёт ISO-время в UTC.
- Ники с символом `_` (например `krutoy_sigma`) ломали открытие чата и звонки: собеседник определялся через `split('_')`.
- Защита от XSS через сообщение типа «gif» (в `src` пускаются только https-адреса), `escapeHtml` теперь экранирует кавычки.
- Ограничение частоты отправки сообщений.

### Звонки
- ICE-серверы выдаёт сервер (`/api/ice`) из переменных окружения: Metered, статический TURN или coturn. Публичные TURN-данные из кода страницы больше не основной вариант.
- «Тихое» завершение (обрыв ICE, таймауты) раньше не сообщало серверу о конце звонка, и оба абонента навсегда становились «заняты»; теперь сообщает всегда, плюс серверная очистка зависших звонков.
- Ошибка от старого/чужого звонка (`call_failed`) больше не сбрасывает текущий звонок; запоздавшие ICE-кандидаты игнорируются.
- Короткий обрыв связи (смена сети, сворачивание) не сбрасывает звонок и статус «в сети» (пауза 8 секунд).
- Если звонок приняли на одной вкладке/устройстве, на остальных звонок прекращается.
- Проверка защищённого контекста для микрофона заменена на `isSecureContext`.
- Закрытие вкладки во время звонка сразу завершает его у собеседника.

### Надёжность сервера
- База сохраняется с задержкой и атомарно (запись во временный файл и переименование) вместо полной записи при каждом изменении.
- Опциональное хранение базы во внешней PostgreSQL (`DATABASE_URL`), сохранение при остановке сервера (SIGTERM).
- `/healthz`, `req.ip` вместо подделываемого заголовка для ограничения частоты, JSON-404 для неизвестных `/api`.
- Автоматическое переподключение клиента, баннер состояния связи, выход на экран входа при истёкшей сессии.
- Удалён устаревший service worker (он кешировал страницу навсегда) и ненужный скрипт PeerJS с unpkg, блокировавший загрузку страницы.

### Приложение
- Добавлена папка `app/` (Capacitor, Android) и workflow GitHub Actions для сборки APK.
- Заставка при запуске (`public/splash.js`, `public/splash.png`): показывается в приложении и установленном PWA, предпросмотр по `/?splash=1`.

---

## 1.0.0 — серверная архитектура

## What changed

- Server-authoritative authentication with bcrypt password hashing.
- HttpOnly, Secure, SameSite session cookie instead of client-side auth state.
- `/api/me` session validation on page load.
- Protected contacts, user lookup and direct-message endpoints.
- Direct messages are stored on the server and delivered through Socket.IO.
- Socket.IO identity comes from the authenticated session cookie; client `userId` is not trusted.
- WebRTC signaling is authorized against the authenticated user and their contacts.
- Basic login/registration rate limiting.
- Same-origin protection for API requests.
- Strong password validation is enforced server-side.
- `localStorage` is retained only as a non-sensitive UI cache.
- Online/offline state is maintained by authenticated Socket.IO connections.
- Existing visual design and playtest/feedback areas are preserved.

## Important deployment note

The current database engine is still SQLite/sql.js. On Render, configure `DB_PATH` to a file located on a Persistent Disk if you need data to survive restarts/redeploys. For multiple app instances, migrate the database and session/rate-limit state to PostgreSQL/shared storage.
