const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const APP_ID = 'dz.fares.istijwabi.supervisor';
const APP_TITLE = 'تطبيق المشرف — استجوابي المفيد';
const ROOT_DIR = path.resolve(__dirname, '..');
const ICON_PATH = path.join(__dirname, 'icon.ico');
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');
const DEFAULT_PORT = Number(process.env.PORT) || 3000;

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

if (app.userAgentFallback) {
  app.userAgentFallback = app.userAgentFallback.replace(/\sElectron\/[^\s]+/gi, '');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let spawnedServerProcess = null;
let isShuttingDown = false;
let activeServerUrl = `http://localhost:${DEFAULT_PORT}/`;

function checkHealth(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/health',
        timeout: timeoutMs,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(false);
            return;
          }
          try {
            const parsed = JSON.parse(body);
            resolve(Boolean(parsed && parsed.ok === true));
          } catch {
            resolve(false);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
  });
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.unref();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : DEFAULT_PORT;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function stopSpawnedServer() {
  const child = spawnedServerProcess;
  if (!child) return;
  spawnedServerProcess = null;

  const pid = child.pid;
  if (!pid) return;

  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    try {
      child.kill();
    } catch {
      // ignore cleanup errors
    }
  }
}

function spawnExpressServer(port) {
  const serverTsPath = path.join(ROOT_DIR, 'server.ts');
  const bundledServerPath = path.join(ROOT_DIR, 'dist-server', 'server.mjs');
  const tsxCliPath = path.join(ROOT_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const useBundledServer = app.isPackaged || (!fs.existsSync(serverTsPath) && fs.existsSync(bundledServerPath));

  let args;
  if (useBundledServer) {
    if (!fs.existsSync(bundledServerPath)) {
      throw new Error(`لم يتم العثور على خادم التطبيق المجمع في: ${bundledServerPath}`);
    }
    args = [bundledServerPath];
  } else {
    if (!fs.existsSync(tsxCliPath)) {
      throw new Error(`لم يتم العثور على tsx CLI في: ${tsxCliPath}`);
    }
    if (!fs.existsSync(serverTsPath)) {
      throw new Error(`لم يتم العثور على server.ts في: ${serverTsPath}`);
    }
    args = [tsxCliPath, serverTsPath];
  }

  const exeDir = (process.env.PORTABLE_EXECUTABLE_DIR || '').trim() || path.dirname(process.execPath);
  const env = {
    ...process.env,
    PORT: String(port),
    ISTIJWABI_APP_ROOT: ROOT_DIR,
    ISTIJWABI_DATA_DIR: app.isPackaged ? app.getPath('userData') : ROOT_DIR,
    ISTIJWABI_EXE_DIR: exeDir,
    ...(app.isPackaged ? { NODE_ENV: 'production' } : {}),
  };

  // In packaged builds, always run via Electron's embedded Node runtime for full self-containment.
  const canUseSystemNode =
    !app.isPackaged &&
    spawnSync('node', ['--version'], { windowsHide: true, stdio: 'ignore' }).status === 0;

  const executable = canUseSystemNode ? 'node' : process.execPath;
  if (!canUseSystemNode) {
    env.ELECTRON_RUN_AS_NODE = '1';
  }

  const child = spawn(executable, args, {
    cwd: ROOT_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const recentLogs = [];
  const pushLog = (prefix, chunk) => {
    const lines = String(chunk || '')
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean);
    for (const line of lines) {
      recentLogs.push(`${prefix}${line}`);
      if (recentLogs.length > 80) recentLogs.shift();
    }
  };

  if (child.stdout) {
    child.stdout.on('data', (chunk) => pushLog('', chunk));
  }
  if (child.stderr) {
    child.stderr.on('data', (chunk) => pushLog('[stderr] ', chunk));
  }

  return { child, recentLogs };
}

async function ensureLocalServer() {
  if (await checkHealth(DEFAULT_PORT)) {
    return {
      url: `http://localhost:${DEFAULT_PORT}/`,
      port: DEFAULT_PORT,
      reused: true,
    };
  }

  const targetPort = (await isPortAvailable(DEFAULT_PORT))
    ? DEFAULT_PORT
    : await findFreePort();

  const { child, recentLogs } = spawnExpressServer(targetPort);
  spawnedServerProcess = child;

  let exitedEarly = false;
  let earlyExitCode = null;
  let spawnError = null;

  child.once('error', (err) => {
    spawnError = err;
    exitedEarly = true;
  });
  child.once('exit', (code) => {
    earlyExitCode = code;
    if (spawnedServerProcess === child) {
      spawnedServerProcess = null;
    }
    exitedEarly = true;
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (exitedEarly) {
      const details = spawnError
        ? spawnError.message
        : `Exited with code ${earlyExitCode ?? 'unknown'}\n${recentLogs.slice(-12).join('\n')}`;
      throw new Error(`تعذر تشغيل الخادم المحلي:\n${details}`);
    }
    if (await checkHealth(targetPort, 1000)) {
      return {
        url: `http://localhost:${targetPort}/`,
        port: targetPort,
        reused: false,
      };
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  stopSpawnedServer();
  throw new Error(
    `انتهت مهلة انتظار الخادم المحلي على المنفذ ${targetPort}.\n${recentLogs.slice(-12).join('\n')}`
  );
}

function isSameOriginUrl(rawUrl, serverOrigin) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const serverParsed = new URL(serverOrigin);
    if (parsed.origin === serverParsed.origin) return true;
    const isLocalHost =
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      (serverParsed.hostname === '127.0.0.1' || serverParsed.hostname === 'localhost');
    return isLocalHost && parsed.protocol === serverParsed.protocol && parsed.port === serverParsed.port;
  } catch {
    return false;
  }
}

function isFirebaseAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host === 'accounts.youtube.com' ||
      host === 'apis.google.com' ||
      host === 'oauth2.googleapis.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app')
    );
  } catch {
    return false;
  }
}

function isHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function configureWindowNavigationAndPopups(win, serverOrigin) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isFirebaseAuthPopupUrl(url) || isSameOriginUrl(url, serverOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
          modal: false,
          width: 520,
          height: 700,
          minWidth: 420,
          minHeight: 540,
          autoHideMenuBar: true,
          title: 'تسجيل الدخول — استجوابي المفيد',
          icon: ICON_PATH,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    if (isHttpUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('did-create-window', (childWindow) => {
    childWindow.setMenuBarVisibility(false);
    childWindow.setAutoHideMenuBar(true);

    childWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isFirebaseAuthPopupUrl(url) || isSameOriginUrl(url, serverOrigin)) {
        return { action: 'allow' };
      }
      if (isHttpUrl(url)) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    childWindow.webContents.on('will-navigate', (event, targetUrl) => {
      if (isFirebaseAuthPopupUrl(targetUrl) || isSameOriginUrl(targetUrl, serverOrigin)) {
        return;
      }
      event.preventDefault();
      if (isHttpUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    });
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (isSameOriginUrl(targetUrl, serverOrigin) || isFirebaseAuthPopupUrl(targetUrl)) {
      return;
    }
    event.preventDefault();
    if (isHttpUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });
}

function setupCleanMenu(serverUrl) {
  const template = [
    {
      label: 'ملف',
      submenu: [
        {
          label: 'إعادة تحميل',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.reload();
            }
          },
        },
        {
          label: 'تحديث إجباري',
          accelerator: 'F5',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.reloadIgnoringCache();
            }
          },
        },
        {
          label: 'فتح في المتصفح الافتراضي',
          click: () => {
            void shell.openExternal(serverUrl);
          },
        },
        { type: 'separator' },
        {
          label: 'خروج',
          accelerator: 'Alt+F4',
          role: 'quit',
        },
      ],
    },
    {
      label: 'عرض',
      submenu: [
        {
          label: 'ملء الشاشة',
          accelerator: 'F11',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.setFullScreen(!mainWindow.isFullScreen());
            }
          },
        },
        { role: 'zoomIn', label: 'تكبير' },
        { role: 'zoomOut', label: 'تصغير' },
        { role: 'resetZoom', label: 'الحجم الافتراضي' },
        { type: 'separator' },
        {
          label: 'أدوات المطور',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.toggleDevTools();
            }
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createSupervisorWindow(serverUrl) {
  const serverOrigin = new URL(serverUrl).origin;

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: APP_TITLE,
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#F3F6FC',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  configureWindowNavigationAndPopups(mainWindow, serverOrigin);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(serverUrl);
}

ipcMain.handle('desktop:reload', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reload();
  }
});

ipcMain.handle('desktop:toggle-fullscreen', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  }
  return false;
});

ipcMain.handle('desktop:open-external', (_event, rawUrl) => {
  if (typeof rawUrl === 'string' && isHttpUrl(rawUrl)) {
    return shell.openExternal(rawUrl);
  }
  return undefined;
});

ipcMain.handle('desktop:sign-in-google', () => {
  return new Promise((resolve, reject) => {
    const nonce = crypto.randomBytes(24).toString('hex');
    let settled = false;
    let timeoutHandle = null;

    const cleanupAndFocus = (cbServer) => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      try {
        cbServer.close();
      } catch {
        // ignore
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    };

    const callbackServer = http.createServer((req, res) => {
      if (!req.url || !req.url.startsWith('/callback')) {
        res.writeHead(404);
        res.end();
        return;
      }

      if (req.method !== 'POST') {
        res.writeHead(405);
        res.end();
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes <= 32768) {
          chunks.push(chunk);
        }
      });

      req.on('end', () => {
        const bodyStr = Buffer.concat(chunks).toString('utf8');
        const params = new URLSearchParams(bodyStr);
        const rxNonce = (params.get('nonce') || '').trim();
        const idToken = (params.get('idToken') || '').trim();
        const accessToken = (params.get('accessToken') || '').trim();
        const errMsg = (params.get('error') || '').trim();

        const renderDoneHtml = (ok, messageText) => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ربط حساب المشرف</title>
<style>body{font-family:system-ui,Segoe UI,sans-serif;background:#F3F6FC;color:#1F1F1F;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}
.card{background:#fff;border:1px solid #E0E2EC;border-radius:20px;padding:28px;max-width:440px;text-align:center;box-shadow:0 8px 28px rgba(0,0,0,.08)}
h2{margin:0 0 10px;color:${ok ? '#006C4C' : '#BA1A1A'}}p{margin:0;font-size:14px;line-height:1.7;color:#444746}</style>
</head><body><div class="card"><h2>${ok ? 'تم ربط الحساب بنجاح!' : 'تعذر إكمال الربط'}</h2><p>${messageText}</p></div>
${ok ? '<script>setTimeout(function(){window.close();},1400);</script>' : ''}</body></html>`;

        if (rxNonce !== nonce) {
          res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderDoneHtml(false, 'رمز التحقق الأمني غير مطابق. يرجى إعادة المحاولة من تطبيق المشرف.'));
          return;
        }

        if (settled) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderDoneHtml(true, 'يمكنك الآن العودة إلى تطبيق المشرف.'));
          return;
        }
        settled = true;

        if (errMsg || (!idToken && !accessToken)) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderDoneHtml(false, errMsg || 'لم يتم استلام بيانات اعتماد Google.'));
          cleanupAndFocus(callbackServer);
          reject(new Error(errMsg || 'لم يتم استلام رمز المصادقة من Google.'));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderDoneHtml(true, 'تم تسجيل الدخول بنجاح! يمكنك إغلاق هذه النافذة والعودة إلى تطبيق المشرف.'));
        cleanupAndFocus(callbackServer);
        resolve({ idToken, accessToken });
      });
    });

    callbackServer.once('error', (err) => {
      if (!settled) {
        settled = true;
        cleanupAndFocus(callbackServer);
        reject(err);
      }
    });

    callbackServer.listen(0, '127.0.0.1', () => {
      const addr = callbackServer.address();
      const cbPort = typeof addr === 'object' && addr ? addr.port : 0;
      if (!cbPort) {
        settled = true;
        cleanupAndFocus(callbackServer);
        reject(new Error('تعذر فتح منفذ استلام المصادقة المحلي.'));
        return;
      }

      const callbackUrl = `http://127.0.0.1:${cbPort}/callback`;
      const baseOrigin = activeServerUrl.replace(/\/+$/, '');
      const authUrl = `${baseOrigin}/?desktop_auth=1&callback=${encodeURIComponent(callbackUrl)}&nonce=${encodeURIComponent(nonce)}`;

      timeoutHandle = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanupAndFocus(callbackServer);
          reject(new Error('انتهت مهلة تسجيل الدخول من المتصفح. حاول مرة أخرى.'));
        }
      }, 180_000);

      void shell.openExternal(authUrl);
    });
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    const serverInfo = await ensureLocalServer();
    activeServerUrl = serverInfo.url;
    setupCleanMenu(activeServerUrl);
    createSupervisorWindow(activeServerUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox(APP_TITLE, `تعذر بدء تطبيق المشرف:\n\n${message}`);
    stopSpawnedServer();
    app.quit();
  }
});

app.on('before-quit', () => {
  isShuttingDown = true;
  stopSpawnedServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isShuttingDown) {
    stopSpawnedServer();
    app.quit();
  }
});

process.on('exit', () => {
  stopSpawnedServer();
});

process.on('SIGINT', () => {
  stopSpawnedServer();
  app.quit();
});

process.on('SIGTERM', () => {
  stopSpawnedServer();
  app.quit();
});
