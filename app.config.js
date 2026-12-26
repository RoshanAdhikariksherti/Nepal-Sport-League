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

    extra: {
      ...(baseConfig.extra ?? {}),
      hasAndroidMapsKey: isRealGoogleMapsKey(androidMapsApiKey),
      hasIosMapsKey: isRealGoogleMapsKey(iosMapsApiKey),
    },

    plugins: [
      ...(baseConfig.plugins ?? []).map((plugin) =>
        plugin === 'expo-router'
          // Enable route-level code-splitting on web so the initial JS bundle stays
          // small on target 2G/3G networks (native keeps eager routes via default:false).
          ? ['expo-router', { asyncRoutes: { web: true, default: false } }]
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
