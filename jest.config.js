// Component tests (React Native Testing Library). Plain-logic and database tests run on Node's own test runner: see package.json.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/component/**/*.test.tsx'],
  setupFilesAfterEnv: ['<rootDir>/tests/component/setup.tsx'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1', '^lucide-react-native$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js' },
  transformIgnorePatterns: ['node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|nativewind|react-native-css-interop|lucide-react-native))'],
};
