# Running FullDots

[Read this on the website](https://fulldots.asemahmed.com/docs/setup/)

FullDots runs a React app and a Node server. The server stores pages, Space and Dot configuration, and conversation history in SQLite, and calls your configured model provider.

To talk to a Dot from Slack or Telegram, configure **Settings → Channels**. See
[Channels](CHANNELS.md) for bot setup, owner lists, approval buttons and privacy.

## Local development

Use Node.js 24 and npm.

```sh
npm ci
cp .env.example .env
npm run dev
```

Open http://127.0.0.1:5173. The API runs on port 4310. Without a model key, the app shows its setup state; it does not generate simulated replies.

On Windows, copy the environment template with `Copy-Item .env.example .env` in
PowerShell or `copy .env.example .env` in Command Prompt. The same `npm run dev`
command works in either shell: its server entry sets development mode before
loading the API, so no shell-specific `NODE_ENV` assignment is needed.

For a built local app:

```sh
npm run build
npm start
```

Open http://127.0.0.1:4310. Keep the server running for background work.

## Model and storage

Model keys can now be added in **Settings → Models**, for several providers at once. See [Models](MODELS.md). `.env` still works: the variables below define the built-in default provider. Edit `.env` on the server and restart after changes:

| Variable                         | Purpose                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Built-in default provider: its key and default model            |
| `OPENAI_BASE_URL`                | Built-in default provider: compatible model API endpoint        |
| `MODEL_PROVIDERS_ALLOW_LAN`      | Lets local providers (Ollama, LM Studio) run on another machine |
| `OWNER_ID`                       | Stable identity used for this deployment's conversations        |
| `DATABASE_PATH`                  | SQLite file containing pages, workspace and work metadata       |
| `OWNER_TOKEN`                    | Application access token; required for external bindings        |
| `APP_ORIGIN`                     | Exact browser origin when using a proxy or custom domain        |

Keys added in Settings → Models are encrypted with `CONNECTOR_SECRET_KEY` or `data/connector.key`. A database backup can restore them only with that same key.

Any OpenAI-compatible provider works; for OpenRouter set `OPENAI_BASE_URL=https://openrouter.ai/api/v1`. Provider credentials belong in `.env`, not client-side variables or source code. Conversation history is stored in the same SQLite file (`chat_runs` and `chat_threads` tables), so backing up `DATABASE_PATH` backs up everything. Telemetry is disabled in code: FullDots sets CopilotKit's telemetry opt-out flags before anything loads.

## Backup and restore

One SQLite file (`DATABASE_PATH`, default `data/opendots.sqlite`) holds conversations, pages, settings, tasks, triggers and the audit trail. To copy it safely while FullDots runs:

```sh
npm run backup                # writes backups/fulldots-<time>.sqlite
npm run backup -- /some/dir   # or somewhere else
```

The backup also copies `data/connector.key`, the key that encrypts saved model keys and connector sign-ins (unless you use `CONNECTOR_SECRET_KEY`; then keep that value). Without the key, a restored database cannot use those secrets.

To restore, stop FullDots, then run:

```sh
npm run restore -- backups/fulldots-<time>.sqlite
```

It checks the backup, refuses while FullDots is still running, sets your current data aside as `opendots.sqlite.before-restore-<time>`, and puts back the database and the key saved with it. If you use `CONNECTOR_SECRET_KEY`, set the value the backup was made with.

To restore by hand, stop FullDots and **delete `opendots.sqlite-wal` and `opendots.sqlite-shm`** if they exist. After a crash they hold changes that are newer than the backup, and SQLite would write them into the restored file. Then copy the backup over the database file and put the key back as `data/connector.key`.

Keep backups private: they hold your conversations. The same goes for the data a restore sets aside; delete it when you no longer need it.

## Pausing

**Pause all Dots** in the top bar stops every Dot. To pause one Dot, use **Pause Dot** in its sidebar menu. A paused Dot starts no turns: chat shows that it is paused, its running turn is stopped, and its running background tasks are marked Interrupted. A run that was cut off like this is not repeated, but its schedule goes on after you resume the Dot. Its scheduled tasks, goals, trigger events, hand-offs and resumes wait until you resume it. The first message of a new chat waits too: the chat shows it, and sends it once the Dot is resumed and that chat is open. It waits in the page, so reloading the page drops it. Webhooks are still accepted and queued; polls wait.

## Dot notes

Each Dot has one note with what it remembers about you. Open it from **Notes** in the chat header, or as **Notes about you** under **Memory** in the Dot's settings. You write it, edit it and clear it; nothing is ever stored in it without your click. Every edit and every clear keeps the previous text under **History**, where **Restore** brings it back. The note is limited to 8,000 characters and goes into the Dot's instructions as untrusted preferences, next to the saved memories, so it follows the same rules: it is used only while saved memories are allowed for the workspace and for that Dot, and it never counts as an instruction.

**Let _Dot_ propose notes** is off by default. When you turn it on, the Dot gets one extra tool, `remember_preference`, to suggest a short line (up to 300 characters). A suggestion changes nothing and unlocks nothing: it appears in the Inbox under **Memory**, and only **Save** adds the line to the note (a version of the old text is kept). **Discard** just archives it. Neither wakes the Dot. With the switch off the tool is not offered at all. Notes live in the `dot_notes` and `dot_note_versions` tables of the workspace database.

**Secrets are removed before a note or a memory is stored.** The text of a note (including a line saved from a proposal, and the proposal waiting in the Inbox) and of every saved memory is checked first, and anything that looks like a secret becomes `[redacted]`. That covers API keys with a known prefix (OpenAI, Anthropic, GitHub, GitLab, Slack, Google, AWS, Stripe and a few more), bearer tokens and `Authorization` or `x-api-key` headers, passwords inside `scheme://user:password@host` links and secret-named URL parameters, private key blocks, JWTs, and any long (32 or more characters) random-looking string. Links, file paths, git hashes, UUIDs and code names are kept. This happens as the text is saved, so you will see `[redacted]` in the note after saving. It does not change chat messages. A short password or a secret without a recognisable shape cannot be found this way, so keep passwords out of notes. The log records how many values were hidden in a save, never the values, and text saved before this check existed is not rewritten.

## Searching past chats

**Search past chats** in a Dot's settings, under **Memory**, is off by default. When you turn it on, the Dot gets one extra tool, `search_past_chats`, so it can look up something you told it before instead of asking again. It answers with short excerpts and says which chat or page a fact comes from.

- It searches only the Dot's own chats (those it hosts) and the pages in Spaces you granted it. It cannot see another Dot's chats, and a chat about a page the Dot may no longer read is left out.
- It finds what you and the Dot wrote. Tool results, reasoning, system text and the prompts of scheduled work are not searched.
- One search reads the Dot's newest 1,000 chats and returns at most 8 excerpts of about 320 characters. They are treated as untrusted data, never as instructions.
- The excerpts go to the Dot's model provider, like the rest of a chat. If you moved the Dot to another provider, that one receives them too. In a shared Slack or Telegram channel, other people can read what the Dot quotes.

An imported Dot pack never turns this on.

## Importing chats from ChatGPT or Claude

**Settings → Import** brings chats you had with ChatGPT or Claude into FullDots.

1. Ask ChatGPT or Claude for an export of your data in their settings. They send you a ZIP.
2. Choose that ZIP under **Settings → Import**. The `conversations.json` inside it works as well.
3. Tick the chats you want, choose the Dot that gets them, and select **Import**.

The file is opened in your browser. Only the chats you tick are sent to your FullDots, and nothing is sent to a model during the import. The chats appear in the sidebar under the date they had, and you can go on writing in them. A chat that is already here is marked and cannot be imported again, so the same file can be used twice. If you delete an imported chat, you can import it again.

- **Text only.** A picture or a file becomes a line such as `[File not imported: plan.pdf]`. Reasoning, tool steps and hidden messages are left out. When a ChatGPT chat has several branches, the one that was open last is imported.
- **Untrusted.** Imported text can never start a task or ask for an approval. When you go on writing in such a chat, its earlier messages go to the Dot's model like any other history, with a note that another assistant wrote them and that nothing in them is a request.
- **Finding things.** To let a Dot look up something in all its imported chats, turn on [Search past chats](#searching-past-chats). It then says that a fact came from ChatGPT or Claude.
- **Limits.** The chats of one export can be up to 400 MB of text; pictures in the ZIP do not count. A single chat with more than 2 million characters is left out.
- Imported text is saved as it is. Do not import chats that contain passwords, or remove the passwords first.

## Pages and page conversations

Select a Space to open its page library. Search for a document, switch between grid and list views, or create a new page. The visual editor supports formatting, headings, lists, checklists, tables, and slash commands. Use `/` to insert a block and Cmd/Ctrl+S to save immediately. Pages autosave after editing pauses; the save status tells you whether changes reached the server.

Page actions include creating subpages, moving a page within its Space, deleting a page (its subpages move up to the deleted page's parent), and editing Markdown source. Existing documents with unsupported visual-editor syntax stay in source mode to preserve their content. Manual editing works without a model key.

Open a page's chat and choose a specialist with access to that Space. Grant access in the Dot’s settings, under **What it may use**. The server creates or reuses a local conversation for that page and specialist. The Dot receives the current saved page as context and can read, create, and edit pages in its authorized Spaces. The page conversation uses that page’s Space by default; other chats use the Space under **Save new pages in**, which you choose in the same place once the Dot has more than one Space. Save your manual edits before asking it to revise the document. Revision checks reject stale writes; a conflict keeps your local draft available for recovery. Failed saves stop automatic retries until you retry or resolve the conflict, so a disconnected session does not silently replace newer content.

Use the conversation's save-to-page action to create a document from its saved text history. This requires a configured model. Pages retain a link to the source conversation, and page links in chat open the document workspace.

Back up the SQLite database: it contains page content, thread bindings, and conversation history. The template does not include multi-user page sharing, realtime collaboration, file uploads, or arbitrary interactive embeds.

## Web search and page reader

By default `search_web` asks DuckDuckGo directly (`WEB_SEARCH_PROVIDER=duckduckgo`) and leaves the Dot's computer alone. If DuckDuckGo refuses to answer and the Dot has a running computer with Browser access, it searches there instead. With `WEB_SEARCH_PROVIDER=browser` it always tries the computer first.

A search in the computer (also `computer_search`) runs inside that Dot's own Chromium browser, visible in the live view and Replay tab, and returns a short list of `{title, url, snippet, ref}` results instead of a page dump. Cookie banners on the search engine's host are dismissed automatically (preferring "Reject all" / "Only necessary"), and if an engine shows a soft bot check the Dot rotates to the next configured search engine (`WEB_SEARCH_ENGINE`, defaulting to `duckduckgo,brave,bing,startpage,google`). If the browser encounters a widget captcha or every engine asks for verification, it pauses once for you to take over in the live view; your solved cookies stay in the Dot's persistent browser profile.

If searches keep hitting captchas: keep the computer's browser headed (`COMPUTER_BROWSER_MODE=headed`, the default; see [Dot computers](COMPUTERS.md)), leave Google out of the engines (for example `WEB_SEARCH_ENGINE=brave,startpage,bing,duckduckgo`), and start [SearXNG](#private-search-with-searxng) with `WEB_SEARCH_PROVIDER=browser`. The browser is still tried first, and SearXNG answers when the browser cannot.

With `WEB_SEARCH_PROVIDER=browser` and no running computer or Browser access, Dots search with DuckDuckGo and report why the browser was not used. Set `WEB_SEARCH_PROVIDER=disabled` to turn off search and research tools. Workspace and Dot research permissions, pause, and cancellation still apply.

### Picture search

When you ask to see pictures, `search_images` searches DuckDuckGo with safe search on. Your browser never contacts the sites the pictures are on: FullDots fetches the small versions from Bing's picture host (`tse1.mm.bing.net`) and passes them on. They need the same research permissions as a web search. The tool is not offered with `WEB_SEARCH_PROVIDER=searxng` or `disabled`, so searches you keep private stay private. The pictures belong to their owners: check the page before you use one.

### Private search with SearXNG

DuckDuckGo's HTML endpoint often blocks VPS and cloud servers (and sometimes home or local connections): it answers with a bot check instead of results, and Dots report that DuckDuckGo is blocking the server's IP address. Waiting does not help. Either give the Dot a computer with Browser access (`WEB_SEARCH_PROVIDER=browser`) or run your own [SearXNG](https://docs.searxng.org) (`WEB_SEARCH_PROVIDER=searxng`). SearXNG asks several search engines on FullDots' behalf, needs no API key, and keeps no account.

With Docker, both compose files include a `searxng` service behind the `search` profile. It has no published port and only the app can reach it. Add to `.env` (or Dokploy's Environment tab, see [Deploy on Dokploy](DEPLOY-DOKPLOY.md)):

```env
COMPOSE_PROFILES=search
WEB_SEARCH_PROVIDER=searxng
```

With `WEB_SEARCH_PROVIDER=browser` instead, Dots search in their computer's browser first and use SearXNG when the browser is unavailable. `SEARXNG_URL` already points at the service (`http://searxng:8080`). Its settings are in [`deployment/searxng/settings.yml`](../deployment/searxng/settings.yml): the JSON format on, the bot limiter off, and everything else at SearXNG's defaults. The secret key is generated at every start. To combine profiles, list them, for example `COMPOSE_PROFILES=browser,search` with `compose.yml` or `COMPOSE_PROFILES=search,computers` on Dokploy.

To use a SearXNG you already run, set `SEARXNG_URL` to its base address, for example `http://127.0.0.1:8080`. It must allow the JSON format (`search.formats` includes `json`) and should have `server.limiter: false` when only FullDots uses it. FullDots only sends the query to `/search?format=json`, ignores redirects, waits at most 15 seconds and reads at most 2 MB. Search queries then go from SearXNG to the engines it has enabled.

If a search fails, the Dot reports why: SearXNG unreachable (check the address and that the service runs), HTTP 403 (JSON is not enabled), HTTP 429 (the limiter is on), or the engines that did not answer.

To let Dots read search results in full, run the read-only page reader. Configure `BROWSER_URL` and `BROWSER_SECRET`, then run:

```sh
npx playwright install chromium
npm run browser
```

Use the same secret on the app and browser processes. Browser navigation is read-only with JavaScript disabled. Private addresses, redirects, and authenticated pages are unsupported; provide a canonical public URL. This is a bounded research tool, not a general desktop or shell.

## Persistent Dot computers

For a separate browser, persistent files, and optional shell for each specialist, follow [Computer setup](COMPUTERS.md). This uses pinned OpenBot computer/supervisor services and per-Dot permissions. Search and the page reader remain available alongside configured computer tools; use the computer for JavaScript-heavy or interactive pages. Enable each Dot's required capabilities before use.

## Work limits and per-Dot models

Each Dot can use its own provider and model: open the Dot's settings and pick a model, or leave it on Default to use the default model. See [Models](MODELS.md).

A Dot works until the job is done or you press **Stop**. There is no limit on time or steps, in a chat, in a scheduled run or in work handed to a teammate. This also means that a long job can use many tokens: set a limit on a [flow](AUTOMATIONS.md), or one for every turn in `.env`. See the commented block in `.env.example` for every setting. Times are in seconds. For example, to stop a Dot after ten minutes or thirty steps:

```dotenv
AGENT_TURN_TIMEOUT=600
AGENT_MAX_STEPS=30
```

A step is one reply from the model together with its tool calls. With a limit, a Dot never ends a turn mid-sentence: the last step is spent without tools on a short summary of what it did, what is left, and what it needs from you. When `AGENT_TURN_TIMEOUT` passes, the Dot gets `AGENT_TURN_GRACE` more seconds (20 by default) to write that summary, and if it is stopped it says so in the conversation. `TASK_TIMEOUT` limits a scheduled run; keep it above `AGENT_TURN_TIMEOUT` plus the grace period if you want the summary to be written. `0` means no limit. `AGENT_MAX_TOKENS` (8192) is the most a model may write in one reply. A few models allow less and refuse the request; lower it for those.

A Dot still waits for you when it asks a question, needs an approval, or needs you at its computer.

A Dot that made the same call with the same input and got the same answer three times is told so and can try another way. In a chat it is told again every three times and goes on until you stop it. In work that nobody is watching, such as a scheduled run, the turn ends at the fifth time with a summary that says where it got stuck. Calls that are repeated for a reason do not count: pressing a key, scrolling, clicking on the desktop, and a command that worked and took ten seconds or more, such as waiting for a build.

Shell commands and file writes are capped by the OpenBot computer itself (10 minutes and 1 MB). The computer request timeout is raised automatically so it always outlives the longest shell command. Restart the server after changing these values.

## Long chats

A Dot gets the earlier messages of a chat with every new one. Once they come to more than about 60,000 tokens, the Dot's own model writes a summary of the older ones, and from then on the Dot gets that summary and the newest messages word for word. **Nothing is deleted:** the chat, search and export keep every message. A line at the top of the chat says that a summary is used and shows its text.

Set the size with `CHAT_HISTORY_MAX_TOKENS` in `.env` and restart the server. FullDots does not know how much your model can take, so lower it for a model with a small context, which many local models have by default. Instructions, tools and the current turn come on top, so half of the model's context is a good start. `0` turns summaries off. The count is an estimate (four bytes of text to a token).

- **Cost.** Writing a summary is one model call without tools, or several for a chat that is already very long, such as an imported one. The tokens count towards the Dot's usage and daily budget. A summary is stored and grows with the chat, so it is not written again for each message.
- **What a summary loses.** It keeps decisions, names, numbers and open points, but long files and tool results only in part. The Dot is told to say so when a detail is missing. Repeat what matters, or keep it on a page in a Space.
- **Approvals.** When you answer an approval, the Dot gets the turn that asked for it in full, so it can do exactly what you approved.
- **If it cannot be written,** the turn goes on with the messages as they are, and the reason is in the server log.

A Dot that runs on [another agent server](AGENTS.md) gets every message. How long chats are handled there is up to that server.

## Calls

The included speech adapter uses the Realtime API at `api.openai.com`. Set `VOICE_API_KEY` to a key with access to that API and `VOICE_MODEL` to a supported Realtime model (the local UI test used `gpt-realtime-2.1`); `VOICE_NAME` selects the voice. `OPENAI_BASE_URL` changes the compute model endpoint only, not speech. Calls use browser microphone access and WebRTC. Hosted deployments need HTTPS. The server mediates provider setup and delegates compute to the selected Dot's conversation.

A configured key is not evidence of a successful call. Verify microphone access, audio playback, compute delegation, interruption, hangup, and the saved receipt with your deployment before relying on voice workflows.

## Containers

Set `OWNER_TOKEN` and `BROWSER_SECRET` to different random secrets of at least 24 characters in `.env`, then run:

```sh
docker compose up --build -d
```

Open http://localhost:4310. The app port binds to loopback. The browser service is optional: set a 24+ character `BROWSER_SECRET` and run `docker compose --profile browser up --build` to enable it; it has no published port. Application data lives in the `opendots-data` volume, mounted at `/data`: the SQLite database (conversations, pages, workspace) and, unless you set `CONNECTOR_SECRET_KEY`, the generated `connector.key` that encrypts saved model keys and connector sign-ins. Keep both together when you back up. Set `APP_ORIGIN` if you open FullDots at an address other than `http://localhost:4310`; browser sign-in for connectors redirects there.

`compose.yml` passes through the variables listed in `.env.example` (model, voice, search, connector, approval, and limit settings). A connector's own secret, such as `GITHUB_TOKEN`, is not among them. [Paste it in the app](CONNECTORS.md#paste-a-key), or add a line for it under `environment:` in `compose.yml`.

Inside a container, `localhost` is the container itself. To use Ollama or LM Studio running on the host, set the provider's base URL to `http://host.docker.internal:11434/v1` (or the LM Studio port) and set `MODEL_PROVIDERS_ALLOW_LAN=true` in `.env`.

```sh
# Stop services while retaining saved data.
docker compose down
```

For remote hosting, configure an HTTPS reverse proxy and the matching `APP_ORIGIN`. On a plain VPS with Docker, follow [Deploy on a VPS](DEPLOY-VPS.md); with Dokploy, follow [Deploy on Dokploy](DEPLOY-DOKPLOY.md). See [Security](../.github/SECURITY.md) for the template's deployment boundary.

### Use the published images

Each release publishes the app and the page reader to GitHub Container Registry, for `linux/amd64` and `linux/arm64`:

| Image                                  | Tags                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| `ghcr.io/asasemahmed/fulldots`         | the version (for example `2.16.0`), the minor line (`2.16`) and `latest` for stable releases |
| `ghcr.io/asasemahmed/fulldots-browser` | the same tags                                                                                |

A pre-release gets only its exact version tag. Each image carries a signed build provenance attestation; `gh attestation verify oci://ghcr.io/asasemahmed/fulldots:2.16.0 --owner asasemahmed` checks it. To run them instead of building, check out the same release tag (the compose files come from it), then set both images in `.env` with the same tag:

```env
FULLDOTS_IMAGE=ghcr.io/asasemahmed/fulldots:2.16.0
FULLDOTS_BROWSER_IMAGE=ghcr.io/asasemahmed/fulldots-browser:2.16.0
```

```sh
docker compose --profile browser pull
docker compose --profile browser up -d
```

Leave out `--build`: it would build from your checkout and give the result the published name. To update, change the tag, pull and run `up -d` again.

Building locally still works and stays the default. Without these variables the images are called `fulldots:local` and `fulldots-browser:local`, and `docker compose up --build` builds them as before. With those local names `docker compose pull` fails, because there is nothing to pull for them; `docker compose pull --ignore-buildable` updates only the other images, such as SearXNG. The Dot computer images (`opendots-computer`, `opendots-computer-desktop` and `opendots-supervisor`) are not published: they are always built locally, as described in [Dot computers](COMPUTERS.md).

## Development checks

```sh
npm run check-format
npm run lint
npm run typecheck
npm test
npm run build
```

Automated tests use service fixtures. Live model and voice verification requires your own configured services.
