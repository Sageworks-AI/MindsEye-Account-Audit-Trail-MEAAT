# MEAAT for Windows 10 (offline desktop app)

MEAAT on your own machine, as a normal Windows program. Open the books, post an entry, read the
papers (balance sheet, income statement, cash flow, trial balance, receipt) and trace an amount.

It is the same engine as the web build. The app starts MEAAT's own server inside itself on
`127.0.0.1` (your machine only) and shows the same client in its window. **Fully offline:** no logins,
no accounts, no cloud, no telemetry, no auto-update. Every request that is not to that loopback
server is blocked.

## What it does not do yet

- No wasm builds of the twins here (they need Emscripten); the app uses the JavaScript twins.
- No code signing, so Windows SmartScreen may warn on first launch ("More info" → "Run anyway").
- No macOS or Linux packages.

## Prerequisites (install in this order)

1. **Node.js 20 LTS** (Windows Installer, x64). Keep "Add to PATH" ticked.
2. **Git for Windows**, to clone the repository.
3. **Visual Studio 2022 Build Tools** with the workload **"Desktop development with C++"**
   (it includes MSVC and CMake). Only needed for the C++ status; the app builds without it.

Open a **new** PowerShell window after installing so the PATH is picked up.

## Build (one command, from the repository folder)

```powershell
powershell -ExecutionPolicy Bypass -File desktop\build.ps1
```

It installs dependencies, runs `npm test` (stops if a test fails), builds the client, tries the
C++ twins, makes the icon from `assets\branding\meaat.png`, and packages the app. At the end it
prints where the files are:

- `desktop\dist\MEAAT-<version>-portable.exe`: runs without installing.
- `desktop\dist\MEAAT Setup <version>.exe`: installer, per-user, no admin, you choose the folder.

The build downloads Electron once (internet needed for that step only). The finished app needs no
internet at all.

## First run

The splash plays (about 9 seconds; any key or click skips). If your books are empty you choose
**Start with the demo books** (the same entries as `npm run engine:seed`) or **Start empty**.

## Where your data lives

`%APPDATA%\MEAAT\data` (the journal is `journal.jsonl`). The app never writes into its install folder,
so reinstalling or updating it keeps your books.

## Backing up

**File → Export journal…** saves a copy of the journal and a `.sha256` file next to it, so you can
check the copy later. **File → Open data folder** opens the folder itself.

## C++ status

**Help → C++ status** shows how the native C++ twins did on your machine when the app was built:
one row per target (`space_native`, `space_tests`, `attention_native`, `attention_native_shared`,
`attention_tests`) with *Built and parity OK*, *Built, parity failed*, *Did not build* or *Not
attempted*, the compiler version and any error text. Parity means the native tests replayed the
golden files the JavaScript twins wrote and got the same answers. The app always uses the
**JavaScript twins (authoritative)**, whatever the C++ result.

## Branding

`assets\branding\sageworks-ai.png` and `assets\branding\meaat.png` (see the README there). A missing
image shows its file name on black; it never stops the app.

## Known issues

- Card text overlap in the web client was fixed by the card-rendering PR (`fix/card-rendering`,
  merged). Builds made from an older checkout still show overlapping card text.
