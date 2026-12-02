param(
    [string]$ShortcutName = "تطبيق المشرف - استجوابي المفيد.lnk"
)

$ErrorActionPreference = "Stop"

$desktopDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $desktopDir
$launcherBat = Join-Path $desktopDir "Start-Supervisor-Windows.bat"
$iconPath = Join-Path $desktopDir "icon.ico"

if (-not (Test-Path $launcherBat)) {
    throw "Launcher batch file not found: $launcherBat"
}
if (-not (Test-Path $iconPath)) {
    throw "Desktop icon file not found: $iconPath"
}

$windowsDesktop = [Environment]::GetFolderPath("Desktop")
if (-not $windowsDesktop) {
    throw "Unable to resolve Windows Desktop folder."
}

$shortcutPath = Join-Path $windowsDesktop $ShortcutName
$wshShell = New-Object -ComObject WScript.Shell
$shortcut = $wshShell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $launcherBat
$shortcut.WorkingDirectory = $projectRoot
$shortcut.IconLocation = "$iconPath,0"
$shortcut.WindowStyle = 7
$shortcut.Description = "تطبيق المشرف — استجوابي المفيد"
$shortcut.Save()

Write-Host "Desktop shortcut created successfully:"
Write-Host $shortcutPath
