module.exports = function (api) {
  // Metro tells Babel which platform it's building for; the config (and Babel's cache) differs per platform.
  const platform = api.caller((caller) => caller && caller.platform);
  api.cache.using(() => `${process.env.NODE_ENV}:${platform}`);
  return {
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    // Browser bundles only: one import per Lucide icon instead of the whole library (see the plugin for why).
    // iOS/Android bundles and Jest are unchanged.
    plugins: platform === 'web' ? [require('./scripts/babel-lucide-per-icon')] : [],
  };
};
