/* eslint-env jest */
const mockStores = new Map();

jest.mock('react-native-mmkv', () => ({
  createMMKV: () => ({
    getString: (key) => mockStores.get(key),
    set: (key, value) => mockStores.set(key, value),
    remove: (key) => mockStores.delete(key),
  }),
}));

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

// The Keychain, in memory (react-native-keychain has no native module under Jest).
jest.mock('react-native-keychain', () => {
  const store = new Map();
  return {
    ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AfterFirstUnlockThisDeviceOnly' },
    setGenericPassword: async (username, password, opts) => {
      store.set(opts?.service ?? 'default', { username, password });
      return true;
    },
    getGenericPassword: async (opts) => store.get(opts?.service ?? 'default') ?? false,
    resetGenericPassword: async (opts) => store.delete(opts?.service ?? 'default'),
  };
});

// Cashfree checkout has no native module under Jest: a stand-in (test-support/cashfree.ts); tests drive `doWebPayment`.
// VideoSDK needs its native RTC module: tests use the controllable stand-in in test-support/videosdk.tsx.
jest.mock('@videosdk.live/react-native-sdk', () => require('./test-support/videosdk').module);
// Firebase isn't configured in tests: push is off (src/notifications/push.ts is a no-op without an app).
jest.mock('@react-native-firebase/app', () => ({ getApps: () => [] }));
jest.mock('@react-native-firebase/messaging', () => ({}));
jest.mock('react-native-cashfree-pg-sdk', () => require('./test-support/cashfree'));
// NetInfo's own Jest stand-in: online, and listeners never fire unless a test calls them.
jest.mock('@react-native-community/geolocation', () => ({
  getCurrentPosition: jest.fn((ok) => ok({ coords: { latitude: 17.4326, longitude: 78.4071 } })),
  requestAuthorization: jest.fn(),
}));
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
// react-native-loader-kit: __mocks__/react-native-loader-kit.js draws a plain View.

// Demo by default; with PATIENT_LIVE_URL the app's live layer talks to that backend (contract tests).
jest.mock('./src/services/config', () => {
  const live = Boolean(process.env.PATIENT_LIVE_URL);
  return {
    API_CONFIG: { useMock: !live, baseUrl: process.env.PATIENT_LIVE_URL ?? 'https://api.kdcplus.com/api/v1', timeoutMs: 20000 },
    LIVE: live,
  };
});
