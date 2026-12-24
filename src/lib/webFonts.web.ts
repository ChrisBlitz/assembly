import { Geist_400Regular_Italic, Geist_500Medium_Italic, Geist_600SemiBold_Italic, Geist_700Bold_Italic } from '@expo-google-fonts/geist';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader';

/** Newsreader: project names, page titles and pitches only (the web design's one serif). */
/** Geist italics: the web design sets its sans text in italic (real italic faces, not browser-slanted ones). */
export const extraFonts = { Newsreader_500Medium, Geist_400Regular_Italic, Geist_500Medium_Italic, Geist_600SemiBold_Italic, Geist_700Bold_Italic } as unknown as Record<string, number>;
