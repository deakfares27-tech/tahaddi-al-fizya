# دليل إعداد وبناء تطبيق التلميذ على iOS («تحدي الفيزياء»)

> **ملاحظة مهمة:** أنظمة Windows لا تستطيع تصريف (Compile) ملف `.ipa` أو تشغيل Xcode لأن أدوات البناء والتوقيع من Apple تعمل حصراً على **macOS + Xcode** (محلياً على جهاز Mac أو عبر GitHub Actions `macos-latest`). تم تجهيز كامل مشروع iOS في هذا المجلد بحيث يكون جاهزاً للبناء مباشرة على macOS.

---

## 1. مواصفات المشروع المُعدّ

- **اسم التطبيق الظاهر (`CFBundleDisplayName`):** `تحدي الفيزياء`
- **معرّف الحزمة (`PRODUCT_BUNDLE_IDENTIFIER`):** `dz.fares.istijwabi.student`
- **الحد الأدنى لنظام iOS:** `iOS 15.0` (Capacitor 8 + Swift Package Manager في `ios/App/CapApp-SPM/Package.swift`)
- **الإضافات المربوطة:**
  - `@capacitor/app`
  - `@capacitor/push-notifications` (تم ربط `didRegisterForRemoteNotificationsWithDeviceToken` و`didFailToRegisterForRemoteNotificationsWithError` في `ios/App/App/AppDelegate.swift`)
  - `@capacitor/local-notifications`
  - `@capacitor-firebase/authentication`
- **الأذونات والروابط العميقة في `ios/App/App/Info.plist`:**
  - `NSCameraUsageDescription`: لمسح رمز QR للدخول السريع إلى غرف تحديات الفيزياء المباشرة.
  - `UIBackgroundModes`: يتضمن `remote-notification` لإشعارات APNs/FCM.
  - `CFBundleURLTypes`: يتضمن نظام الروابط `dz.fares.istijwabi.student` و`istijwabi`.
- **أيقونات التطبيق (`ios/App/App/Assets.xcassets/AppIcon.appiconset/`):**
  - مولّدة بجميع مقاسات iPhone وiPad و`1024x1024` دون قناة شفافية (خلفية `#124E85` بتنسيق `Format24bppRgb`) ومتطابقة مع `Contents.json`.

---

## 2. إضافة ملف `GoogleService-Info.plist` (Firebase على iOS)

1. ادخل إلى **Firebase Console** -> اختر مشروعك -> **Project Settings** -> **Your apps** -> اضغط **Add app** واختر **iOS**.
2. أدخل **Apple bundle ID** مطابقاً تماماً للمشروع:
   `dz.fares.istijwabi.student`
3. حمّل ملف **`GoogleService-Info.plist`**.
4. افتح `ios/App/App.xcodeproj` على Mac بواسطة **Xcode**، ثم اسحب `GoogleService-Info.plist` إلى المجلد `App/App` داخل Xcode مع التأكد من تفعيل:
   - `Copy items if needed`
   - إضافته إلى Target: **`App`**
5. لتفعيل تسجيل الدخول بحساب Google (`GoogleSignIn`):
   - افتح `GoogleService-Info.plist` وانسخ قيمة **`REVERSED_CLIENT_ID`** (تبدأ عادةً بـ `com.googleusercontent.apps....`).
   - أضف هذه القيمة داخل `CFBundleURLTypes` في `ios/App/App/Info.plist` كـ `CFBundleURLSchemes`.
   - تأكد من تفعيل حزمة Google Sign-In في Xcode / `@capacitor-firebase/authentication` (إن لزم تعريف `RGCFA_INCLUDE_GOOGLE` أو الاعتماد على SPM/CocoaPods حسب إعدادك).

---

## 3. تفعيل إشعارات APNs وربطها مع Firebase (FCM)

1. في حساب **Apple Developer**:
   - أنشئ مفتاح **APNs Auth Key (.p8)** من قسم *Certificates, Identifiers & Profiles -> Keys* مع تفعيل **Apple Push Notifications service (APNs)**.
   - احتفظ بـ **Key ID** و**Team ID** وملف `.p8`.
2. في **Firebase Console**:
   - انتقل إلى **Project Settings -> Cloud Messaging -> Apple app configuration**.
   - ارفع ملف **APNs Authentication Key (.p8)** وأدخل `Key ID` و`Team ID`.
3. في **Xcode**:
   - اختر Target **`App`** -> تبويب **Signing & Capabilities** -> اضغط **+ Capability**:
     - أضف **Push Notifications**
     - أضف **Background Modes** وفعّل خيار **Remote notifications**

---

## 4. البناء والتشغيل على macOS / Xcode

من جذر المشروع على جهاز Mac:

```bash
npm ci --legacy-peer-deps
npm run build
npx cap sync ios
npx cap open ios
```

داخل **Xcode**:
1. اختر حساب المطور في **Signing & Capabilities** (`Automatically manage signing`).
2. اختر جهاز iPhone متصل أو محاكي iOS، ثم اضغط **Run (Cmd + R)** للتجربة.
3. لإنتاج ملف `.ipa` للتوزيع أو **TestFlight / App Store**:
   - اختر الهدف **Any iOS Device (arm64)**.
   - من القائمة العلوية: **Product -> Archive**.
   - بعد انتهاء الأرشفة اضغط **Distribute App** لتصدير `.ipa` أو رفعه إلى App Store Connect.

---

## 5. البناء الآلي عبر GitHub Actions

تم توفير ملف [`.github/workflows/ios-build.yml`](../.github/workflows/ios-build.yml) الذي يعمل على `macos-latest` وينفّذ:

```bash
npm ci --legacy-peer-deps
npm run build
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphoneos -archivePath "$RUNNER_TEMP/IstijwabiStudent.xcarchive" archive CODE_SIGNING_ALLOWED=NO
```

> **ملاحظة:** البناء في GitHub Actions ينتج أرشيفاً غير موقّع (`CODE_SIGNING_ALLOWED=NO`) للتحقق من سلامة المشروع وتجميع حزمة Xcode. لإصدار `.ipa` موقّع للتثبيت على أجهزة iPhone الفعلية يجب التوقيع بشهادة Apple Developer وتضمين `GoogleService-Info.plist` (مثلاً عبر GitHub Secrets أو محلياً على Mac).
