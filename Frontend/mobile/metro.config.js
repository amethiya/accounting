const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const repo = path.resolve(__dirname, '../..');
const config = getDefaultConfig(__dirname);

// What the app reads outside its own folder: the packages shared with the server, and the store their own dependencies
// are linked from. Nothing comes from the website: the two are separate apps.
config.watchFolders = [path.join(repo, 'packages'), path.join(repo, 'node_modules/.pnpm')];

// The repo writes TypeScript imports as `./file.js`. Metro looks for a real .js file, so try the
// TypeScript source first for relative imports.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (/^\.{1,2}\/.*\.js$/.test(moduleName) && !context.originModulePath.includes('node_modules')) {
    try {
      return context.resolveRequest(context, moduleName.slice(0, -3), platform);
    } catch {
      // Not a TypeScript source: fall through to the name as written.
    }
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
