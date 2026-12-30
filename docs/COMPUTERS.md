# A computer for each Dot

[Read this on the website](https://fulldots.asemahmed.com/docs/computers/)

FullDots connects each specialist to its own container through [OpenBot](https://github.com/CopilotKit/OpenBot)'s computer service and supervisor. A Dot's ID determines its computer and persistent volumes. Files and browser profiles survive stop/start; they are separate from Spaces pages and conversation history.

The app exposes selected computer tools to the same Dot agent used by web chat, scheduled work, and voice's compute delegation. Browser, workspace-file, and shell permissions are saved per Dot and checked by the server. They start disabled. A Dot with [Full access](APPROVALS.md#full-access) may use all three without them, and the full desktop when you chose that kind of computer for it. No action falls back to your host's shell or files when the computer service is unavailable.

To run the computers on a Linux server you own while FullDots stays on this machine, see [Dot computers on your own server](REMOTE-COMPUTERS.md): only the computers move, over ssh.

## Set up from the app

When FullDots runs on your own computer (`HOST` is loopback and the app is not in a container), a Dot's Computer panel shows **Set up with Docker** whenever computers are not set up. It replaces the commands below with buttons:

1. **Check Docker** runs `docker --version` and `docker info` and tells you whether Docker is missing, stopped or running.
2. **Install Docker Desktop** (`winget` on Windows, `brew` on macOS) or **Start Docker** opens Docker Desktop and waits until it answers.
3. **Create Dot computers** confirms Docker is running, builds the images and starts the supervisor. Only once that works does it add the `COMPUTER_*` values and two new random secrets to `.env`, keeping values you already set, and hand them to the running server, so no restart is needed. The secrets reach Docker Compose through the environment, never in a command line. With `npm run dev`, the server restarts when `.env` changes, which is why it is written last.

**Let a Dot do it.** On the same local install, a Dot whose computer is unavailable can offer to set it up itself with the `docker_setup` tool. Each step appears in the chat as an approval card that lists the exact commands, and nothing runs until you approve it, whatever the Dot's approval mode. The Dot reports each result in a sentence and never shows terminal output; a long build keeps running, and the Dot checks back with `docker_status`.

Every step in the Computer panel first shows the exact commands and runs them only after you choose **Allow and run**. Command output stays hidden; if a step fails, **Technical details** shows what Docker reported. The server runs a fixed list per step, with no shell, and refuses a request whose approved commands differ from that list. On Linux the app only checks Docker and creates the computers; install and start Docker with your system's tools. Set `DOCKER_SETUP=off` to remove the buttons.

## Start services for local development

Use a working Docker Engine with Compose v2 and BuildKit support for additional build contexts. Keep the application on Node.js 24 as described in [Setup](SETUP.md). Add two different random secrets of at least 24 characters to `.env` and set:

```dotenv
COMPUTER_SUPERVISOR_URL=http://127.0.0.1:4312
COMPUTER_SUPERVISOR_TOKEN=REPLACE_WITH_A_RANDOM_SECRET
COMPUTER_TOKEN=REPLACE_WITH_A_DIFFERENT_RANDOM_SECRET
COMPUTER_NAMESPACE=opendots
```

Do not use the placeholder values. The supervisor token authorizes lifecycle requests. The computer token is a master used to derive a different credential for each Dot; the master stays in the application and supervisor.

Build both images before starting the supervisor. Run the commands on this page in the repository root:

```sh
docker compose --project-directory . -f deployment/computers/compose.yml build computer-image computer-supervisor
docker compose --project-directory . -f deployment/computers/compose.yml up -d computer-supervisor
npm run dev
```

The computer-image service is a build target, not a shared computer to run. The supervisor creates a container when you start a Dot's computer. In this local arrangement, each computer publishes a dynamic loopback port for the app to reach. Port 4312 is the loopback supervisor endpoint. The local control network uses a normal bridge so Docker can publish that port. The container-app overlay makes the control network internal and removes the host port; the app then connects through service DNS.

Open a Dot's **Computer** panel, enable computer access and the capabilities you want, then choose **Start**. Check its status, navigate to a page, and refresh its screen. Only grant shell access when that Dot needs to run commands.

## Run the application in containers

Configure the existing `OWNER_TOKEN` and `BROWSER_SECRET` as well as the computer secrets. Use the overlay that connects the app to the supervisor and computer network:

```sh
docker compose -f compose.yml -f deployment/computers/compose.yml -f deployment/computers/compose.app.yml build computer-image computer-supervisor app browser
docker compose -f compose.yml -f deployment/computers/compose.yml -f deployment/computers/compose.app.yml up -d app browser computer-supervisor
```

Here, the app addresses computers by their container names. Computers have no published host ports. The supervisor lives on a separate control network, and only the supervisor mounts the Docker socket. Neither the web app nor a Dot's computer receives that socket. Changing the namespace changes which containers and volumes are selected; keep it stable and unique for each deployment.

## Full desktop

Each Dot can use **Browser** (the default) or **Full desktop**. Full desktop adds an XFCE Linux desktop, a terminal and a text editor inside that Dot's computer. It does not control your own desktop. Browser computers keep their smaller image.

Build the desktop image before selecting it. The in-app Docker setup builds the browser computer; build the extra desktop image locally with:

```sh
docker compose --project-directory . -f deployment/computers/compose.yml --profile build-computers build computer-image computer-desktop-image computer-supervisor
docker compose --project-directory . -f deployment/computers/compose.yml up -d computer-supervisor
```

For an app in Compose, use the same three Compose files as above. For Dokploy, build `computer-desktop-image` in the `computers` profile. Builds use reviewed OpenBot commit `b6932d31a8d6e7896c15139dfc27a6c6911deb27`. `COMPUTER_DESKTOP_IMAGE` defaults to the locally built tag `opendots-computer-desktop:b6932d3-desk1`; no registry account is needed.

1. Open **Settings → Models**, open the provider and enable **Images** for the exact model the Dot uses. For a model missing from the list, enter its ID and save its image setting. Only enable this for a model that accepts images. The setting starts off; FullDots does not guess from the name.
2. Stop the Dot's computer. In its computer settings, choose **Full desktop** under **Computer kind**, enable computer access and turn on **Full desktop** permission. Changing kind while the computer runs is refused.
3. Start the computer. Its panel shows the whole desktop. **Take control**, keyboard input and **Replay** work as before. Browser actions remain available when **Browser** permission is on.

The Dot uses `desktop_screenshot`, `desktop_click`, `desktop_drag`, `desktop_type`, `desktop_key` and `desktop_scroll`. Screenshots are 1280×800 pixels at scale 1: coordinates refer directly to that image, from `(0, 0)` to `(1279, 799)`. One FFmpeg process captures the display at two frames per second. Double clicks, dragging, key combinations and Unicode paste use native desktop input.

Full desktop includes a terminal. The Dot can run commands through it as the desktop user, even with Terminal (shell) off; desktop key presses and typed text still go through your approval rules.

Desktop input goes through the approval gate. Its target cannot be identified as a page element, so it is treated as sensitive; rules for risky clicks also apply. **Desktop typing always asks unless you chose Never ask or Full access for the Dot**, even if a rule otherwise allows it. With those two choices, clicks on the desktop do not ask either, unless you set the rule **Risky clicks** to **Ask me first**. FullDots cannot tell whether a desktop field is a password field. While an approval waits, the app shows the exact proposed text and its character count, up to the first 2,000 characters, with control characters escaped. That preview is removed when the approval is decided, expires or is consumed. Chat channels show only the count and an instruction to open FullDots; typed text stays hidden in audit records, replay and finished approval details. Unknown desktop actions are refused.

Only the newest desktop screenshot is supplied to the model, as image input for the current turn. It is not saved in tool-result text or sent again in later turns. Captures are refused while you hold or request control. If control changes during capture or before the provider request, the image is discarded. After handback the Dot takes a new screenshot before continuing. The live view still shows your screen while you work; replay pictures are retained according to the replay switch.

The desktop defaults to **4 GiB** of memory; Browser defaults to **2 GiB**. Leave `COMPUTER_MEMORY_BYTES` blank for these defaults. An explicit value overrides both kinds, and `COMPUTER_CPUS` still applies. The tested amd64 image was about **1.85 GB**, with about **249 MiB** used by a fresh idle desktop after restart. Chromium, watching the screen and other apps use more. These are measurements from one local run. **Arm64 was not tried.**

XFCE, Chromium and GUI apps run as UID 1001. The supervisor starts the worker and restores it after a container restart. The trusted API and coding bridge keep their credentials separate from it. `/profiles/.coding` remains private, and the managed coding policies are unchanged. Only the existing API port listens; no VNC, noVNC or X TCP server is added.

Workspace files and coding sign-ins survive changing kind. The desktop has a separate browser profile, so expect to sign into websites again when changing from Browser. Startup grants both computer users access to older root-owned workspace files without following symlinks. Private files an app creates with restrictive permissions keep those permissions. Paste uses the desktop clipboard; text remains there until replaced or the session ends. Do not paste secrets the Dot should not know. The image includes a terminal and Mousepad; build a custom image for other apps. Models can misread screens or click the wrong place: inspect outcomes and use takeover when needed.

## Use the computer

- **Browser:** navigate and inspect the current page, including screenshots and element snapshots. Browser profiles keep cookies and logins across container restarts. The panel shows the screen live, as Chrome draws it, instead of refreshing a picture. Only one panel at a time can watch a Dot's screen; opening it elsewhere stops it here until you choose **Watch here**. If the live connection cannot be made, the panel falls back to a snapshot every few seconds and offers **Retry live view**.
- **How a Dot drives the browser:** every browser action (open a page, click, type, choose an option, press a key, scroll) returns a fresh list of the page's interactive elements, up to 150, so a Dot acts on what it was just given instead of asking for a new snapshot after each step. `computer_search` searches the web in the Dot's browser (dismissing cookie banners on the search host and rotating across `WEB_SEARCH_ENGINE` on a soft bot block) and returns a compact list of `{title, url, snippet, ref}` results with `snapshotId`, so the Dot can open a result with `computer_click` or `computer_navigate` without reading a full search page dump. `computer_select` chooses an option in a native or custom dropdown by opening it, clicking the matching option, and falling back to typing the text. OpenBot has no select call, so this is built from clicks, typing and keys; it never presses Enter in a plain text field and stops pressing keys once an option has been clicked. If the computer refuses an action because control was just handed back, the Dot refreshes the page and goes on (navigation, keys, scrolling) or is shown the new page before repeating a click or typing. If you hold control, or a site shows a captcha, the Dot is told to stop and wait for you; it never works around either. Screenshots are not sent to the model: it receives only the address and size, and reads the page through its text and elements. The live view in the panel is how you see the screen.
- **Beside the chat:** while a Dot uses its browser or desktop, a small live window stands at the right of the chat, or above it when there is little room. It shows the address, the current step and **Take over**, and closes by itself a few seconds after the work ends. It only watches and never starts a computer. Close it with ✕; **View live** on the chat's computer steps brings it back while the Dot works, and opens the computer page otherwise. A teammate's screen shows the same way.
- **Take control:** pause agent input while you click, type, scroll, paste, or press keys directly on the live screen. Click the screen first so it receives the keyboard; Shift+Esc leaves it. Release control when done. The agent must obtain a fresh snapshot before resuming element actions.
- **Files:** go through the folders of the Dot's workspace, open a text file, change it and save it, or make a new one. A file too long to load whole opens read-only. Paths must stay relative to that workspace. These files are not automatically added to Spaces pages.
- **Terminal:** run a bounded command inside that Dot's container when shell access is enabled. Enter runs it, Shift+Enter adds a line, and the output stays until you leave the page. Execution does not run on the FullDots host.
- **Activity:** inspect action names, who requested them, and success/failure. The audit record deliberately excludes typed values, file contents, and full commands.
- **Replay:** the panel's **Replay** tab steps through the browser steps of the open conversation: the address and title, what the Dot did, whether it worked, and a small picture of the screen after the step. Use the slider with the arrow keys, Page Up/Down, Home and End, pick a request or the whole conversation, and choose **Jump to live** to return. Steps come from the chat itself, so the tab works without pictures. Pictures are kept per Dot while **Keep a replay** is on in the computer settings (on by default whenever Browser is on): after each page-changing step (open, click, type, choose, key, scroll) the app takes a screenshot inside that same action, so Activity still shows one entry, shrinks it to a JPEG at most 1024 pixels wide, and stores it in the database. When you are watching the live screen, the latest frame is reused instead. Each Dot keeps the newest `COMPUTER_REPLAY_FRAMES` steps (300 by default; 0 keeps none); a conversation's pictures are deleted with it. Pictures show whatever was on the screen, so turn the switch off for a Dot whose pages you do not want stored.
- **Take over from the chat:** when a Dot asks for your help, its card in the chat offers **Take over here**, which opens the computer and takes control in one click. While you hold control, a banner across the panel says the Dot is paused and sees nothing you type, shows why it asked, and offers **Hand back**.

The browser runs headed on a virtual display inside the container (`COMPUTER_BROWSER_MODE=headed`, the default). Search engines and many sites show a captcha far more often to a headless browser, which announces itself as `HeadlessChrome`. Set `COMPUTER_BROWSER_MODE=headless` only if you need to save a little memory. The supervisor replaces a computer only when its image or token changes, so a computer created before you change the mode keeps its old one: stop it, remove its container (`docker rm -f opendots-computer-<dot id>`, which keeps the named profile and workspace volumes), and start it again from the Computer panel.

**CPU limit.** Each computer may use at most `COMPUTER_CPUS` CPUs (default `2`), alongside its memory limit (2 GiB for Browser, 4 GiB for Full desktop, or the explicit `COMPUTER_MEMORY_BYTES` value) and a cap on processes. Use a decimal number from 0.01 to 64, for example `0.5` or `1.5`; `0` means no limit. The supervisor refuses to start on any other value and says why. If the value is higher than the number of CPUs Docker's host has, each computer gets the host's count instead and the supervisor logs a warning. The limit is set by the supervisor image, so rebuild it once to pick the feature up (`docker compose ... build computer-supervisor`). As with the browser mode, the supervisor replaces a computer only when its image or token changes, so a computer created before you set or change `COMPUTER_CPUS` keeps its old limit: stop it, remove its container (`docker rm -f opendots-computer-<dot id>`, which keeps the named profile and workspace volumes), and start it again from the Computer panel. To check a running computer, run `docker inspect --format '{{.HostConfig.NanoCpus}}' opendots-computer-<dot id>`; it prints billionths of a CPU (`2000000000` for 2), or `0` for no limit.

Stop retains files and browser profiles. The app does not expose a destructive reset action. Stopping the supervisor does not stop its dynamically created computers; stop each Dot's computer first if you want them all offline. Compose does not own those dynamically created containers or volumes. Do not delete named workspace/profile volumes as routine cleanup.

The live screen is a WebSocket from your browser to FullDots, which relays it to the computer; the computer's own address and credential never reach the browser. It uses a one-time ticket obtained through the authenticated API, so the owner token is never placed in a URL. Behind a reverse proxy, allow WebSocket upgrades for `/api/dots/*/computer/stream` and set `APP_ORIGIN`. Revoking Browser access closes an open live screen within a second.

Revoking a capability cancels the application's active request and prevents subsequent actions. Cancellation cannot undo completed side effects, and an upstream browser operation may finish after the request is cancelled. Stop the computer when you need to end all activity in its container. Activity retains the latest 1,000 completed records per Dot, plus pending requests.

The template uses standard Docker container isolation; containers share the host kernel. Shell access permits programs and network access inside the container and can read that Dot's own browser profile. Run this on infrastructure appropriate for that trust level. `COMPUTER_RUNTIME=runsc` can select an already-installed gVisor runtime; the template does not install it or claim stronger isolation by default. It does not configure a restrictive network-egress policy.

### What a deleted Dot leaves

Deleting a Dot stops its computer and keeps two Docker volumes, also when the Dot is gone for good: one with its files, and one with its browser, where it can still be signed in to websites. To end a sign-in without Docker, sign out on the website while the Dot is still there. FullDots does not delete the volumes. To delete them yourself, on the machine where the computer ran:

1. Run `docker volume ls`. The volumes are named `opendots-workspace-<dot id>` and `opendots-profile-<dot id>`. Leave those of the Dots you still have.
2. Remove the stopped computer with `docker rm -f opendots-computer-<dot id>`.
3. Remove both volumes with `docker volume rm opendots-workspace-<dot id> opendots-profile-<dot id>`. Nothing brings them back.

## Coding agents

Turn on **Coding agents** in a Dot's settings, under **What it may use**, save, and start its computer. The switch is off by default for every Dot; one with [Full access](APPROVALS.md#full-access) can use coding agents without it. An enabled Dot with a running computer can use `delegate_to_coding_agent` to give a coding task to Claude Code or Codex in that computer's `/workspace`. Progress appears in a separate Coding worker card, buffered to at most one update per second plus the final result. It does not add assistant-message bubbles. The worker never runs on the FullDots host. This switch grants coding access separately from the Browser, Files and Terminal switches; the computer itself must remain enabled.

Rebuild the computer image and supervisor using the setup commands above before enabling this feature. The new computer image tag ends in `-acp5`. On the next start, the supervisor replaces an older computer image while retaining its workspace and browser-profile volumes. This ends active work, so coordinate the upgrade first. The bridge shares the existing authenticated computer API port and private network; there is no new service or port to publish.

The first task downloads a pinned adapter inside the computer, using npm's registry, into `/profiles/.coding/adapters/claude-0.95.0`. Allow up to three minutes for installation. Installation uses the reviewed lockfile, `--ignore-scripts` and `NPM_CONFIG_USERCONFIG=/dev/null`, with a working directory outside the project. The base computer image contains only the small bridge, managed policy and adapter manifests, with no coding-worker binaries. The tested Linux installation used about **353 MiB per computer**, plus caches and sign-in state in the profiles volume. Project files stay in the workspace volume. Both volumes survive stop/start. Unused computers do not download the adapter.

The cache and sign-in home are outside the Files API root, so ordinary file tools cannot replace the adapter, plant its user settings or read its sign-in file. The bridge checks real paths, including symlinks, before starting the adapter and refuses any cache or home resolving inside the workspace. For computers used with the earlier review image, startup moves the old `/workspace/.coding-home` into a private `legacy-home-*` quarantine under `/profiles/.coding` before starting the Files API. Sign in again into the new home; the old home and workspace adapter cache are never used to launch a worker.

### Choose Claude Code or Codex

With Coding agents on, a **Coding agent** list stands below the switch. Pick **Claude Code** or **Codex** and save. New and existing Dots use Claude Code until you change it. A change applies to the next task, not to one that is running. Each agent has its own sign-in, cache and usage limits, so you can switch back without signing in again.

Codex is installed on demand the same way, at the pinned version 2.2.2, into `/profiles/.coding/adapters/codex-2.2.2`. It adds about **430 MB** to that computer's profiles volume the first time it runs, next to the cache of any other agent you have used. Allow up to three minutes for the first task. Its settings and sign-in live in `/profiles/.coding/home/.codex`, outside the Files root. Codex needs the rebuilt computer image too; an older image tells you so instead of starting Claude Code.

Codex starts in its **Read-only** preset, which asks before editing files or leaving its sandbox. Each request becomes an owner approval, like Claude Code's. The app never selects Codex's Workspace access, Auto review or Full access presets, refuses approval choices that switch preset or implement a plan, and stops a worker that reports any other preset. If Codex does not list Read-only, the task stops before anything is sent. Read-only refuses reads of `/profiles/.coding`, including the sign-in file under `/profiles/.coding/home/.codex`. The image installs that rule at `/etc/codex/requirements.toml` (`permissions.filesystem.deny_read` set to that directory), owned by root with mode 0444. The bridge checks the file before launch and will not start Codex if it is missing or changed. The rule names the directory itself. A glob deny of `/proc` makes Codex's Linux sandbox refuse every command, including reads of ordinary files. `/proc` is left out because the sandbox already runs in its own process namespace, where the first process is the sandbox. Codex itself can still read its sign-in file when it starts; sandboxed file reads and shell commands cannot. It cannot change files without your approval.

### Sign in inside the computer

Without an existing sign-in, the chat asks you to **Sign in to Claude Code in this Dot's computer** (or **Sign in to Codex**) through the usual owner hand-off. Sign in yourself; never paste a password, API key or verification code into the chat or FullDots environment settings. The app does not collect or forward coding-agent credentials.

After the first task has installed the adapter, open an owner terminal inside that computer. Replace the container name with your namespace and Dot ID:

```sh
docker exec -it \
  -e HOME=/profiles/.coding/home \
  -e CLAUDE_CONFIG_DIR=/profiles/.coding/home/.claude \
  opendots-computer-<dot-id> bash
```

Inside the container, find its platform-specific bundled executable and start sign-in:

```sh
coding_cli=$(find /profiles/.coding/adapters/claude-0.95.0/node_modules \
  -path '*/@anthropic-ai/claude-agent-sdk-*/claude' -type f -print -quit)
"$coding_cli" auth login
```

Complete the sign-in flow yourself. Sign-in state stays in `/profiles/.coding/home`, inside that Dot's profiles volume and outside its Files API root. Exit the terminal and hand the computer back in FullDots. The existing Take control and Hand back controls require Browser access; enable it temporarily if needed to finish the hand-off. Access to the coding service and its usage limits are separate from the Dot's configured model provider.

For Codex, open the same owner terminal with `-e HOME=/profiles/.coding/home -e CODEX_HOME=/profiles/.coding/home/.codex`, then sign in with either method it offers:

```sh
codex_acp=/profiles/.coding/adapters/codex-2.2.2/node_modules/@agentclientprotocol/codex-acp/dist/index.js
node "$codex_acp" cli login                    # ChatGPT account
node "$codex_acp" cli login --with-api-key     # API key, read from standard input
```

Type the API key into the terminal yourself. FullDots never stores or forwards it. Without a sign-in, Codex refuses to start a session, and the chat shows the hand-off.

### Approvals and stopping

The worker starts in `default` (manual) mode for Claude Code and in `read-only` for Codex. Every ACP permission request becomes an owner approval displaying the requested action and paths. Approving permits that request once; always-allow, rest-of-turn and mode-changing choices are refused, including plan exits into auto mode. A worker reporting a mode other than `default` is cancelled and closed. Requests time out after two minutes, or earlier if the turn ends or the stored approval expires, and are denied by default. These requests still ask when you chose **Never ask** for the Dot. With [Full access](APPROVALS.md#full-access), a command, or an edit inside `/workspace`, goes through once without a card when the Dot could do the same itself without asking. Every other request still shows the card.

The image supplies a root-owned, read-only `/etc/claude-code/managed-settings.json`. It disables bypass and auto modes, permits only managed permission rules and managed/adapter SDK hooks, and requires confirmation for shell commands and edits. Project/user settings are excluded from both the adapter's settings manager and its SDK session. The bridge verifies the installed policy before launch, and a pinned-loader patch refuses installation if the adapter's settings-loading code changes. The [adapter verification note](../deployment/computers/acp-bridge/README.md) explains what was checked for version 0.95.0. These controls do not add an operating-system sandbox or an egress filter; an owner-approved shell command still has the computer's normal privileges.

Pausing the Dot, stopping its turn or computer, disabling Coding agents or computer access, or taking control cancels active coding work and closes the adapter process. Policy checks run at least once a second while it is active. Completed edits are retained; cancellation cannot undo them. Each task is bounded to ten minutes and reports a timeout separately from cancellation; it may end sooner under the normal Dot turn limit. A second simultaneous task returns “A coding task is already running for this Dot.” Installation failures report the bridge's safe reason. Review the workspace before retrying an interrupted task. Session identifiers and status are stored in SQLite; application restarts mark unfinished sessions interrupted rather than automatically repeating their work.

Adapter upgrades require a reviewed version change and lockfile update in `deployment/computers/acp-bridge/adapter`, review of the settings-loader patch, a matching version/cache entry in the bridge, and rebuilding the computer image with a new tag. They install into a new versioned cache on first use and retain the protected sign-in directory. When only the lockfile changes, rebuild the computer image under the same tag: each computer is replaced on its next start and installs its coding agent again with the next coding task. Do not delete either named volume to upgrade. Codex has its own folder, `adapter-codex`, and its own lockfile and cache. Support for other coding workers is not included in this release.

## Verify and troubleshoot

A computer does not start? [Problems and fixes](PROBLEMS.md#dot-computers) says what to check. This section is for testing a setup.

Create two Dots and enable the capabilities being tested. Write a file in the first computer, then verify that the second cannot list it. Stop/start the first and verify the file persists. Test a browser session across a restart, takeover and handback, disabled permissions, and pause behavior. Confirm that computer tools fail clearly if the service is unavailable.

A configured endpoint is not evidence that Docker successfully provisioned a computer. An unavailable status can mean the Docker daemon is down, the image was not built, credentials differ, or the app cannot reach the returned computer address. Use the local arrangement for a host-run app and the app overlay for a container-run app. Do not substitute an arbitrary returned service URL or expose the computer API directly to the internet.

The source revision and the narrow per-Dot credential patch are documented in [deployment/computers](../deployment/computers/README.md). On a master-token or image change, the supervisor replaces owned computer containers on their next ensure request, retaining their profile and workspace volumes. This ends any in-flight activity; coordinate updates with active work.

Automated tests use controlled service fixtures for policy, request, and lifecycle behavior. Live Docker, model, and voice checks must be recorded separately from those tests.
