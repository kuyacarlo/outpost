import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import { defineConfig } from 'astro/config';

// Static site. React renders shared @outpost/ui components to HTML; islands opt in with client:*.
export default defineConfig({
  output: 'static',
  integrations: [mdx(), react()],
  server: { port: 4321 },
  devToolbar: { enabled: false },
  telemetry: false,
});
