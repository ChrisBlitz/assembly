// A tiny stand-in for react-native-reanimated: same API surface the app uses, no native worklets. Animations simply don't run.
const React = require('react');
const { View, Text, ScrollView, Image } = require('react-native');
const builder = () => { const b = new Proxy({}, { get: (_t, k) => (k === 'build' ? () => ({}) : () => b) }); return b; }; // FadeIn.delay(1).duration(2) … chains
const Animated = { View, Text, ScrollView, Image, createAnimatedComponent: (c) => c };
module.exports = {
  __esModule: true, default: Animated, ...Animated,
  FadeIn: builder(), FadeInDown: builder(), FadeInUp: builder(), FadeInRight: builder(), FadeOutUp: builder(), ZoomIn: builder(), SlideInDown: builder(),
  Easing: new Proxy({}, { get: () => () => () => 0 }),
  useSharedValue: (v) => React.useRef({ value: v }).current,
  useAnimatedStyle: (fn) => { try { return fn(); } catch { return {}; } },
  withSpring: (v) => v, withTiming: (v) => v, withRepeat: (v) => v, withSequence: (...v) => v[v.length - 1], runOnJS: (f) => f,
};
