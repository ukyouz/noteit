import { createHash } from 'node:crypto'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Content-Security-Policy for the built app: only our own scripts and the
// Google and Dropbox services the app talks to may run or be reached, so a
// crafted note cannot run script or send a token elsewhere. Build only: the
// dev server needs inline scripts and a websocket. Inline scripts in
// index.html are allowed by their hash, worked out here on each build.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'noteit-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
          .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`)
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')} https://accounts.google.com https://apis.google.com`,
          // Google sign-in and the Drive Picker add their own styles.
          "style-src 'self' 'unsafe-inline' https://accounts.google.com",
          // Notes may show images from the web; attachments are blob: URLs.
          "img-src 'self' data: blob: https:",
          "media-src 'self' blob:",
          "font-src 'self' data:",
          'connect-src \'self\' https://www.googleapis.com https://accounts.google.com https://api.dropboxapi.com https://content.dropboxapi.com',
          'frame-src https://accounts.google.com https://docs.google.com https://drive.google.com',
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
      },
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    contentSecurityPolicy(),
    // Installable app: a manifest, and a service worker that keeps the app
    // itself so it opens offline (notes are kept by src/offline.ts). A new
    // version takes over in the background and loads on the next reload, so
    // nothing reloads while a note is being edited.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'noteit',
        short_name: 'noteit',
        description: 'Markdown notes, kept in Google Drive, Dropbox or a folder on your computer.',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // The app is one large script.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
