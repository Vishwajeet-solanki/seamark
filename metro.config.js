// Learn more: https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Metro's cache is keyed by file contents, not by where the project is, yet some cached
// transforms ('use dom' components) hold absolute paths. After the project folder moves,
// those still point at the old folder and the reader page fails to bundle ("Unable to
// resolve module …/src/dom/markdown-view.tsx"). Keying the cache by the project's location
// gives a moved project a fresh cache.
config.cacheVersion = `${config.cacheVersion ?? '1.0'}:${__dirname}`;

module.exports = config;
