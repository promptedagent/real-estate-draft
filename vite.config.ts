import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', license: { fileName: 'licenses.md' } },
  // Not the usual 5173 and 4173, so that this site never answers in place of another project.
  server: { host: '127.0.0.1', port: 5210 },
  preview: { host: '127.0.0.1', port: 4210 },
});
