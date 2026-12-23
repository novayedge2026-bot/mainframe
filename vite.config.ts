import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base` lets the same build serve from a subpath (GitHub Pages project site,
// e.g. /mainframe/) or from the domain root. Default is the root.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
});
