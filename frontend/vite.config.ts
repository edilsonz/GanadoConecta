import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import {
  CONFIGURACION_PRECACHE,
  MANIFEST_PWA,
} from './src/pwa/pwaContrato.ts'

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '')
  const certificado = environment.DEV_HTTPS_CERT_PATH
  const clave = environment.DEV_HTTPS_KEY_PATH
  if (Boolean(certificado) !== Boolean(clave)) {
    throw new Error('DEV_HTTPS_CERT_PATH y DEV_HTTPS_KEY_PATH deben configurarse juntos')
  }
  const https = certificado && clave
    ? { cert: readFileSync(certificado), key: readFileSync(clave) }
    : undefined
  const proxy = {
    '/api': {
      target: environment.API_PROXY_TARGET || 'http://127.0.0.1:8080',
      changeOrigin: false,
    },
  }
  const headers = environment.ETAPA2_GOOGLE_PREVIEW === 'true' && https ? {
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' https://accounts.google.com/gsi/client",
      "style-src 'self' https://accounts.google.com/gsi/style",
      // GIS inyecta un elemento de estilo para el contenedor del botón.
      "style-src-elem 'self' https://accounts.google.com/gsi/style 'unsafe-inline'",
      "style-src-attr 'unsafe-inline'",
      "frame-src https://accounts.google.com/gsi/",
      "connect-src 'self' https://accounts.google.com/gsi/",
      "img-src 'self' data: blob:",
      "worker-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  } : undefined
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        manifest: MANIFEST_PWA,
        workbox: CONFIGURACION_PRECACHE,
        devOptions: { enabled: false },
      }),
    ],
    server: {
      https,
      proxy,
    },
    preview: {
      https,
      proxy,
      headers,
    },
    test: {
      environment: 'happy-dom',
      setupFiles: ['./src/test/setup.ts'],
      clearMocks: true,
      coverage: {
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts', 'src/test/**'],
      },
    },
  }
})
