# MEAAT desktop build for Windows 10 (PowerShell 5.1 or later).
#
#   powershell -ExecutionPolicy Bypass -File desktop\build.ps1
#
# Runs from the repository root or from desktop\. Steps:
#   1 check Node 20+ and npm      5 try the native C++ twins (never fatal),
#   2 npm ci at the root            write desktop\build\cpp-report.json
#   3 npm test at the root        6 make the app icon from meaat.png
#   4 npm run build (client)      7 npm ci + electron-builder --win in desktop\
#                                 8 print where the .exe files are
# Only step 7 needs the internet (electron-builder downloads Electron once).
# The finished app needs no internet at all.

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

$Desktop = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Desktop
$BuildDir = Join-Path $Desktop 'build'
$CppDir = Join-Path $BuildDir 'cpp'
$Report = Join-Path $BuildDir 'cpp-report.json'

function Step($n, $text) { Write-Host ''; Write-Host "== $n. $text ==" -ForegroundColor Cyan }
function Fail($text) { Write-Host ''; Write-Host "build: $text" -ForegroundColor Red; exit 1 }

function Run($exe, [string[]]$argList, $where) {
  Push-Location $where
  try {
    & $exe @argList
    if ($LASTEXITCODE -ne 0) { throw "$exe $($argList -join ' ') failed with exit code $LASTEXITCODE" }
  } finally { Pop-Location }
}

# ---- 1. prerequisites -------------------------------------------------------------
Step 1 'Checking Node.js 20+ and npm'
$node = Get-Command node -ErrorAction SilentlyContinue
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $node -or -not $npm) {
  Write-Host 'Node.js and npm were not found on PATH.'
  Write-Host 'Install Node.js 20 LTS (Windows Installer, x64) from the Node.js website, tick'
  Write-Host '"Add to PATH", then open a NEW PowerShell window and run this script again.'
  Fail 'Node.js 20+ is required.'
}
$nodeVersion = (& node --version).Trim()
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt 20) { Fail "Node.js $nodeVersion is too old; install Node.js 20 LTS or newer." }
Write-Host "Node $nodeVersion, npm $((& npm.cmd --version).Trim())"

# ---- 2. dependencies --------------------------------------------------------------
Step 2 'Installing the engine dependencies (npm ci)'
Run 'npm.cmd' @('ci') $Root

# ---- 3. tests ---------------------------------------------------------------------
Step 3 'Running the engine tests (npm test)'
try { Run 'npm.cmd' @('test') $Root } catch { Fail "the engine tests failed, so no app was built. $_" }

# ---- 4. client --------------------------------------------------------------------
Step 4 'Building the client (npm run build)'
Run 'npm.cmd' @('run', 'build') $Root
if (-not (Test-Path (Join-Path $Root 'app\dist\index.html'))) { Fail 'app\dist\index.html was not produced.' }

# ---- 5. native C++ twins (never fatal) ---------------------------------------------
Step 5 'Trying the native C++ twins (MSVC x64 Release); a failure here does not stop the build'
New-Item -ItemType Directory -Force -Path $CppDir | Out-Null

function First40($text) {
  if (-not $text) { return $null }
  $lines = ($text -split "`r?`n")
  if ($lines.Count -gt 40) { $lines = $lines[0..39] }
  return ($lines -join "`n")
}

function Invoke-Captured($exe, [string[]]$argList) {
  $out = & $exe @argList 2>&1 | Out-String
  return @{ code = $LASTEXITCODE; text = $out }
}

$compiler = 'unknown'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path $vswhere) {
  $vsVer = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property catalog_productDisplayVersion 2>$null | Out-String).Trim()
  $vsName = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property displayName 2>$null | Out-String).Trim()
  if ($vsName) { $compiler = "MSVC ($vsName $vsVer)" }
}
$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if (-not $cmake -and (Test-Path $vswhere)) {
  $vsPath = (& $vswhere -latest -products * -property installationPath 2>$null | Out-String).Trim()
  $bundled = Join-Path $vsPath 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
  if ($vsPath -and (Test-Path $bundled)) { $cmake = Get-Item $bundled }
}
$cmakeExe = $null
if ($cmake) { $cmakeExe = $cmake.Source; if (-not $cmakeExe) { $cmakeExe = $cmake.FullName } }
$ctestExe = $null
if ($cmakeExe) { $ctestExe = Join-Path (Split-Path -Parent $cmakeExe) 'ctest.exe' }

# Each native project: one configure, one build, then its test executable
# (ctest). The test executables replay the golden files the JavaScript twins
# wrote, so a passing run is the parity check: same answers as the JS twin.
$projects = @(
  @{ name = 'space';     src = (Join-Path $Root 'space');         targets = @('space_native', 'space_tests') },
  @{ name = 'attention'; src = (Join-Path $Root 'attention\cpp'); targets = @('attention_native', 'attention_native_shared', 'attention_tests') }
)

$targets = @()
foreach ($p in $projects) {
  $bdir = Join-Path $CppDir $p.name
  $configured = $false; $built = $false; $passed = $null; $failed = $null; $parity = 'not run'; $err = $null
  if (-not $cmakeExe) {
    $err = 'CMake was not found. Install Visual Studio 2022 Build Tools with "Desktop development with C++" (it includes CMake).'
    foreach ($t in $p.targets) { $targets += [ordered]@{ name = $t; project = $p.name; attempted = $false; configured = $false; built = $false; testsPassed = $null; testsFailed = $null; parity = 'not run'; error = $err } }
    continue
  }
  Write-Host "-- $($p.name): configure"
  $r = Invoke-Captured $cmakeExe @('-S', $p.src, '-B', $bdir, '-G', 'Visual Studio 17 2022', '-A', 'x64')
  if ($r.code -eq 0) {
    $configured = $true
    Write-Host "-- $($p.name): build (Release)"
    $r = Invoke-Captured $cmakeExe @('--build', $bdir, '--config', 'Release')
    if ($r.code -eq 0) {
      $built = $true
      Write-Host "-- $($p.name): tests and parity (ctest)"
      $r = Invoke-Captured $ctestExe @('--test-dir', $bdir, '-C', 'Release', '--output-on-failure')
      $m = [regex]::Match($r.text, '(\d+)% tests passed, (\d+) tests? failed out of (\d+)')
      if ($m.Success) { $failed = [int]$m.Groups[2].Value; $passed = [int]$m.Groups[3].Value - $failed }
      if ($r.code -eq 0) { $parity = 'ok' } else { $parity = 'failed'; $err = First40 $r.text }
    } else { $err = First40 $r.text }
  } else { $err = First40 $r.text }
  foreach ($t in $p.targets) {
    $isTest = $t.EndsWith('_tests')
    $targets += [ordered]@{
      name = $t; project = $p.name; attempted = $true; configured = $configured; built = $built
      testsPassed = $(if ($isTest) { $passed } else { $null })
      testsFailed = $(if ($isTest) { $failed } else { $null })
      parity = $parity; error = $err
    }
  }
  if ($built) { Write-Host "   $($p.name): built, parity $parity" } else { Write-Host "   $($p.name): did not build (see C++ status in the app)" -ForegroundColor Yellow }
}

$reportObj = [ordered]@{
  generatedAt = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssK')
  compiler = $compiler
  cmake = $(if ($cmakeExe) { ((& $cmakeExe --version | Select-Object -First 1) | Out-String).Trim() } else { $null })
  note = 'wasm builds need Emscripten and are not attempted here.'
  twinInUse = 'JavaScript twins (authoritative)'
  targets = $targets
}
New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null
[System.IO.File]::WriteAllText($Report, ($reportObj | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "C++ report: $Report"

# ---- 6. icon ------------------------------------------------------------------------
Step 6 'Making the app icon from assets\branding\meaat.png'
Run 'node' @((Join-Path $Desktop 'scripts\make-icon.mjs')) $Root

# ---- 7. package -------------------------------------------------------------------
Step 7 'Packaging the Windows app (electron-builder; downloads Electron once)'
Run 'npm.cmd' @('ci') $Desktop
Run 'npx.cmd' @('electron-builder', '--win') $Desktop

# ---- 8. where the files are -------------------------------------------------------
Step 8 'Done'
$dist = Join-Path $Desktop 'dist'
$portable = Get-ChildItem -Path $dist -Filter '*portable*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
$installer = Get-ChildItem -Path $dist -Filter '*Setup*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($portable) { Write-Host "Portable app : $($portable.FullName)" } else { Write-Host 'Portable app : not found in desktop\dist' -ForegroundColor Yellow }
if ($installer) { Write-Host "Installer    : $($installer.FullName)" } else { Write-Host 'Installer    : not found in desktop\dist' -ForegroundColor Yellow }
Write-Host 'Your books are kept in %APPDATA%\MEAAT\data.'
