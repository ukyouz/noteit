import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// App icons for the PWA, made from public/pwa-icon.svg: run `npx pwa-assets-generator`.
// The icon already leaves room around the glyph, so no extra padding.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0 },
    apple: { ...minimal2023Preset.apple, padding: 0 },
  },
  images: ['public/pwa-icon.svg'],
})
