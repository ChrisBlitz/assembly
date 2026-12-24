import { pageZoom } from '@/lib/pageZoom';
import { Bookmark, ChevronLeft, Ellipsis } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectCover, ProjectIntro } from '@/components/detail/ProjectHeader';
import { currentExpand, finishExpand, setExpandReduced, subscribeExpand, whenProjectPageReady, type ExpandRequest } from '@/lib/cardExpand';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';

// Quick off the tap, long soft settle — a UIKit spring with no overshoot.
const OPEN = Easing.bezier(0.3, 0.75, 0.1, 1);
const GROW_MS = 360;
const SHRINK_MS = 340;
const LIFT_MS = 140;
const HAIRLINE = StyleSheet.hairlineWidth * 2;

/** Inert copies of the page's top buttons, so the preview looks exactly like the page it becomes. */
function PreviewControls() {
  const circle = 'h-10 w-10 items-center justify-center rounded-full border border-line';
  return (
    <>
      <View className={`${circle} bg-surface`}><ChevronLeft size={22} color={colors.ink} /></View>
      <View className="flex-row gap-2.5">
        <View className={`${circle} bg-bg/70`}><Bookmark size={20} color={colors.mute} /></View>
        <View className={`${circle} bg-surface`}><Ellipsis size={20} color={colors.ink} /></View>
      </View>
    </>
  );
}

/**
 * The card growing into the project page (and back). It carries a preview of the page's top —
 * cover, name, tags, description — drawn by the same components the page uses, so the content is
 * there from the first frame, and it is only lifted off once the real page has laid out beneath it.
 * Mounted once above the navigator and never touchable. Sequence: src/lib/cardExpand.ts.
 */
export function CardExpandOverlay() {
  const { width: winW, height: winH } = useWindowDimensions();
  const W = winW / pageZoom(), H = winH / pageZoom(); // sizes as laid out once the browser's page zoom is applied
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [req, setReq] = useState<ExpandRequest | null>(currentExpand());
  const project = useStore((s) => (req ? s.projects.find((p) => p.id === req.projectId) : undefined));
  const p = useSharedValue(0); // 0 = the card's rect, 1 = full screen
  const shown = useSharedValue(0);
  const rect = useSharedValue({ x: 0, y: 0, width: 0, height: 0, radius: 16 });

  useEffect(() => { setExpandReduced(reduced); }, [reduced]);
  useEffect(() => subscribeExpand(setReq), []);

  useEffect(() => {
    if (!req) return;
    rect.value = { ...req.rect, radius: req.radius };
    const timers: ReturnType<typeof setTimeout>[] = [];
    let cancelled = false;
    const later = (ms: number, fn: () => void) => timers.push(setTimeout(() => { if (!cancelled) fn(); }, ms));
    if (req.mode === 'open') {
      p.value = 0;
      shown.value = 1;
      p.value = withTiming(1, { duration: GROW_MS, easing: OPEN });
      // Push the page as the card lands; lift the preview off once the page has drawn (two frames after layout).
      later(GROW_MS - 40, () => {
        req.done();
        let lifted = false;
        const lift = () => { if (lifted || cancelled) return; lifted = true; later(40, () => { shown.value = withTiming(0, { duration: LIFT_MS }); later(LIFT_MS + 20, finishExpand); }); };
        whenProjectPageReady(req.projectId, lift);
        later(1200, lift); // never hold the screen if the page doesn't report in
      });
    } else {
      // Cover the page with its own top, pop it, then shrink back into the card.
      p.value = 1;
      shown.value = withTiming(1, { duration: 110 });
      later(120, req.done);
      later(160, () => { p.value = withTiming(0, { duration: SHRINK_MS, easing: OPEN }); });
      later(160 + SHRINK_MS - 40, () => { shown.value = withTiming(0, { duration: 120 }); });
      later(160 + SHRINK_MS + 100, finishExpand);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [req, p, shown, rect]);

  const frame = useAnimatedStyle(() => {
    const r = rect.value;
    return {
      opacity: shown.value,
      left: interpolate(p.value, [0, 1], [r.x, 0]),
      top: interpolate(p.value, [0, 1], [r.y, 0]),
      width: interpolate(p.value, [0, 1], [r.width, W]),
      height: interpolate(p.value, [0, 1], [r.height, H]),
      borderRadius: interpolate(p.value, [0, 1], [r.radius, 0]),
      // The card's white settles into the page's paper ground as it opens
      backgroundColor: interpolateColor(p.value, [0, 0.6], [colors.surface, colors.bg]),
      borderColor: colors.line,
      // The card's hairline goes as it opens, so the preview lines up with the page to the pixel
      borderWidth: interpolate(p.value, [0, 0.5], [HAIRLINE, 0], 'clamp'),
    };
  });
  // The page rides with the card, top-aligned (as iOS opens an App Store card), and fades in over
  // the first third so the card never shows a slice of the page at its own size.
  const page = useAnimatedStyle(() => ({
    left: -interpolate(p.value, [0, 1], [rect.value.x, 0]),
    opacity: interpolate(p.value, [0, 0.35], [0, 1], 'clamp'),
  }));

  if (!req) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.frame, frame]}>
      {project ? (
        <Animated.View style={[{ position: 'absolute', top: 0, width: W, height: H }, page]} className="bg-bg">
          <ProjectCover project={project} top={insets.top} controls={<PreviewControls />} />
          <View className="px-5 pt-4"><ProjectIntro project={project} /></View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', overflow: 'hidden', zIndex: 1000, elevation: 1000 },
});
