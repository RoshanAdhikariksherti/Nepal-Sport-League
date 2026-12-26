// Plain JavaScript with the global `jest`/`beforeAll`/`afterAll` globals:
//Keeping this file TypeScript-free keeps test-suite startup simple and robust.
/* global jest, beforeAll, afterAll */

global.__DEV__ = true;

// The unit tests only cover pure logic modules; native modules are mocked so
// the tests can run in plain Node without an Expo runtime.
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: null,
  EncodingType: { UTF8: 'utf8' },
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  readAsStringAsync: jest.fn(async () => ''),
  writeAsStringAsync: jest.fn(async () => undefined),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (n) => new Uint8Array(n)),
  digestStringAsync: jest.fn(async () => 'digest'),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }) => children ?? null,
}));

jest.mock('react-native-url-polyfill/auto', () => ({}));

// `@/lib/auth-session` pulls in push notifications, which reads the Expo runtime
// through these ESM packages. They are untransformed by Jest and irrelevant to
// the pure logic under test.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: null, appOwnership: null },
}));

jest.mock('expo', () => ({
  isRunningInExpoGo: jest.fn(() => false),
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  registerForPushNotificationsAsync: jest.fn(async () => null),
}));

jest.mock('expo-linking', () => ({
  createURL: jest.fn((path, options) => {
    const qs = options?.queryParams ? '?' + new URLSearchParams(options.queryParams).toString() : '';
    return `myapp://${path}${qs}`;
  }),
}));

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afterFirstUnlockThisDeviceOnly',
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    dismissAll: jest.fn(),
  })),
  useLocalSearchParams: jest.fn(() => ({})),
  useGlobalSearchParams: jest.fn(() => ({})),
  useSegments: jest.fn(() => []),
  usePathname: jest.fn(() => '/'),
  useFocusEffect: jest.fn((cb) => cb()),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

// Mock console.error to avoid noise in tests
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (args[0]?.includes?.('act(...)')) return;
    originalError.call(console, ...args);
  };
});
afterAll(() => {
  console.error = originalError;
});
