import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { PRODUCT_NAME } from '../../packages/ui/src/brand.ts';

// The working product name lives in one constant; inject it into index.html.
const productName = (): Plugin => ({
  name: 'outpost-product-name',
  transformIndexHtml: (html) => html.replaceAll('%PRODUCT_NAME%', PRODUCT_NAME),
});

export default defineConfig({
  plugins: [react(), productName()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { sourcemap: false },
});
