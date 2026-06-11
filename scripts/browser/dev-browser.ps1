# Launches the dev/test browser: Playwright Chromium (branded Chrome ignores
# --load-extension since v137), CDP on :9222 for agent driving, and a
# PERSISTENT profile — log into sites once in this window and the sessions
# survive relaunches. If the project builds a browser extension into `dist/`
# (signalled by `dist/manifest.json`), it is loaded automatically; projects
# without one launch a plain browser.
$ErrorActionPreference = 'Stop'

$profileDir = Join-Path $env:LOCALAPPDATA 'web_template-dev-profile'

$chromium = Get-ChildItem "$env:LOCALAPPDATA\ms-playwright\chromium-*\chrome-win*\chrome.exe" |
	Sort-Object FullName -Descending | Select-Object -First 1
if (-not $chromium) { throw 'Playwright Chromium not found — run: npx playwright install chromium' }

New-Item -ItemType Directory -Force $profileDir | Out-Null

$browserArgs = @(
	"--user-data-dir=$profileDir"
	"--remote-debugging-port=9222"
	"--no-first-run"
	"--no-default-browser-check"
	"--disable-infobars"
	"--hide-crash-restore-bubble"
)

# A bare `dist/` is any web build; a root manifest.json is what makes it a
# loadable browser extension (Chrome requires one there).
$dist = Join-Path $PSScriptRoot '..\..\dist'
if (Test-Path (Join-Path $dist 'manifest.json')) {
	$dist = Resolve-Path $dist
	$browserArgs += "--disable-extensions-except=$dist"
	$browserArgs += "--load-extension=$dist"
}

& $chromium.FullName @browserArgs @args
