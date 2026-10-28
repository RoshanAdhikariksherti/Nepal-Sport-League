
const baseConfig = require('./app.json').expo;

// Real Google Maps Android keys start with "AIza". If the env var is missing
// or still a placeholder, skip the react-native-maps plugin so a fake key is
// never baked into the AndroidManifest (maps degrade gracefully instead).
function isRealGoogleMapsKey(key) {
  return typeof key === 'string' && key.startsWith('AIza') && key.length > 30;
}

module.exports = ({ config }) => {
  const mapsApiKey = process.env.GOOGLE_MAPS_API_KEY;

  return {
    ...config,
    ...baseConfig,

    plugins: [
      ...(baseConfig.plugins ?? []).map((plugin) =>
        plugin === 'expo-router'
          ? ['expo-router', { asyncRoutes: { web: true, default: false } }]
          : plugin,
      ),

      [
        'expo-image-picker',
        {
          microphonePermission: false,
        },
      ],

      ...(isRealGoogleMapsKey(mapsApiKey)
        ? [
            [
              'react-native-maps',
              {
                androidGoogleMapsApiKey: mapsApiKey,
              },
            ],
          ]
        : []),
    ],
  };
};
