import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const key = process.env.DEV_TLS_KEY;
const cert = process.env.DEV_TLS_CERT;
if (Boolean(key) !== Boolean(cert)) throw new Error('Set both DEV_TLS_KEY and DEV_TLS_CERT.');

const options = {
  port: 5173,
  strictPort: true,
  https: key ? { key: readFileSync(key), cert: readFileSync(cert) } : undefined,
  proxy: { '/api': { target: process.env.DEV_API_TARGET || 'http://127.0.0.1:8080', xfwd: true } },
};

const frontend = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  server: { ...options, fs: { strict: true, allow: [frontend] } },
  preview: { ...options, port: 4173 },
});
