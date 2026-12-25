import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { resolveClientBuildProfile } from './src/utils/clientBuildProfile.ts';

export default defineConfig(({ mode }) => {
  const rootDir = import.meta.dirname;
  const profile = resolveClientBuildProfile(mode, process.env.VITE_BASE_PATH);
  return {
    base: profile.base,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, profile.outDir);
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    worker: {
      format: 'es',
    },
    build: {
      outDir: profile.outDir,
      rolldownOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react')) return 'vendor-react';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('src/data/reviewGamesConfig')) return 'wordloom-lexicon';
            if (id.includes('src/utils/reviewGamesController')) return 'wordloom-games';
            return undefined;
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
