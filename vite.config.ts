import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // GitHub Pages needs its project prefix; Capacitor loads bundled assets locally.
  base: mode === 'android' ? './' : '/SILENT-CORE-/',
}));
