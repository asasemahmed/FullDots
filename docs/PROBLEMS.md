# Problems and fixes

[Read this on the website](https://fulldots.asemahmed.com/docs/problems/)

Look for the words you see on the screen. Under each one stands why it happens and what to do.

Nothing here fits? Look in [the logs](#find-the-logs), then [report it](#report-a-problem).

## Install and update

### Windows protected your PC

**Why.** Windows shows this for every program that is not signed yet. FullDots is not signed yet.

**What to do.** Check that the file comes from [fulldots.asemahmed.com](https://fulldots.asemahmed.com) or from the [releases on GitHub](https://github.com/asasemahmed/FullDots/releases/latest). Then choose **More info** and **Run anyway**.

### macOS does not open FullDots

**Why.** macOS stops apps that Apple has not checked. FullDots is not signed for macOS yet.

**What to do.**

1. Drag FullDots into **Applications** and open it there once. In the notice, choose **Done**, not **Move to Bin** (or **Move to Trash**).
2. Open **System Settings → Privacy & Security**.
3. Scroll down to the line about FullDots and choose **Open Anyway**. The line is there for about an hour after step 1.
4. Choose **Open Anyway** again and enter the password of your Mac.

You do this once for each version that you download.

### Downloading an update: 100%

The notice stays there and nothing happens.

**Why.** On Windows the new version is already installed, but the old one is still running. Closing the window does not end it: FullDots goes on in the tray.

**What to do.** Right-click the FullDots icon in the tray, choose **Quit FullDots**, and open FullDots again. **Settings → About** shows the version. From 2.9.2 on, **Settings → App and updates** tells you this itself.

Still the old version? Download the installer again and run it. Your data stays, because it is in [a folder of its own](DESKTOP.md#your-data).

### The old version shows after an update

**Why.** Up to version 2.9.1 the window, or your browser, could keep the page of the version before.

**What to do.** In the desktop app, quit FullDots and open it again. In a browser, reload the page with Ctrl+Shift+R (Cmd+Shift+R on a Mac). On a server, check first that the update was really made: [Update and back up](guides/update-and-back-up.md).

## Start

### FullDots does not start

**In the desktop app** the window shows what went wrong, with **Try again**, **Open logs** and **Open data folder**. A common cause is a setting in `.env` that the server refuses. The log names it.

**On a server** see [The container stops right after the start](#the-container-stops-right-after-the-start).

**From source** the reason stands in the terminal. `npm run doctor` checks the setup.

### Find the logs

| How you run FullDots | Where the log is                                          |
| -------------------- | --------------------------------------------------------- |
| Windows              | `%APPDATA%\FullDots\logs\desktop.log`                     |
| macOS                | `~/Library/Application Support/FullDots/logs/desktop.log` |
| Linux                | `~/.config/FullDots/logs/desktop.log`                     |
| Docker               | `docker compose logs app`                                 |
| Dokploy              | The **Logs** tab of the application                       |
| From source          | The terminal in which FullDots runs                       |

On macOS, **File → Open Logs** opens the folder. On Windows and Linux, choose **Open Data Folder** in the tray menu, or **Settings → Data → Open**, and go up one level: `logs` is beside `workspace`. When the file passes 2 MB, the next start renames it to `desktop.log.old`.

Read a log before you share it, and remove what is private.

### Check your data

Open the data folder: in the desktop app with **Settings → Data → Open**. On macOS it is also under **File**, on Windows and Linux in the tray menu. The folder `data` holds `opendots.sqlite`, the database, and usually `connector.key`, the key to your saved model keys and sign-ins. Keep the two together.

### Start again with an empty workspace

1. Quit FullDots from the tray menu (**FullDots → Quit** on macOS). Closing the window can leave it running.
2. Rename the folder `data` to `data-old`.
3. Open FullDots. It makes a new, empty one.

To go back, quit and restore the old name. Do not delete the old folder until you are sure: it holds your chats, pages, files and saved keys.

## Models

These messages stand in **Settings → Models** or in the chat.

| Message                                                                                                                   | What to do                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `No model is configured. Add a provider in Settings → Models or set OPENAI_API_KEY.`                                      | Add a provider in **Settings → Models**. Or set `OPENAI_API_KEY` and `OPENAI_MODEL` in `.env`, then restart.              |
| `No model is configured. Set OPENAI_MODEL or choose a default model in Settings → Models.`                                | Set `OPENAI_MODEL` in `.env`, or choose a default model in **Settings → Models**.                                         |
| `No model is selected for “NAME”. Pick a model for this Dot or set a default in Settings → Models.`                       | Open the Dot's settings and pick a model. Or set a default for that provider.                                             |
| `The provider “NAME” is disabled. Enable it in Settings → Models or pick another model for this Dot.`                     | Turn the provider on in **Settings → Models**, or pick a model from another provider for the Dot.                         |
| `The provider “NAME” has no API key.`                                                                                     | Paste a key, or set the `.env` variable the provider names and restart the server.                                        |
| `The stored API key could not be decrypted. Enter it again.`                                                              | The encryption key has changed or is missing, or the saved value is damaged. Enter the key again.                         |
| `Could not connect to HOST. Is NAME running?`                                                                             | Start the local program, such as Ollama or LM Studio. Check the port in the base URL.                                     |
| `The provider did not answer within 15 seconds.`                                                                          | The provider is slow or unreachable. Check your connection and test again.                                                |
| `HTTP 401` or `HTTP 403`                                                                                                  | The key was rejected. Check the key, or the workspace ID for Anthropic.                                                   |
| `HTTP 404`                                                                                                                | The base URL is probably wrong. Check the path, such as the `/v1` at the end.                                             |
| `HTTP 429`                                                                                                                | The provider is rate-limiting you or your quota is used up. Wait, or check the provider's usage page.                     |
| `The provider returned a model list in an unknown format.`                                                                | The list cannot be read. Type the model id with **Use a custom model id**. Chat may still work.                           |
| `The provider returned a response that is not JSON.`                                                                      | The base URL points to something other than an API, such as a web page. Check the address.                                |
| `Wait a moment before testing this provider again.`                                                                       | Tests are limited to one every two seconds for each provider.                                                             |
| `The base URL must start with https:// (or http:// for localhost).`                                                       | Use `https://`. Only localhost may use `http://`.                                                                         |
| `The base URL must not point to a private network address.`                                                               | Use a public host name. Private addresses are allowed only for local providers, with `MODEL_PROVIDERS_ALLOW_LAN=true`.    |
| `NAME runs on this computer; use localhost. Set MODEL_PROVIDERS_ALLOW_LAN=true to allow another machine on your network.` | Use `localhost`, or allow your network as described in [Local providers](MODELS.md#local-providers).                      |
| `Refused request to ORIGIN: NAME is limited to localhost (set MODEL_PROVIDERS_ALLOW_LAN=true to allow your network)`      | A local provider points at another machine while the setting is off. Use `localhost`, or turn the setting on and restart. |
| `A provider with that name already exists.`                                                                               | Give the provider a different name. Names are not case-sensitive.                                                         |
| `NAME is still in use by DOTS, default model. Switch them to another provider first.`                                     | Move those Dots, or the default model, to another provider. Then delete.                                                  |
| `NAME is still needed by DOTS in Settings under Deleted Dots.`                                                            | Choose **Delete now** there, or **Restore** and pick another provider for that Dot. Then delete.                          |
| `The default provider comes from the server environment (.env). Edit it there.`                                           | Edit `OPENAI_*` in `.env` and restart the server.                                                                         |
| `The API key must be at least 8 characters.` or `The API key must not contain spaces.`                                    | Paste the whole key, without spaces.                                                                                      |
| `Use an environment variable name such as GROQ_API_KEY (capital letters, digits and underscores).`                        | Use capital letters, digits, and underscores only.                                                                        |
| `That model id has unsupported characters.`                                                                               | Use letters, digits, and `. : / @ + - _` only.                                                                            |
| `The model provider request failed. Check the server configuration and try again.`                                        | The server hit an unexpected error. Check the server output, then try again.                                              |

A line in the server log can say `The provider this Dot names no longer exists; it falls back to the default.` The Dot then uses the default model until you pick another provider for it. `Its fallback model cannot be used.` and `The provider of its fallback model no longer exists.` mean that the Dot works without a [second model](MODELS.md#a-second-model-for-outages) until you choose another one.

### The AI provider is overloaded right now

**Why.** The provider of the model is busy. FullDots already tried again a few times.

**What to do.** Send the message again in a minute, or pick another model. With a [second model for outages](MODELS.md#a-second-model-for-outages) the Dot switches by itself.

## Connectors

### The sign-in window does not open

**Why.** Your browser blocked the pop-up.

**What to do.** Choose **Open the sign-in page** on the page of the connector, or allow pop-ups for FullDots.

### You signed in, but the connector is still not connected

**Why.** The service sends you back to the address in `APP_ORIGIN`. When you opened FullDots at another address, the answer does not reach your window.

**What to do.** Open FullDots at exactly that address, or set `APP_ORIGIN` to the one you use and start FullDots again. Services accept only `https://` addresses, `http://localhost` and `http://127.0.0.1`, so an address such as `http://192.168…` does not work. See [Redirect address](CONNECTORS.md#redirect-address).

### A connector wants you to sign in again, or needs its key again

**Why.** The service ended the sign-in, or the key that encrypts it changed: `CONNECTOR_SECRET_KEY`, or the file `connector.key` beside the database. A pasted key is also asked for again after you change the address of the connector.

**What to do.** Press **Connect** once more, or paste the key again. After a move or a restore, put the old encryption key back first.

### "Redirect to … not followed"

**Why.** The server of the connector sends FullDots on to another address. FullDots does not follow, so that a key never goes to a server you did not choose.

**What to do.** If you trust the address in the message, enter it as the address of the connector. Often it is the same service with a newer address.

## Web search

### DuckDuckGo is blocking searches from this server's IP address

**Why.** DuckDuckGo often refuses the addresses of rented servers, and sometimes others. Waiting does not help.

**What to do.** Turn on [private search with SearXNG](SETUP.md#private-search-with-searxng). Or, when the Dot has [a computer](COMPUTERS.md) with a browser, let it search there with `WEB_SEARCH_PROVIDER=browser`.

### Could not reach SearXNG

**Why.** The search service is not running, or FullDots looks for it at the wrong address.

**What to do.** Check that `COMPOSE_PROFILES` in `.env` contains `search` and that `WEB_SEARCH_PROVIDER` is `searxng`. Then look at its log with `docker compose logs searxng`, or in Dokploy. The service has no public port, so test it from inside the app:

```sh
docker compose exec app node -e "fetch('http://searxng:8080/search?q=test&format=json').then((r) => r.text()).then((t) => console.log(t.slice(0, 200)))"
```

With HTTP 403 the JSON format is not turned on in SearXNG. With HTTP 429 its limiter is on.

### Searches keep ending at a captcha

**What to do.** Keep the browser of the computer visible (`COMPUTER_BROWSER_MODE=headed`, the default), leave Google out (`WEB_SEARCH_ENGINE=brave,startpage,bing,duckduckgo`), and start [SearXNG](SETUP.md#private-search-with-searxng) while `WEB_SEARCH_PROVIDER` stays `browser`. The browser is tried first, and SearXNG answers when it cannot.

## Dot computers

### A Dot's computer is unavailable

**Why.** FullDots cannot reach the service that runs the computers. Docker is not running, the image was not built, or the two passwords do not match.

**What to do** depends on how you run FullDots:

- **Desktop app or from source:** start Docker. Then open the computer page (the screen icon at the top right) and follow its steps. They check Docker, build the images and start the service.
- **Docker on a server:** check that `COMPUTER_SUPERVISOR_TOKEN` and `COMPUTER_TOKEN` are set in `.env`, that the image was built (`--profile build-computers`), and that the service may use `/var/run/docker.sock`. Its log says which one it is:

  ```sh
  docker compose -f compose.yml -f deployment/computers/compose.yml -f deployment/computers/compose.app.yml logs computer-supervisor
  ```

- **Dokploy:** check that `COMPOSE_PROFILES` contains `computers`, that both tokens are set, and that `computer-supervisor` is healthy.

### Computers fail while a second FullDots is running

**Why.** The desktop app moves to a free port when it has to, but the computer service always uses port 4312. Only one can run at a time.

**What to do.** Stop the service of the other one in its folder, then start it again from the computer page of the app:

```sh
docker compose --project-directory . -f deployment/computers/compose.yml stop computer-supervisor
```

### Computers on your own server

The computer page and **Check the server** name the first check that fails, in this order:

| Status                  | What it means                                                                                   | What to do                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Alias not set           | "Your server" is chosen but no alias is saved.                                                  | Type the alias in Settings → Computers.                                                                                          |
| ssh refused or host key | ssh could not log in: unknown or changed host key, key refused, alias not found, no answer.     | Run `ssh my-vps true` in a terminal and fix what it says.                                                                        |
| Docker not reachable    | Docker is missing or stopped, or the ssh user is not in the docker group.                       | `sudo usermod -aG docker $USER`, log in again; or start Docker.                                                                  |
| Images missing          | One of the three image tags is not on the server.                                               | Run **Build the images**.                                                                                                        |
| Supervisor not running  | The supervisor container is missing or stopped, or it is not the one FullDots starts.           | Run **Start the supervisor**; `ssh my-vps docker logs fulldots-computer-supervisor` shows why.                                   |
| Computer stopped        | This Dot's computer exists but is not running, or does not exist yet.                           | Press **Start**.                                                                                                                 |
| Computer unsafe         | The container publishes a port on a public address, runs another image, or lacks the hardening. | FullDots refuses it and never repairs it. [Remove it by hand](REMOTE-COMPUTERS.md#remove-a-computer-by-hand) and start it again. |
| Not ready               | The browser or desktop inside has not answered yet.                                             | Wait a moment; if it stays, Stop and Start the computer.                                                                         |

A turn that needs the computer fails with the same message when the server cannot be reached. It never uses the Docker of this machine instead.

To check by hand, go in the order the app does:

1. **The alias works:** `ssh my-vps true` returns without a question. A password question means that the key or agent is not set up. A question about the host key means that [step 2](REMOTE-COMPUTERS.md#2-check-the-host-key-yourself-once) was not done.
2. **Docker answers:** `ssh my-vps docker info`. "permission denied ... docker.sock" means that the user is not in the docker group. Add it, then log out and in again.
3. **The images are there:** `ssh my-vps docker images` lists `opendots-supervisor:b6932d3-desktop1`, `opendots-computer:b6932d3-acp5` and `opendots-computer-desktop:b6932d3-desk1`.
4. **The supervisor runs:** `ssh my-vps docker ps` shows `fulldots-computer-supervisor` with `127.0.0.1:4312->4300/tcp`.
5. **Nothing public is listening:** `ssh my-vps ss -ltn` shows only ssh on a public address.
6. **The computer:** `ssh my-vps docker ps -a --filter label=openbot.supervisor=true` shows each Dot's computer with a `127.0.0.1:` port.

If FullDots says that your alias forwards ports (`LocalForward`, `RemoteForward`, `DynamicForward`), add a second `Host` without them for FullDots. If it says that ssh could not start, install OpenSSH or set `COMPUTER_SSH_COMMAND` to the ssh program.

## Work in the background

### A Dot stopped in the middle

**Why.** It waits for you: for an approval, an answer, or your turn on its computer. Planned work in the same chat waits too, except when all that waits is a change in FullDots, such as a new routine.

**What to do.** Open the **Inbox**. Everything that waits for you is there. See [Approvals and the Inbox](guides/approve-and-inbox.md).

### A flow did not run

- **FullDots was off, or the Dot was paused.** The flow runs once as soon as it can and is then back on its schedule. In the desktop app, **Settings → App and updates** can keep the computer awake.
- **The run before was still going.** That time is skipped.
- **It shows Interrupted.** A run was cut off, for example by a restart. Some of its work may be done already, so FullDots does not repeat that run. A flow with a schedule goes on at its next time. To do the run again, look at what is done, then choose **Retry after review**.
- **Its chat waits for you.** Open the **Inbox** and answer what is there.
- **It switched itself off.** That happens after ten failed runs in a row. Read the reason in **Flows**, fix it, and choose **Retry task**.

## On a server

### The container stops right after the start

Look at the log:

```sh
docker compose logs app
```

With `Set a 24+ character OWNER_TOKEN in .env`, set `OWNER_TOKEN` to at least 24 random characters. If you use the page reader (`--profile browser`), set `BROWSER_SECRET` too. Docker does not complain when it is missing, but FullDots and the page reader need the same value.

**Dokploy** stops the deploy at once with "Set OWNER_TOKEN…" (or `APP_ORIGIN`, `BROWSER_SECRET`) when the variable is missing in the **Environment** tab.

### Enter your owner access token

This is the lock screen of a server. Enter the value of `OWNER_TOKEN`.

**It is not accepted?** Look at the value on the server with `grep OWNER_TOKEN .env`. It must have no quotes and no space at the end. After a change in `.env`, run the `up -d` command from [Start FullDots](DEPLOY-VPS.md#5-start-fulldots) again: `docker compose restart` does not read the file.

### Cross-origin requests are not allowed

Or: `Unrecognized host.`

**Why.** `APP_ORIGIN` is not the address in your browser.

**What to do.** Set it to exactly what stands there, with `https://` and without a slash at the end. Then start FullDots again.

### 502 Bad Gateway

**Why.** Caddy runs, but FullDots does not answer behind it.

**What to do.** Check both, one after the other:

```sh
docker compose ps app
curl -I http://127.0.0.1:4310/
sudo systemctl status caddy
```

If the app is not running, its log says why.

### There is no HTTPS certificate

**Why.** The DNS record does not point to the server yet, or its firewall closes port 80 or 443.

**What to do.** Fix the one that is wrong and wait a few minutes. Caddy and Dokploy try again by themselves.

## Report a problem

Open [an issue on GitHub](https://github.com/asasemahmed/FullDots/issues/new/choose). Say:

- the version (**Settings → About**) and how you run FullDots: desktop app, Docker or source,
- what you did, what you expected and what you saw,
- the lines from the log that belong to it, without keys, names and addresses.

Found a security problem? Do not write it in an issue. [Report it privately](../.github/SECURITY.md#reporting-a-vulnerability).
