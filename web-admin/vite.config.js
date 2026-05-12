import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function resolveCloudbaseChunk(id) {
  const match = id.match(/[\\/]node_modules[\\/]@cloudbase[\\/]([^\\/]+)/);
  if (match?.[1]) {
    return `cloudbase-${match[1]}`;
  }
  if (id.includes('cloudbase')) {
    return 'cloudbase-shared';
  }
  return undefined;
}

function resolveVendorChunk(id) {
  if (!id.includes('node_modules')) {
    return undefined;
  }

  if (id.includes('react-router-dom')) {
    return 'router-vendor';
  }

  if (id.includes('lucide-react')) {
    return 'icon-vendor';
  }

  const cloudbaseChunk = resolveCloudbaseChunk(id);
  if (cloudbaseChunk) {
    return cloudbaseChunk;
  }

  if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
    return 'react-vendor';
  }

  return 'shared-vendor';
}

export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          return resolveVendorChunk(id);
        },
      },
    },
  },
});
