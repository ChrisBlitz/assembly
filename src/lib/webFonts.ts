import { Geist_400Regular_Italic, Geist_500Medium_Italic, Geist_600SemiBold_Italic, Geist_700Bold_Italic } from '@expo-google-fonts/geist';

// Fonts only the browser loads are in webFonts.web.ts. Phones load the Geist italics the Text component uses.
export const extraFonts = { Geist_400Regular_Italic, Geist_500Medium_Italic, Geist_600SemiBold_Italic, Geist_700Bold_Italic } as unknown as Record<string, number>;
