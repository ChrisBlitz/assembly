import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Pick a photo from the library and shrink it. Returns a local file URI, or null if cancelled. */
export async function pickImage(aspect: [number, number], width: number): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.9 });
  if (res.canceled) return null;
  const out = await manipulateAsync(res.assets[0].uri, [{ resize: { width } }], { compress: 0.8, format: SaveFormat.JPEG });
  return out.uri;
}

/** Upload a project cover to the public bucket (folder = your user id) and return its URL. */
export async function uploadCover(localUri: string): Promise<string> {
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error('You are signed out.');
  const bytes = await (await fetch(localUri)).arrayBuffer();
  const path = `${uid}/${Date.now()}.jpg`;
  const up = await supabase.storage.from('project-covers').upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) throw toError(up.error);
  return supabase.storage.from('project-covers').getPublicUrl(path).data.publicUrl;
}
