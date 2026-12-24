const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Screenshot gallery only (GALLERY=1): swap the Supabase client for in-memory demo data. Inert for normal builds.
if (process.env.GALLERY === '1') {
  const original = config.resolver.resolveRequest;
  config.watchFolders = [...(config.watchFolders ?? []), path.join(__dirname, 'gallery')];
  config.resolver.resolveRequest = (ctx, name, platform) => {
    if (name === '@/lib/supabase') return { type: 'sourceFile', filePath: path.join(__dirname, 'gallery', 'mockSupabase.ts') };
    return (original ?? ctx.resolveRequest)(ctx, name, platform);
  };
}

module.exports = withNativeWind(config, { input: './src/global.css' });
