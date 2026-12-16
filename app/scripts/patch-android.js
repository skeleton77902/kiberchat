// Добавляет в AndroidManifest.xml права, нужные для звонков. Запускается после `npx cap add android`.
const fs = require('fs');
const path = require('path');

const manifestPath = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  console.error('AndroidManifest.xml не найден. Сначала выполни: npx cap add android');
  process.exit(1);
}
let xml = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.RECORD_AUDIO',          // микрофон для звонков
  'android.permission.MODIFY_AUDIO_SETTINGS', // маршрут звука (динамик/наушники)
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.POST_NOTIFICATIONS',    // уведомления (Android 13+), пригодятся для push
  'android.permission.VIBRATE'
];
const lines = permissions
  .filter(p => !xml.includes(`"${p}"`))
  .map(p => `    <uses-permission android:name="${p}" />`);
if (!xml.includes('android.hardware.microphone')) {
  lines.push('    <uses-feature android:name="android.hardware.microphone" android:required="false" />');
}
if (lines.length) {
  xml = xml.replace('</manifest>', lines.join('\n') + '\n</manifest>');
  fs.writeFileSync(manifestPath, xml);
}
console.log('AndroidManifest.xml: права добавлены (' + lines.length + ')');
