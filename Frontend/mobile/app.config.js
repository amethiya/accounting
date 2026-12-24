const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Messages on the phone need an Expo project id and, on Android, the `google-services.json` file of a Firebase project.
 * Both belong to the company's own accounts, so they come from the environment. Without them the app works as before and
 * keeps its alerts inside the app.
 */
function withPush(config) {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const googleServicesFile = process.env.GOOGLE_SERVICES_FILE;
  return {
    ...config,
    ...(projectId ? { extra: { ...config.extra, eas: { projectId } } } : {}),
    ...(googleServicesFile ? { android: { ...config.android, googleServicesFile } } : {}),
  };
}

/**
 * `EXPO_PUBLIC_TEST_BUILD=1` makes a separate "Vitta - Finance Test" app for trying on a phone before a server is
 * hosted: it asks for the server address, and may use plain http on Android because an API on a computer on the
 * same Wi-Fi has no certificate. Every other build is app.json, unchanged.
 */
module.exports = ({ config: base }) => {
  const config = withPush(base);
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
