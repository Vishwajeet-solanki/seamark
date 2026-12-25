/**
 * Android's own backup (Google account, phone-to-phone transfer): everything
 * Seamark keeps, except the GitHub token.
 *
 * expo-secure-store can write backup rules itself, but its rules include
 * shared preferences only: the library, highlights and notes would silently
 * drop out of people's phone backups. So that is turned off in app.json
 * (configureAndroidBackup: false) and these rules leave out just its file.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const EXCLUDE = '<exclude domain="sharedpref" path="SecureStore"/>';
const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n';

const FILES = {
  // Android 11 and lower
  'seamark_backup_rules.xml': `${HEAD}<full-backup-content>
  ${EXCLUDE}
</full-backup-content>
`,
  // Android 12 and higher
  'seamark_data_extraction_rules.xml': `${HEAD}<data-extraction-rules>
  <cloud-backup>
    ${EXCLUDE}
  </cloud-backup>
  <device-transfer>
    ${EXCLUDE}
  </device-transfer>
</data-extraction-rules>
`,
};

module.exports = function withBackupRules(config) {
  const withFiles = withDangerousMod(config, [
    'android',
    (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      for (const [name, xml] of Object.entries(FILES)) fs.writeFileSync(path.join(dir, name), xml);
      return cfg;
    },
  ]);
  return withAndroidManifest(withFiles, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:fullBackupContent'] = '@xml/seamark_backup_rules';
    app.$['android:dataExtractionRules'] = '@xml/seamark_data_extraction_rules';
    return cfg;
  });
};
