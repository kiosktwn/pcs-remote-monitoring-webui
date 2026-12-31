// Copyright (c) Microsoft. All rights reserved.

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(rootDir, 'src');
const localApiOrigin = process.env.VITE_API_ORIGIN || '';

const absoluteAliases = ['app.config', 'i18n', 'polyfills'];
const directoryAliases = ['assets', 'components', 'services', 'store', 'styles', 'utilities'];

const aliasEntries = [
  ...directoryAliases.map(name => ({
    find: new RegExp(`^${name}(?=/|$)`),
    replacement: path.resolve(srcDir, name)
  })),
  ...absoluteAliases.map(name => ({
    find: new RegExp(`^${name}$`),
    replacement: path.resolve(srcDir, name)
  }))
];

// The legacy sources import Sass partials through `.css` relative paths.
// Resolve those requests to the matching `.scss` source instead.
const scssForCssPlugin = () => ({
  name: 'route-b-scss-for-css',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!source.endsWith('.css') || !importer) {
      return null;
    }
    if (source.includes('node_modules')) {
      return null;
    }
    const scssSource = source.replace(/\.css$/, '.scss');
    const resolved = await this.resolve(scssSource, importer, { ...options, skipSelf: true });
    return resolved || null;
  }
});

export default defineConfig({
  base: '/',
  plugins: [scssForCssPlugin(), react({ jsxRuntime: 'classic' })],
  // React 16.0 predates the automatic JSX runtime; transform JSX to
  // React.createElement calls in both development and production builds.
  esbuild: {
    jsx: 'transform',
    loader: 'jsx',
    include: /\.[jt]sx?$/,
    exclude: /node_modules/
  },
  resolve: {
    alias: aliasEntries
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
    'process.env.PUBLIC_URL': JSON.stringify('/'),
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  css: {
    preprocessorOptions: {
      scss: {
        loadPaths: [rootDir, srcDir],
        silenceDeprecations: [
          'import',
          'global-builtin',
          'legacy-js-api',
          'color-functions',
          'slash-div'
        ]
      }
    }
  },
  build: {
    outDir: 'build',
    emptyOutDir: true
  },
  server: {
    // The portal Cognito app client allows http://localhost:3000/callback.
    port: 3000,
    strictPort: true,
    // Forward same-origin API paths used by the deployed CloudFront portal.
    // Set VITE_API_ORIGIN (for example
    // https://u1vk522eed.execute-api.ap-southeast-1.amazonaws.com) to run
    // locally against the deployed portal API.
    proxy: localApiOrigin
      ? {
          '/auth': { target: localApiOrigin, changeOrigin: true },
          '/iothubmanager': { target: localApiOrigin, changeOrigin: true },
          '/telemetry': { target: localApiOrigin, changeOrigin: true },
          '/power': { target: localApiOrigin, changeOrigin: true },
          '/config': {
            target: localApiOrigin,
            changeOrigin: true,
            rewrite: requestPath => requestPath.replace(/^\/config(?=\/|$)/, '') || '/'
          }
        }
      : undefined
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.js'],
    css: false
  }
});
