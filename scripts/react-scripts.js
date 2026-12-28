#!/usr/bin/env node

// Webpack 3 (used by react-scripts 1.x) relies on MD4 hashing, which OpenSSL 3
// disables by default. Enable the legacy provider only on Node versions that
// require it so older Node releases keep working unchanged.

const { spawnSync } = require('child_process');
const env = Object.assign({}, process.env);
const nodeMajor = parseInt(process.versions.node.split('.')[0], 10);

if (nodeMajor >= 17) {
  env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --openssl-legacy-provider`.trim();
}

const reactScripts = require.resolve('react-scripts/bin/react-scripts');
const result = spawnSync(
  process.execPath,
  [reactScripts].concat(process.argv.slice(2)),
  { stdio: 'inherit', env }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status === null ? 1 : result.status);
