import tailwindcss from '@tailwindcss/vite'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/fonts',
    '@nuxt/scripts',
    '@nuxt/test-utils/module',
    'vue-sonner/nuxt',
  ],
  devtools: { enabled: true },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'text-scale', content: 'scale' },
        { name: 'theme-color', content: '#0b1318' },
      ],
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon-96x96.png', sizes: '96x96' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'shortcut icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },
  // Import global CSS
  css: [
    '~/assets/css/main.css',
  ],
  runtimeConfig: {
    public: {
      vercelAnalytics: process.env.VERCEL_ENV === 'production',
    },
  },
  routeRules: {
    '/': { prerender: true },
  },
  compatibilityDate: '2024-04-03',
  vite: {
    plugins: [tailwindcss()],
  },
  hooks: {
    // Analytics loads only on Vercel production deployments, so pages give the browser no hint to fetch it sooner.
    'build:manifest'(manifest) {
      for (const chunk of Object.values(manifest)) {
        if (/utils\/vercel-analytics\.ts$/.test(chunk.src ?? chunk.file)) {
          chunk.preload = false
          chunk.prefetch = false
        }
      }
    },
  },
  eslint: {
    config: {
      stylistic: true,
    },
  },
  fonts: {
    families: [
      { name: 'Archivo', provider: 'google', weights: [400, 500, 600], subsets: ['latin'] },
      { name: 'Literata', provider: 'google', weights: [400], subsets: ['latin'] },
    ],
    defaults: { styles: ['normal'], subsets: ['latin'], preload: true },
    processCSSVariables: 'font-prefixed-only',
  },
  server: {
    builder: 'vite',
  },
})
