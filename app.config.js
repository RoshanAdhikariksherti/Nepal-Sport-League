
const baseConfig = require('./app.json').expo;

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

      ...(mapsApiKey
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
