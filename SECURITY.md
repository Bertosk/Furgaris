# Security policy

Furgaris is used in investigations, so security problems matter more than usual. Thank you for taking the time to report one.

## Supported versions

No new features are planned: 5.22.7 is meant to be the last feature release. A serious security problem would still get a fix release. Only the newest release gets fixes, so install a fix release when one comes out. **Security** → **Check for updates** in the desktop app shows whether a newer version exists.

## How to report a vulnerability

**Please don't open a public GitHub issue.** Email **albertplanas@albertplanas.eu** with:

- what the problem is, and where it is (the file, feature or screen);
- how to reproduce it, step by step;
- what an attacker could do with it;
- the Furgaris version (shown at the top left of the window, after the name).

Please use demo data only. Don't send real case data.

## What happens next

- I'll acknowledge your report within **7 days**.
- I'll tell you whether the problem needs a fix release, and keep you informed while I work on one.
- Once a fix is released, I'll credit you in the changelog, unless you'd rather not be named.

Furgaris is built and maintained by one person alongside a full-time job, so please allow reasonable time for a fix before publishing details.

## Checking a download

The Windows installer is not code-signed yet, so Windows SmartScreen warns when you run it. Each release lists the SHA-256 of every file in `SHA256SUMS.txt`. Before installing, compare in PowerShell:

```powershell
Get-FileHash ".\Furgaris-<version>-Setup.exe"
```

Install only if the hash matches the one in `SHA256SUMS.txt` on the release page. **Check for updates** in the app shows the same sums.

Each release also includes:
- `Furgaris_Verifier.html`: checks sealed case exports and audit logs offline;
- `furgaris-<version>.cdx.json`: the software bill of materials (CycloneDX), listing the libraries and the Electron/Chromium version inside the installer.

## Scope

In scope: the Furgaris application (the HTML edition and the Windows desktop app), the standalone verifier, and the release files.

Out of scope: third-party OSINT websites that Furgaris links to, AI providers' own services, and the timestamp authority you choose (FreeTSA by default).
