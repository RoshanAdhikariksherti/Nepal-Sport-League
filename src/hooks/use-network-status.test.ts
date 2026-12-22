// Light smoke test only. The full hook needs a live React renderer + native
// AppState/expo-network, which the node testEnvironment does not provide
// reliably (jest.setup mocks react-native to a bare Platform stub). Rendering
// here would require react-test-renderer/RTL plumbing that the repo does not
// use for these native-bound hooks, so we assert the module contract instead.
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// eslint-disable-next-line import/first
import { useNetworkStatus } from './use-network-status';

describe('useNetworkStatus', () => {
  it('is exported as a function', () => {
    expect(typeof useNetworkStatus).toBe('function');
  });
});
