/**
 * Android app shortcuts: long-press Seamark's icon for "Continue reading",
 * "Search" and "Add files". Each is a seamark:// link the app's router
 * handles (src/app/continue.tsx, the Search tab, src/app/add.tsx).
 *
 * Static shortcuts need a res/xml/shortcuts.xml, string resources for their
 * labels, icons, and a pointer from the launcher activity — written here at
 * prebuild time.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require('expo/config-plugins');

const BRAND = '#0B5F78';

// Material Symbols (Apache 2.0) glyphs, 960×960 viewport.
const GLYPHS = {
  book: 'M560,396L560,328Q593,314 627.5,307Q662,300 700,300Q726,300 751,304Q776,308 800,314L800,378Q776,369 751.5,364.5Q727,360 700,360Q662,360 627,369.5Q592,379 560,396ZM560,616L560,548Q593,534 627.5,527Q662,520 700,520Q726,520 751,524Q776,528 800,534L800,598Q776,589 751.5,584.5Q727,580 700,580Q662,580 627,589Q592,598 560,616ZM560,506L560,438Q593,424 627.5,417Q662,410 700,410Q726,410 751,414Q776,418 800,424L800,488Q776,479 751.5,474.5Q727,470 700,470Q662,470 627,479.5Q592,489 560,506ZM260,640Q307,640 351.5,650.5Q396,661 440,682L440,288Q399,264 353,252Q307,240 260,240Q224,240 188.5,247Q153,254 120,268L120,664Q155,652 189.5,646Q224,640 260,640ZM520,682Q564,661 608.5,650.5Q653,640 700,640Q736,640 770.5,646Q805,652 840,664L840,268Q807,254 771.5,247Q736,240 700,240Q653,240 607,252Q561,264 520,288L520,682ZM480,800Q432,762 376,741Q320,720 260,720Q218,720 177.5,731Q137,742 100,762Q79,773 59.5,761Q40,749 40,726L40,244Q40,233 45.5,223Q51,213 62,208Q108,184 158,172Q208,160 260,160Q318,160 373.5,175Q429,190 480,220Q531,190 586.5,175Q642,160 700,160Q752,160 802,172Q852,184 898,208Q909,213 914.5,223Q920,233 920,244L920,726Q920,749 900.5,761Q881,773 860,762Q823,742 782.5,731Q742,720 700,720Q640,720 584,741Q528,762 480,800Z',
  search:
    'M784,840L532,588Q502,612 463,626Q424,640 380,640Q271,640 195.5,564.5Q120,489 120,380Q120,271 195.5,195.5Q271,120 380,120Q489,120 564.5,195.5Q640,271 640,380Q640,424 626,463Q612,502 588,532L840,784L784,840ZM380,560Q455,560 507.5,507.5Q560,455 560,380Q560,305 507.5,252.5Q455,200 380,200Q305,200 252.5,252.5Q200,305 200,380Q200,455 252.5,507.5Q305,560 380,560Z',
  add: 'M440,720L520,720L520,600L640,600L640,520L520,520L520,400L440,400L440,520L320,520L320,600L440,600L440,720ZM240,880Q207,880 183.5,856.5Q160,833 160,800L160,160Q160,127 183.5,103.5Q207,80 240,80L560,80L800,320L800,800Q800,833 776.5,856.5Q753,880 720,880L240,880ZM520,360L520,160L240,160L240,800L720,800L720,360L520,360Z',
};

const SHORTCUTS = [
  { id: 'continue', short: 'Continue', long: 'Continue reading', link: 'seamark://continue', glyph: 'book' },
  { id: 'search', short: 'Search', long: 'Search your library', link: 'seamark://search', glyph: 'search' },
  { id: 'add', short: 'Add files', long: 'Add Markdown files', link: 'seamark://add', glyph: 'add' },
];

function iconXml(glyph) {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp"
    android:height="48dp"
    android:viewportWidth="960"
    android:viewportHeight="960">
  <path android:fillColor="${BRAND}" android:pathData="M480,0A480,480 0,1 1,480,960A480,480 0,1 1,480,0Z"/>
  <group android:scaleX="0.56" android:scaleY="0.56" android:pivotX="480" android:pivotY="480">
    <path android:fillColor="#FFFFFF" android:pathData="${GLYPHS[glyph]}"/>
  </group>
</vector>
`;
}

function shortcutsXml(pkg) {
  const items = SHORTCUTS.map(
    (s) => `  <shortcut
      android:shortcutId="${s.id}"
      android:enabled="true"
      android:icon="@drawable/shortcut_${s.id}"
      android:shortcutShortLabel="@string/shortcut_${s.id}_short"
      android:shortcutLongLabel="@string/shortcut_${s.id}_long">
    <intent
        android:action="android.intent.action.VIEW"
        android:targetPackage="${pkg}"
        android:targetClass="${pkg}.MainActivity"
        android:data="${s.link}" />
  </shortcut>`,
  ).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${items}
</shortcuts>
`;
}

function withShortcutFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const pkg = cfg.android?.package;
      if (!pkg) throw new Error('with-android-shortcuts: android.package is not set');
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
      fs.mkdirSync(path.join(res, 'drawable'), { recursive: true });
      fs.writeFileSync(path.join(res, 'xml', 'shortcuts.xml'), shortcutsXml(pkg));
      for (const s of SHORTCUTS) fs.writeFileSync(path.join(res, 'drawable', `shortcut_${s.id}.xml`), iconXml(s.glyph));
      return cfg;
    },
  ]);
}

function withShortcutStrings(config) {
  return withStringsXml(config, (cfg) => {
    const items = SHORTCUTS.flatMap((s) => [
      AndroidConfig.Resources.buildResourceItem({ name: `shortcut_${s.id}_short`, value: s.short }),
      AndroidConfig.Resources.buildResourceItem({ name: `shortcut_${s.id}_long`, value: s.long }),
    ]);
    cfg.modResults = AndroidConfig.Strings.setStringItem(items, cfg.modResults);
    return cfg;
  });
}

function withShortcutMetaData(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const meta = (activity['meta-data'] ??= []);
    if (!meta.some((m) => m.$['android:name'] === 'android.app.shortcuts')) {
      meta.push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } });
    }
    return cfg;
  });
}

module.exports = function withAndroidShortcuts(config) {
  return withShortcutMetaData(withShortcutStrings(withShortcutFiles(config)));
};
