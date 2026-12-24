// Lets plain Node run the app's TypeScript modules: maps the "@/" import alias to src/ and finds the .ts file.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const STUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'stubs', 'supabase.mjs');
const ASYNC_STUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'stubs', 'asyncstorage.mjs');
const SECURE_STUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'stubs', 'securestore.mjs');
const STUBBED = new Set(['@/lib/supabase', '@/lib/auth']);
const REALTIME_STUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'stubs', 'realtime.mjs');
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@react-native-async-storage/async-storage') return nextResolve(pathToFileURL(ASYNC_STUB).href, context);
  if (specifier === 'expo-secure-store') return nextResolve(pathToFileURL(SECURE_STUB).href, context);
  if (STUBBED.has(specifier)) return nextResolve(pathToFileURL(STUB).href, context);
  if (specifier === '@/lib/realtime') return nextResolve(pathToFileURL(REALTIME_STUB).href, context);
  if (specifier.startsWith('@/')) {
    const base = path.join(SRC, specifier.slice(2));
    for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (existsSync(candidate)) return nextResolve(pathToFileURL(candidate).href, context);
    }
  }
  return nextResolve(specifier, context);
}
