# Cash-Line Native for Android

Нативный Android-клиент на Kotlin + Jetpack Compose. Это отдельное приложение, не WebView и не Capacitor. Использует тот же сервер Cash-Line и его API.

## Сборка APK

Откройте папку `android-native` в Android Studio (JDK 17, Android SDK 36), дождитесь Gradle Sync и выполните **Build → Build APK(s)**. APK появится в `app/build/outputs/apk/debug/app-debug.apk`.

## Текущая основа

- Нативный Compose-интерфейс с тёмной изумрудной темой Cash-Line.
- Вход и регистрация через существующие `/api/login` и `/api/register`.
- Сохранение серверной HttpOnly session cookie в приватных SharedPreferences приложения.
- Загрузка контактов и истории личного чата с сервера.
- Отправка текстовых сообщений через существующий API.
- AI Support через существующий серверный endpoint.
- Профиль и выход из аккаунта.

## Важно

Это начальный нативный клиент. 2FA UI, realtime Socket.IO, входящие звонки/аудио, push-уведомления, вложения, голосовые сообщения, полная синхронизация и release-подпись ещё требуют реализации. Серверная база данных не изменяется. API URL задаётся в `app/build.gradle.kts`.
