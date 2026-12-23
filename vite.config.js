import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' (relatif) dipakai supaya build ini tetap jalan baik di-deploy
// sebagai repo utama (username.github.io) maupun sebagai project repo
// (username.github.io/nama-repo) tanpa perlu diubah manual.
export default defineConfig({
  plugins: [react()],
  base: './',
});
