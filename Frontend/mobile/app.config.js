const { withAndroidManifest } = require('expo/config-plugins');

/**
 * `EXPO_PUBLIC_TEST_BUILD=1` makes a separate "Vitta - Finance Test" app for trying on a phone before a server is
 * hosted: it asks for the server address, and may use plain http on Android because an API on a computer on the
 * same Wi-Fi has no certificate. Every other build is app.json, unchanged.
 */
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_TEST_BUILD !== '1') return config;
  const test = {
    ...config,
    name: `${config.name} Test`,
    scheme: `${config.scheme}-test`,
    android: { ...config.android, package: `${config.android.package}.test` },
    ios: { ...config.ios, bundleIdentifier: `${config.ios.bundleIdentifier}.test` },
  };
  return withAndroidManifest(test, (mod) => {
    mod.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });
};
