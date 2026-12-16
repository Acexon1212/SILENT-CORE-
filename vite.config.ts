import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Native Capacitor builds load from the WebView root. GitHub Pages
  // supplies its repository subpath explicitly in the Pages workflow.
  base: '/',
});
