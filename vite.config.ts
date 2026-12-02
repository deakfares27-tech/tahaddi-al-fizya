import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  let isHmrDisabled = false;
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      cors: true,
      hmr: false,
    },
    plugins: [
      {
        name: 'skip-hmr-websocket-when-disabled',
        apply: 'serve',
        configResolved(resolvedConfig) {
          isHmrDisabled = resolvedConfig.server.hmr === false;
        },
        transform(code, id) {
          if (
            isHmrDisabled &&
            id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')
          ) {
            let patched = code;
            patched = patched.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled: skipped WebSocket connect */'
            );
            patched = patched.replace(
              'throw new Error("send was called before connect");',
              'return;'
            );
            patched = patched.replace(
              'throw new Error("invoke was called before connect");',
              'return;'
            );
            if (patched !== code) {
              return { code: patched, map: null };
            }
          }
          return null;
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: '.',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'supervisor.webmanifest',
          'supervisor-icon.svg',
          'supervisor-apple-touch-icon.png',
          'supervisor-192x192.png',
          'supervisor-512x512.png',
          'supervisor-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'تحدي الفيزياء — استجوابي المفيد',
          short_name: 'تحدي الفيزياء',
          description: 'تطبيق التلميذ لمتابعة إشعارات غرف التحديات المباشرة والمشاركة في مسابقات الفيزياء.',
          theme_color: '#0F766E',
          background_color: '#F3F6FC',
          display: 'standalone',
          start_url: '/?student_app=1',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'supervisor-pwa-head-switcher',
        enforce: 'post' as const,
        transformIndexHtml: {
          order: 'post' as const,
          handler(html: string) {
            const switcherScript = `<script>(function(){try{var sp=new URLSearchParams(window.location.search);var p=window.location.pathname;var isStudent=sp.get('student_app')==='1'||sp.get('app')==='student'||sp.get('mode')==='student'||sp.get('join')==='1'||sp.has('session')||sp.has('exam')||sp.has('code')||sp.has('room')||/^\\/(?:join|exam|student)\\b/i.test(p);var h=window.location.hostname.toLowerCase();var isDev=h==='localhost'||h==='127.0.0.1'||h.indexOf('ais-dev-')===0;if(!isStudent&&(sp.get('mode')==='teacher'||isDev)){var m=document.querySelector('link[rel="manifest"]');if(m){m.setAttribute('href','/supervisor.webmanifest');}else{var lm=document.createElement('link');lm.rel='manifest';lm.href='/supervisor.webmanifest';document.head.appendChild(lm);}var ati=document.querySelector('link[rel="apple-touch-icon"]');if(ati)ati.setAttribute('href','/supervisor-apple-touch-icon.png');var fav=document.querySelector('link[rel="icon"]');if(fav)fav.setAttribute('href','/supervisor-icon.svg');var att=document.querySelector('meta[name="apple-mobile-web-app-title"]');if(att)att.setAttribute('content','تطبيق المشرف');var tc=document.querySelector('meta[name="theme-color"]');if(tc&&!document.documentElement.classList.contains('dark'))tc.setAttribute('content','#3949AB');document.title='تطبيق المشرف — استجوابي المفيد';}}catch(e){}})();</script>`;
            return html.replace('</head>', `\n  ${switcherScript}\n</head>`);
          },
        },
      },
    ],
    optimizeDeps: {
      entries: ['index.html', 'sw.ts'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'qrcode.react',
        'xlsx',
        'html2canvas',
        'jspdf',
        'mammoth',
        'pdfjs-dist',
        'workbox-window',
        'workbox-core',
        'workbox-precaching',
        'workbox-routing',
        'workbox-strategies',
        'workbox-expiration',
        'workbox-cacheable-response',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            if (!normalized.includes('/node_modules/')) return undefined;
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              normalized.includes('/node_modules/@firebase/firestore/') ||
              normalized.includes('/node_modules/firebase/firestore/')
            ) {
              return 'vendor-firebase-firestore';
            }
            if (
              normalized.includes('/node_modules/@firebase/auth/') ||
              normalized.includes('/node_modules/firebase/auth/')
            ) {
              return 'vendor-firebase-auth';
            }
            if (
              normalized.includes('/node_modules/@firebase/') ||
              normalized.includes('/node_modules/firebase/')
            ) {
              return 'vendor-firebase-core';
            }
            if (normalized.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            if (normalized.includes('/node_modules/qrcode.react/')) {
              return 'vendor-qr';
            }
            return undefined;
          },
        },
      },
    },
  };
});
