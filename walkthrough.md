# Security Summary

**Reviewed Files**: 9 (`firestore.rules`, `server.ts`, `firebase.ts`, `sw.ts`, `App.tsx`, `components/StudentPortalApp.tsx`, `components/LiveQuizStudent.tsx`, `components/ExamDocumentViewer.tsx`, `utils/onlineExamStorage.ts`, `utils/pushSync.ts`)
**Issues Resolved**: 2

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| HTML URI & Tag Sanitization | `utils/onlineExamStorage.ts` | 70-108 | `sanitizeExamHtml` blocked `javascript:` URIs and `on*` handlers, but did not strip control-character obfuscated schemes (`java\nscript:`, `vbscript:`, `data:text/html`), `<base>`/`<foreignobject>` tags, or `formaction`/`action` attributes. | Medium | Fixed | Stripped ASCII control characters and whitespace before scheme validation, blocked `vbscript:`, `data:text/html`, and `data:application/`, and added `<base>`, `<foreignobject>`, `formaction`, and `action` to the blocklist. |
| Exported Exam HTML Title Escaping | `components/ExamDocumentViewer.tsx` | 119-125 | `fileName` was interpolated directly inside the `<title>` element when exporting a `.docx` exam as standalone `.html`. | Low | Fixed | Escaped `&`, `<`, `>`, `"`, and `'` characters in `fileName` before building the exported HTML document string. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Transport & Push Encryption | `firebase.ts`, `server.ts`, `components/StudentPortalApp.tsx` | All browser-to-server, Firebase Auth, Firestore, and Web Push traffic runs over HTTPS/TLS; Web Push payloads are end-to-end encrypted per browser subscription (`p256dh` ECDH P-256 + `auth` secret). |
| Database Access Isolation | `firestore.rules` | Default-deny catch-all rule (`allow read, write: if false`). Teacher classes and question banks (`users/{uid}/classes`, `users/{uid}/questions`) are strictly owner-only. Student profiles (`studentProfiles/{uid}`) forbid collection listing and restrict read/write strictly to the verified Google account owner (`request.auth.uid == userId`). |
| Push Keys & Server Auth | `firestore.rules`, `server.ts`, `utils/pushSync.ts` | VAPID private keys (`appPushConfig/private`) are readable only by the verified supervisor account (`faresphysique27@gmail.com`). Backend routes (`/api/push/send`, `/api/push/generate-vapid`) cryptographically verify the RS256 Firebase ID token against Google's X.509 certificates and enforce an HTTPS push-host allowlist to block SSRF. |
| Anti-Tamper Score Bounds | `firestore.rules` | Live quiz participant writes (`liveSessions/{sid}/participants/{pid}`) validate monotonic counters, cap score increments to at most 30 points per answered question (max 6000), and lock immutable identity fields (`uid`, `email`, `joinedAt`). |
| Service Worker Navigation Guard | `sw.ts` | Notification click targets pass through `normalizeSameOriginTargetUrl`, discarding external origins and allowing only same-origin relative student app paths. |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` found zero vulnerabilities in runtime Student App modules or `web-push`. A flagged advisory exists in `xlsx@0.18.5` (used strictly inside teacher Excel import/export modals, never imported in the Student App) and transitive dev/build glob helpers. |

## PoC Verification

### 1. Obfuscated URI / Tag Injection in Exam HTML Sanitizer

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sanitizer Bypass via Control-Character Obfuscation |
| Impact | Medium |
| Affected File | `utils/onlineExamStorage.ts:70-108` |
| Test Scenario | `<a href="java&#x0A;script:alert(1)">link</a><base href="https://evil.example">` passed to `sanitizeExamHtml()` |

#### How It Was Fixed
Normalized control characters (`[\u0000-\u0020]`) out of attribute URI strings before testing against `javascript:`, `vbscript:`, `data:text/html`, and `data:application/`, and added `<base>`, `<foreignobject>`, `formaction`, and `action` to the removed elements/attributes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Input arrives at `sanitizeExamHtml(rawHtml)` (`utils/onlineExamStorage.ts:63`) | Parsed into detached `DOMParser` DOM tree |
| 2 | `<base>` matches `blockedTags` (`utils/onlineExamStorage.ts:70-89`) | `<base>` element removed from DOM |
| 3 | `<a href>` attribute value is trimmed and stripped of `\u0000-\u0020` (`normalizedUri = "javascript:alert(1)"`) | Matches scheme blocklist; `href` attribute removed (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Control-character-obfuscated script URIs and `<base>`/`<foreignobject>` elements are stripped before any exam HTML is rendered or exported.

### 2. HTML Title Escaping on Exam Export

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unescaped Filename Interpolation in Exported HTML |
| Impact | Low |
| Affected File | `components/ExamDocumentViewer.tsx:119-125` |
| Test Scenario | `fileName = "exam</title><script>alert(1)</script>.docx"` passed to `handleDownloadOriginal()` |

#### How It Was Fixed
Escaped `&`, `<`, `>`, `"`, and `'` into HTML entities inside `safeTitle` before constructing the exported HTML `<title>` tag.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `handleDownloadOriginal()` runs for a `.docx` exam (`ExamDocumentViewer.tsx:113`) | Builds downloadable HTML wrapper |
| 2 | `safeTitle` encodes `<` and `>` (`ExamDocumentViewer.tsx:119-124`) | Produces inert text `&lt;/title&gt;&lt;script&gt;...` inside `<title>` |
| 3 | Blob saved as local `.html` download | **Handled Safely** |

#### Conclusion
**Fix Verified** - Crafted exam filenames cannot break out of the `<title>` element in exported HTML files.
