@echo off
setlocal EnableExtensions
title Istijwabi Supervisor - Desktop App

if exist "main.cjs" if not exist "desktop\main.cjs" cd ..
if not exist "desktop\main.cjs" pushd "%~dp0.."

if not exist "desktop\main.cjs" (
  echo [ERROR] Could not locate desktop\main.cjs from project root.
  pause
  exit /b 1
)

set "ELECTRON_EXE=node_modules\electron\dist\electron.exe"

if exist "%ELECTRON_EXE%" (
  echo Launching Supervisor Desktop App...
  call "%ELECTRON_EXE%" "desktop\main.cjs"
  if not errorlevel 1 exit /b 0
) else (
  echo Electron binary not found locally. Running Electron installer/runner...
  call npx electron desktop/main.cjs
  if not errorlevel 1 exit /b 0
)

echo.
echo [INFO] Electron could not start. Falling back to local server + Microsoft Edge App Mode...

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
  echo Starting local server in a minimized window...
  start "Istijwabi Server" /min cmd /c "npm run dev"
  powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"
  if errorlevel 1 (
    echo [ERROR] Local server did not respond on http://localhost:3000/api/health
    pause
    exit /b 1
  )
)

set "EDGE_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"

if defined EDGE_EXE (
  echo Opening Supervisor App in Microsoft Edge App Mode...
  start "" "%EDGE_EXE%" --app=http://localhost:3000
) else (
  echo Microsoft Edge not found. Opening default browser...
  start "" "http://localhost:3000"
)

exit /b 0
