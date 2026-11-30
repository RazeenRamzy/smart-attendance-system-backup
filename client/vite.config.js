import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // so phones on the campus Wi-Fi can open it
    port: 5173,
    proxy: { '/api': 'http://localhost:5000' },
  },
});
