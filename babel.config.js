module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo is required for React Native & Expo Router builds:
    // it configures JSX, runtime features, and inlines the Expo Router app
    // root (EXPO_ROUTER_APP_ROOT) so `require.context` calls are valid when
    // Metro bundles the app for native and web.
    presets: ['babel-preset-expo'],
  };
};
