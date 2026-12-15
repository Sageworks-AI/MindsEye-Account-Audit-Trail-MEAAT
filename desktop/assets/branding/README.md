# Branding images

The boot sequence and the app icon read these two files, with exactly these names:

| File | What it is |
|---|---|
| `sageworks-ai.png` | SAGEWORKS AI logo: a glowing star of binary helixes above an open hand |
| `meaat.png` | MEAAT logo: golden eye with a clock iris and the word MEAAT; also the source of the app and installer icon |

Both were added from the owner's artwork. To change them, drop new PNGs in this folder
with the same names and run `desktop\build.ps1` again.

If a file is missing, the splash shows its file name as text on black and carries on, and
the build uses electron-builder's default icon. The app never fails because of a missing image.
