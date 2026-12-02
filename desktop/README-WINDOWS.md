# تطبيق المشرف لسطح مكتب ويندوز — استجوابي المفيد (Windows Desktop App)

نسخة سطح المكتب المخصّصة لتطبيق **المشرف (الأستاذ)** على نظام Windows باستخدام **Electron**، مع أيقونة متعددة الدقّات ودعم تسجيل الدخول عبر Google (Firebase OAuth) والتشغيل التلقائي للخادم المحلي.

---

## الملفات المضافة

- `desktop/main.cjs`: العملية الرئيسية لـ Electron:
  - تعيين معرّف التطبيق على Windows: `dz.fares.istijwabi.supervisor`.
  - فحص `http://127.0.0.1:3000/api/health` أولاً لإعادة استخدام خادم `npm run dev` إن كان يعمل مسبقاً، أو تشغيل خادم Express (`server.ts`) تلقائياً وإيقافه عند إغلاق التطبيق.
  - فتح نافذة المشرف (`1320×860`, بحد أدنى `960×640`) على الرابط الجذري لتطبيق المشرف.
  - دعم نافذة تسجيل الدخول المنبثقة لـ Google/Firebase OAuth (`accounts.google.com`, `*.firebaseapp.com`) مع مشاركة الجلسة، وفتح الروابط الخارجية في المتصفح الافتراضي.
  - إخفاء شريط القوائم الافتراضي مع توفير اختصارات سريعة (`Ctrl+R` / `F5` للتحديث، `F11` لملء الشاشة، `Ctrl+Shift+I` لأدوات المطور).
- `desktop/preload.cjs`: جسر آمن (`contextIsolation: true`, `nodeIntegration: false`) يكشف `window.istijwabiDesktop`.
- `desktop/icon.ico`: أيقونة Windows متعددة الدقات (`16×16`, `32×32`, `48×48`, `256×256`) مستخرجة من `public/supervisor-512x512.png`.
- `desktop/Start-Supervisor-Windows.bat`: مشغّل فوري لسطح المكتب (يشغّل Electron، وفي حال تعذّر توفره ينتقل تلقائياً لتشغيل الخادم + Microsoft Edge بوضع التطبيق `--app=http://localhost:3000`).
- `desktop/Create-Supervisor-Desktop-Shortcut.ps1`: سكربت PowerShell لإنشاء اختصار `.lnk` على سطح مكتب Windows بأيقونة التطبيق.

---

## طريقة التشغيل (Usage)

### 1. التشغيل عبر npm
```powershell
npm run desktop:supervisor
```

> **ملاحظة حول تثبيت Electron لأول مرة:**
> إذا تم تثبيت الحزم دون اتصال بالإنترنت أو لم يكن الملف التنفيذي `node_modules\electron\dist\electron.exe` محمّلاً بعد، شغّل الأمر التالي مرة واحدة مع اتصال بالإنترنت:
> ```powershell
> node node_modules/electron/install.js
> ```

### 2. التشغيل المباشر بنقرة مزدوجة (أو عبر Edge الاحتياطي)
شغّل الملف:
```
desktop\Start-Supervisor-Windows.bat
```

### 3. إنشاء اختصار على سطح المكتب (Desktop Shortcut)
لتثبيت أيقونة التطبيق مباشرة على سطح مكتب Windows:
```powershell
powershell -ExecutionPolicy Bypass -File desktop\Create-Supervisor-Desktop-Shortcut.ps1
```
سيتم إنشاء اختصار باسم **`تطبيق المشرف - استجوابي المفيد.lnk`** على سطح المكتب بأيقونة `desktop/icon.ico`.

---

## التحزيم كملف تنفيذي مستقل (Packaging `.exe` / Installer)

لإنتاج حزمة Windows قابلة للتوزيع (مثل `.exe` أو مثبّت NSIS) مستقبلاً:

1. ابنِ واجهة الإنتاج:
   ```powershell
   npm run build
   ```
2. ثبّت `electron-builder` (أو استخدمه عبر `npx`):
   ```powershell
   npx electron-builder --win --x64
   ```
   مع إضافة إعدادات `build` في `package.json` لتضمين `dist/**`, `server.ts`, `desktop/**`, `firebase-applet-config.json`, وتحديد `win.icon` إلى `desktop/icon.ico` و`appId` إلى `dz.fares.istijwabi.supervisor`.
3. في حال استخدام وضع الإنتاج (`NODE_ENV=production`) داخل الحزمة، تأكد من ضبط متغيرات البيئة المطلوبة (`GEMINI_API_KEY`, `ANSWER_SEAL_SECRET` وغيرها إن وجدت).
