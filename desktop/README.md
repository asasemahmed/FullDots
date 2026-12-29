# FullDots Desktop

FullDots in a window of its own, for Windows, macOS and Linux. It is built with
[Electron](https://www.electronjs.org) from the standard
[Electron Forge](https://www.electronforge.io) Vite + TypeScript template.

For installing and using the app, see [`docs/DESKTOP.md`](../docs/DESKTOP.md). This page is for
working on it.

## One app, two shells

The desktop app is not a second copy of FullDots. It runs **the same server build** and opens
**the same web client** that a browser does:

```
repository root                       desktop/
───────────────                       ────────
src/server  ──┐                       src/main.ts        starts the server, opens the window
src/client  ──┼─ npm run build ─▶ dist/ ─▶ loaded by the shell
src/shared  ──┘                       src/preload.ts     the small bridge the page can see
                                      index.html         the boot screen, shown while starting
```

So a change to a screen, an API route or a Dot's behaviour is made once, in `src/`, and reaches
the web app and the desktop app together. Nothing is copied between them.

What lives in `desktop/` is only what a browser tab cannot do:

| File                        | What it does                                                                |
| --------------------------- | --------------------------------------------------------------------------- |
| `src/main.ts`               | The entry point: one instance, the window, quitting cleanly.                |
| `src/main/server.ts`        | Runs the server in a utility process, waits for it, stops it.               |
| `src/main/server-env.ts`    | The environment the server starts with (this machine only, the data folder) |
| `src/main/window.ts`        | The frameless window and the system's window buttons over the page.         |
| `src/main/navigation.ts`    | Keeps the window on FullDots; other sites open in the browser.              |
| `src/main/page-reader.ts`   | Runs the page reader beside the server, driving an installed browser.       |
| `src/main/computer-kit.ts`  | Keeps the Docker setup files for Dot computers in the data folder.          |
| `src/main/updates.ts`       | Updates from GitHub releases.                                               |
| `src/main/tray.ts`          | The tray icon: keep running when the window is closed.                      |
| `src/main/menu.ts`          | The application menu and its keyboard shortcuts.                            |
| `src/main/permissions.ts`   | Microphone, notifications and clipboard for FullDots' own pages only.       |
| `src/preload.ts`            | `window.fulldotsDesktop`, and `data-desktop` on `<html>`.                   |
| `index.html`, `renderer.ts` | The boot screen: starting, updating, and when the server cannot start.      |
| `resources/server-host.mjs` | Lets the shell ask the server to stop cleanly on every platform.            |
| `scripts/stage-server.mjs`  | Collects the server build and only the files it imports, for packaging.     |
| `forge.config.mts`          | Packaging, installers and signing.                                          |

The web app knows about the desktop in a few small places, all of which do nothing in a browser:

- [`src/shared/desktop-bridge.ts`](../src/shared/desktop-bridge.ts): the typed contract between
  the page and the shell. Both sides import it, so a change is checked against both.
- [`src/client/desktop/desktop.css`](../src/client/desktop/desktop.css): what a window of its
  own adds to the page: the strip along the top drags the window, and its buttons keep clear of
  the system's. The look itself (frame, rail, panel) is `src/client/shell.css` and is the same in
  a browser.
- [`src/client/loader`](../src/client/loader): the loader, used by the boot screen and the web app.
- [`src/client/desktop/DesktopUpdateNotice.tsx`](../src/client/desktop/DesktopUpdateNotice.tsx):
  the notice for an update that is downloading or ready.

The server has two settings for it: `CLIENT_DIR`, the folder of the built web client, because
the desktop server's working directory is the person's data folder; and
`BROWSER_EXECUTABLE_PATH`, so the page reader drives a browser that is already installed.

## Run it

Node.js 24 or newer. From the repository root:

```bash
npm ci
npm --prefix desktop ci
npm run desktop
```

`npm run desktop` builds the web app and starts the shell on that build. It uses a profile of its
own (`FullDots Dev`), so it never opens the data of an installed copy.

To work on a screen with live reload, run the web app as usual and point the shell at it:

```bash
npm run dev
```

```bash
FULLDOTS_DESKTOP_URL=http://127.0.0.1:5173 npm --prefix desktop start
```

On Windows PowerShell, set the variable first: `$env:FULLDOTS_DESKTOP_URL = 'http://127.0.0.1:5173'`.

## Check it

```bash
npm test                       # unit tests, including tests/desktop-*.test.ts(x)
npm --prefix desktop run typecheck
npm --prefix desktop run package
npm --prefix desktop run test:e2e
```

`test:e2e` opens the real window with a throwaway profile and checks what only a window can show:
the workspace loads, the page has the bridge and no Node.js, the window follows the theme, other
sites open in the browser, quitting stops the server, and a server that cannot start says so.
Screenshots land in `desktop/out/e2e`.

## Build the installers

```bash
npm run desktop:make
```

This builds the web app, stages the server (`desktop/.stage/server`) and makes the installers for
the platform you are on, in `desktop/out/make`:

| Platform | Result                                                                     |
| -------- | -------------------------------------------------------------------------- |
| Windows  | `FullDots-x.y.z-Setup.exe` (Squirrel) and `FullDots-x.y.z.msi` (WiX)       |
| macOS    | `FullDots-x.y.z-<arch>.dmg`, and a `.zip` for the updater                  |
| Linux    | `.deb`. An `.rpm` too with `--targets=rpm`, where `rpm` is older than 4.20 |

The `.msi` needs the [WiX Toolset 3](https://github.com/wixtoolset/wix3/releases) (3.14), which the
release runner has. Without it, only `Setup.exe` is made. The `.msi` carries `Setup.exe` and runs
it (`resources/msi.wxs`), so both install the same app, which updates in the same way.

What the installers show (`assets/installer`) is drawn from the boot screen and committed. After
changing the loader, run `npm --prefix desktop run installer-art`.

The window of the `.dmg` has its picture there too, once with the help for the first start
(`dmg.png`) and once without it for a signed app (`dmg-signed.png`). Finder draws the icons and
their names over it, at the places in `dmg-window.json`. After changing that file or the penguins,
run `npm --prefix desktop run dmg-art`.

## One version, one release

There is one version number: `version` in the **root** `package.json`. The `version` in
`desktop/package.json` is a placeholder; the build stamps the root version into the app
(`forge.config.mts`), so the two can never drift.

To release a new version of FullDots, web and desktop together:

1. Set `version` in the root `package.json` and update `docs/CHANGELOG.md`.
2. Publish a GitHub release with the tag `v<version>`.

Publishing the release starts two workflows:

- [`release-images.yml`](../.github/workflows/release-images.yml) builds and pushes the Docker
  images that web deployments pull.
- [`release-desktop.yml`](../.github/workflows/release-desktop.yml) builds the installers on
  Windows, macOS and Linux and attaches them to the release.

Installed desktop apps then find the new release themselves:

- **Windows** downloads the release from GitHub in the background, goes on where it stopped when
  the line breaks or the app is closed, and shows "FullDots x.y.z is ready" with a Restart button.
- **macOS** does the same once the app is signed and notarised (see below), through
  [update.electronjs.org](https://github.com/electron/update.electronjs.org). Unsigned, it shows
  the notice with a link to the download instead.
- **Linux** shows the notice with a link to the download.

## Signing

Signing is optional and switched on by environment variables, so a contributor's build needs no
certificates. Set these as repository secrets for the release workflow:

| Secret                         | For                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `WINDOWS_CERTIFICATE`          | A code signing certificate (`.pfx`), base64-encoded.                                  |
| `WINDOWS_CERTIFICATE_PASSWORD` | Its password.                                                                         |
| `APPLE_CERTIFICATE`            | A Developer ID Application certificate with its private key (`.p12`), base64-encoded. |
| `APPLE_CERTIFICATE_PASSWORD`   | Its password.                                                                         |
| `APPLE_ID`                     | The Apple ID of a Developer Program member.                                           |
| `APPLE_APP_SPECIFIC_PASSWORD`  | An app-specific password for that Apple ID.                                           |
| `APPLE_TEAM_ID`                | The team to sign and notarise as.                                                     |

Without them, Windows shows a SmartScreen warning on first install, and macOS asks the person to
allow the app in System Settings. The macOS app is then signed with no identity (`codesign -s -`):
packaging breaks the signature Electron came with, and macOS refuses a downloaded app with a broken
one as damaged. The workflows check the signature after each build.

The five Apple secrets belong together: with some of them missing, the release stops and names them.

### The Apple certificate

You need a Mac and a membership in the [Apple Developer Program](https://developer.apple.com/programs/enroll/).
With an individual membership, your legal name is part of the signature, and anyone can read it there.

1. Open **Keychain Access** and choose **Keychain Access → Certificate Assistant → Request a
   Certificate From a Certificate Authority**. Enter your email address, choose **Saved to disk**,
   and save the file.
2. On [Certificates](https://developer.apple.com/account/resources/certificates/list), choose **+**,
   then **Developer ID Application** and the **G2 Sub-CA**. Upload the file from step 1, download
   the certificate and open it.
3. In Keychain Access, under **My Certificates**, right-click **Developer ID Application**, export
   it as `.p12`, and give it a password. The entry must hold a private key.
4. Copy it as text: `base64 -i certificate.p12 | pbcopy`. This is `APPLE_CERTIFICATE`, and the
   password from step 3 is `APPLE_CERTIFICATE_PASSWORD`.
5. On [account.apple.com](https://account.apple.com), under **Sign-In and Security → App-Specific
   Passwords**, make `APPLE_APP_SPECIFIC_PASSWORD`. `APPLE_TEAM_ID` is in the
   [membership details](https://developer.apple.com/account#MembershipDetailsCard).
6. Save the five values in the repository under **Settings → Secrets and variables → Actions**.
   Then delete the `.p12`, or keep it where you keep your passwords.

The certificate is valid for one year. Before it ends, repeat steps 1 to 4 and replace the first two
values, or the next release has no Mac files. Do not revoke the old one: macOS then no longer opens
the copies that were signed with it. A new password for your Apple Account also ends the
app-specific password, so make a new one then.

To try them without a release, run **Release desktop** by hand with the newest tag and **attach**
switched off. The files are then kept with that run. Apple can take much longer for the first app of
a new team, so do this some days before a release.

An installed copy that is not signed cannot update itself to a signed one. Its people download the
first signed release once.

## Icons

`assets/icons` is drawn from `docs/brand/fulldots-mark.svg` and committed. After changing the
mark, run `npm --prefix desktop run icons`.
