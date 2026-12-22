const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The @shared alias in tsconfig points outside this app's project root.
config.watchFolders = [...config.watchFolders, path.resolve(__dirname, "../shared")];

// Because ../shared is outside the app root, Metro otherwise looks for its
// imports only in ../shared/node_modules and ../node_modules. Babel injects
// @babel/runtime helpers into those files, so point resolution at this app's
// node_modules and map @babel/runtime explicitly.
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, "node_modules"),
  ...(config.resolver.nodeModulesPaths ?? []),
];
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  "@babel/runtime": path.resolve(__dirname, "node_modules/@babel/runtime"),
};

module.exports = config;
