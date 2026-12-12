import { defineConfig } from 'vite';

export default defineConfig({
  // Относительные пути в сборке: корректно работает на GitHub Pages
  // по адресу https://<user>.github.io/<repo>/
  base: './',
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
});
