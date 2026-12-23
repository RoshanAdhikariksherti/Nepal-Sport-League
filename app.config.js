const fs = require('fs');
const path = require('path');
const baseConfig = require('./app.json').expo;

// Real Google Maps Android keys start with "AIza". If the env var is missing
// or still a placeholder, skip the react-native-maps plugin so a fake key is
// never baked into the AndroidManifest (maps degrade gracefully instead).
function isRealGoogleMapsKey(key) {
  return typeof key === 'string' && key.startsWith('AIza') && key.length > 30;
}

module.exports = ({ config }) => {
  const androidMapsApiKey = process.env.GOOGLE_MAPS_API_KEY;
  const iosMapsApiKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const googleServicesPath = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const hasGoogleServices = fs.existsSync(path.resolve(__dirname, googleServicesPath));

  // Build react-native-maps options from REAL keys only (never a placeholder).
  // Android and iOS need SEPARATE keys because a single Google Maps API key can carry
  // only ONE application restriction (Android package+SHA-1 OR iOS bundle id).
  const mapsPluginOptions = {};
  if (isRealGoogleMapsKey(androidMapsApiKey)) mapsPluginOptions.androidGoogleMapsApiKey = androidMapsApiKey;
  if (isRealGoogleMapsKey(iosMapsApiKey)) mapsPluginOptions.iosGoogleMapsApiKey = iosMapsApiKey;
  const hasMapsKeys = Object.keys(mapsPluginOptions).length > 0;

  return {
    ...config,
    ...baseConfig,

    android: {
      ...baseConfig.android,
      ...(hasGoogleServices ? { googleServicesFile: googleServicesPath } : {}),
    },

    plugins: [
      ...(baseConfig.plugins ?? []).map((plugin) =>
        plugin === 'expo-router'
          // Async routes split every screen into its own lazily-fetched JS chunk.
          // On web this makes each navigation show a blank (background-only) screen
          // while the target route's chunk downloads + parses, which reads as the
          // app being slow on every screen switch. Disabling it bundles all routes
          // into the main entry so navigation paints instantly (native already uses
          // eager routes via default:false). Tradeoff: larger initial bundle, faster
          // subsequent navigation — the right call for this app's UX.
          ? ['expo-router', { asyncRoutes: { web: false, default: false } }]
          : plugin,
      ),

      [
        'expo-image-picker',
        {
          microphonePermission: false,
        },
      ],

      ...(hasMapsKeys
        ? [
            [
              'react-native-maps',
              mapsPluginOptions,
            ],
          ]
        : []),
    ],
  };
};
