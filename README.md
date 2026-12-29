<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/fulldots-logo-light.svg" />
  <img src="docs/brand/fulldots-logo.svg" alt="FullDots" width="320" />
</picture>

<br />

<img src="docs/brand/dot-indigo.svg" alt="An indigo Emperor penguin Dot" width="64" /> <img src="docs/brand/dot-mint.svg" alt="A mint Adélie penguin Dot with headphones" width="64" /> <img src="docs/brand/dot-coral.svg" alt="A coral Rockhopper penguin Dot with glasses" width="64" /> <img src="docs/brand/dot-lilac.svg" alt="A lilac Macaroni penguin Dot in a beanie" width="64" /> <img src="docs/brand/dot-amber.svg" alt="An amber Chick penguin Dot in a scarf" width="64" />

### Hire a flock, not a chatbot.

AI coworkers with their own roles, tools and computers. They run on your machine, use any model, and ask before anything risky.

[![Version 2.16.0](https://img.shields.io/badge/version-2.16.0-4f46e5.svg)](docs/CHANGELOG.md)
[![CI](https://github.com/asasemahmed/FullDots/actions/workflows/ci.yml/badge.svg)](https://github.com/asasemahmed/FullDots/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 24+](https://img.shields.io/badge/node-%3E%3D24-339933.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)
![Status: alpha](https://img.shields.io/badge/status-alpha-orange.svg)
[![M8ven Score](https://m8ven.ai/badge/mcp/asasemahmed-fulldots-1p2yvw)](https://m8ven.ai/mcp/asasemahmed-fulldots-1p2yvw?s=readme)

#### Get the desktop app

<a href="https://github.com/asasemahmed/FullDots/releases/latest"><img src="https://img.shields.io/badge/Windows-4f46e5?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0yIDJoOS41djkuNUgyek0xMi41IDJIMjJ2OS41aC05LjV6TTIgMTIuNWg5LjVWMjJIMnpNMTIuNSAxMi41SDIyVjIyaC05LjV6Ii8%2BPC9zdmc%2B&logoColor=white" alt="Download FullDots for Windows" height="38" /></a>
<a href="https://github.com/asasemahmed/FullDots/releases/latest"><img src="https://img.shields.io/badge/macOS-1c1b2e?style=for-the-badge&logo=apple&logoColor=white" alt="Download FullDots for macOS" height="38" /></a>
<a href="https://github.com/asasemahmed/FullDots/releases/latest"><img src="https://img.shields.io/badge/Linux-f59e0b?style=for-the-badge&logo=linux&logoColor=black" alt="Download FullDots for Linux" height="38" /></a>
<a href="https://fulldots.asemahmed.com"><img src="https://img.shields.io/badge/Website-10b981?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Visit the FullDots website" height="38" /></a>

<sub>Free and open source. The download buttons open the latest release: take the <code>.msi</code> for Windows, <code>arm64.dmg</code> (Apple silicon) or <code>x64.dmg</code> (Intel) for a Mac, and <code>.deb</code> for Linux.</sub>

[Run it in your browser](#run-it-in-your-browser) · [What's new](#whats-new-in-216) · [Features](#features) · [Documentation](#documentation)

</div>

<br />

![Scout, a research Dot, answers a question and the table it saved opens beside the chat](docs/screenshots/chat-with-file.png)

<sub>You ask once. Scout searches, saves a table, says which option it would take and why, and the file opens beside the chat. All screenshots use an example workspace.</sub>

## Why FullDots

Most AI tools give you one chat box and ask you to trust it. FullDots gives you a small team and keeps you in charge of it.

Each **Dot** is a coworker with a role, a model, the tools you grant it and, if you want, a computer of its own with a browser, files and a shell. Every Dot is a round penguin with its own colour, species and gear, so a team reads at a glance.

| You want to…                  | With FullDots                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Get something you can use** | Dots draw comparisons and charts in the chat, ask with buttons and short forms, and save tables, documents and working web pages that open beside it.            |
| **Stop repeating yourself**   | Say "every Monday at 9" and turn it on with one click. Tasks that repeat get faster and cheaper.                                                                 |
| **Sleep while it works**      | Dots work to the end at night. What would go out waits for your signature in the morning.                                                                        |
| **Stay in control**           | Paying, deleting and other risky steps ask first, a rule makes every message ask too, and you can take back what a Dot changed in your Spaces.                   |
| **Keep your data**            | Everything is in one SQLite file on your machine. No accounts and no telemetry.                                                                                  |
| **Use the model you like**    | Sign in with ChatGPT, OpenRouter or OpenCode, use one of seventeen presets, or a model on your own computer with Ollama or LM Studio. Each Dot can have its own. |
| **Know what it costs**        | Tokens and estimated cost for each Dot, model and day, with budgets.                                                                                             |

> [!NOTE]
> FullDots is built for a single owner: there are no user accounts or shared workspaces. It started as a fork of [CopilotKit OpenDots](https://github.com/CopilotKit/OpenDots); see [FullDots and OpenDots](#fulldots-and-opendots).

## What's new in 2.16

- **Dots that talk to each other.** A Dot writes to another one, gets the answer and writes again, or makes a new Dot for the work. You see every message.
- **Connect a service in the chat.** Ask a Dot to connect something, and a card opens: sign in, paste a key, or give the address of your own MCP server.
- **Full access for a Dot you trust.** It uses everything you have and hardly ever asks. Off until you switch it on; read first [what it opens](docs/APPROVALS.md#full-access).
- **Simple settings.** One short page for each Dot, and a small page for each topic.

## What's new in 2.7

**Watch your Dot at its computer.** While it browses, its live screen stands beside the chat, and goes away when the work is done. Open the computer page for the full screen, with its activity, files and terminal beside it.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/live-window.png" alt="A chat with Scout and, at its right, a small live window of the browser Scout is using" /></td>
<td width="50%"><img src="docs/screenshots/computer-page.png" alt="Scout's computer page: the live browser in its frame, with the list of what was done beside it" /></td>
</tr>
</table>

## What's new in 2.6

Version 2.6.0 is a new way around FullDots. It feels like a messenger, and everything a Dot makes opens where you are.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/about-dot.png" alt="The panel About Scout beside the chat, with colour, penguin and gear" /></td>
<td width="50%"><img src="docs/screenshots/live-page.png" alt="An HTML dashboard with a chart and a slider running inside FullDots" /></td>
</tr>
<tr>
<td><sub><b>Click a Dot to know it.</b> Its look, role, model, memory and permissions in one panel. Most changes save at once.</sub></td>
<td><sub><b>Pages that run.</b> A Dot can build a small tool, and it works right here, in a sandbox that cannot reach your data or the network.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/flows.png" alt="Flows: each schedule and trigger as a line from its start to the Dot and its work" /></td>
<td><img src="docs/screenshots/usage.png" alt="Usage: tokens of the last 30 days as bars, and which Dot used them" /></td>
</tr>
<tr>
<td><sub><b>Flows.</b> See what starts by itself, which Dot does it, and how the last runs went.</sub></td>
<td><sub><b>Usage.</b> Tokens and estimated cost by Dot, model and day.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/library.png" alt="The Library with pages and files of every Space" /></td>
<td><img src="docs/screenshots/word-document.png" alt="A Word document open in a Space" /></td>
</tr>
<tr>
<td><sub><b>Library.</b> Everything you and your Dots made, from every Space, in one place.</sub></td>
<td><sub><b>Word and Excel open here.</b> So do PDF, CSV, pictures, code and Markdown.</sub></td>
</tr>
</table>

- **Connect in one click.** Sign in with ChatGPT, OpenRouter or OpenCode Go on the first page, use Ollama, or paste a key.
- **Dots work until the job is done** or you press **Stop**. No more pauses after 90 seconds. You can still set limits.
- **Chats like a messenger.** Each Dot shows its last message, the time and what you have not read. The chats you open are tabs.
- **See it think.** Thoughts and tools show as one list of steps, and fold away when the reply starts.
- **Pictures in the chat.** Ask to see something, and you get pictures instead of links.
- **Your model in reach.** The provider and model of the open Dot are at the top, with how long it may think.
- **The computer has its own page,** and Dots use it only when a task needs one. Ordinary questions no longer open it.
- **Catch up** on new replies one after another, find every chat in **Threads**, and see the week of your Dots in **Schedule**.
- **Make it yours.** Settings has pages for appearance, notifications, keyboard, voice and data.
- **Start a chat your way.** With any Dot, with **Alt+N**, or in a copy of the chat you are in.

The full list is in the [changelog](docs/CHANGELOG.md).

<details>
<summary><b>Earlier releases, 2.0 to 2.5</b></summary>

- **2.5: work while you are away.** Tasks that learn their steps by heart, the signing folder, take it back, skills, reminders, private names and a second model for outages.
- **2.4: pick work up again.** What a Dot assumed, parking a chat, importing chats from ChatGPT or Claude, job times and writing while a Dot works.
- **2.3: remember.** A Dot can search its past chats, and a whole Space downloads as one ZIP.
- **2.2: practice.** A Dot learns a job by practising it, pages keep their last 50 versions, and messages take files.
- **2.1: the desktop app** for Windows, macOS and Linux, and a full Linux desktop for Dot computers.
- **2.0: a workplace.** Teams, Spaces with files, penguin Dots, always-on work, mission control and group chats.

</details>

## On your desktop, in your browser, on your phone

It is one app from one set of code, so you learn it once.

<table>
<tr>
<td width="76%"><img src="docs/screenshots/desktop.png" alt="FullDots Desktop on Windows, with Pilot's chat and its panel" /></td>
<td width="24%"><img src="docs/screenshots/phone.png" alt="Scout's chat on a phone" /></td>
</tr>
<tr>
<td><sub><b>Desktop.</b> No server to set up. Keeps your Dots working from the tray on Windows, and tells you about updates.</sub></td>
<td><sub><b>Phone.</b> Open your own server, or install it as an app.</sub></td>
</tr>
</table>

## Meet the flock

Dots are what you make them. These five come up in most setups.

|                                                                              | Dot        | A good job for it                                                       |
| ---------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------- |
| <img src="docs/brand/dot-indigo.svg" alt="Scout the Emperor" width="48" />   | **Scout**  | Research. Compares options, cites sources, saves tables and reports.    |
| <img src="docs/brand/dot-mint.svg" alt="Quill the Adélie" width="48" />      | **Quill**  | Writing. Turns rough notes into release notes, posts and documents.     |
| <img src="docs/brand/dot-amber.svg" alt="Ledger the Chick" width="48" />     | **Ledger** | Money. Watches spend and flags anything odd. Never pays without asking. |
| <img src="docs/brand/dot-coral.svg" alt="Pilot the Rockhopper" width="48" /> | **Pilot**  | Operations. Drives a browser, files and a shell on its own computer.    |
| <img src="docs/brand/dot-lilac.svg" alt="Sage the Macaroni" width="48" />    | **Sage**   | Planning. Breaks a goal into steps and keeps the plan current.          |

Choose each Dot's colour, species (Emperor, Adélie, Rockhopper, Macaroni or Chick) and gear (headphones, glasses, beanie, scarf or bow tie) in its settings. Three pulsing dots mean it is thinking, hopping dots mean it is writing, focused eyes mean it is using a tool, an amber badge means it needs you, and confetti means it is done. The brand notes list every state: [docs/brand](docs/brand/README.md#the-dot).

![Mission control: five penguin Dots, each with its state, queue and token use](docs/screenshots/mission-control-dots.png)

<sub><b>Mission control.</b> Who is working, who is waiting on you, and what each Dot has used today.</sub>

## A day with your Dots

A walk through an ordinary day, using nothing but the features in this repository.

1. **Morning.** Open mission control. Ledger finished a standing goal overnight and found nothing odd; Sage has a plan waiting for your review. One card in the inbox needs you: Pilot wants to publish a post.
2. **Ask.** You tell Scout to compare hosting for a single-owner deployment. It searches the web, reads what it finds and saves `hosting-options.csv` into the **Launch week** Space. The card opens a sortable table beside the chat.
3. **Hand off.** You ask Scout for release notes too. It passes that to Quill, who works in a separate conversation and returns the draft to Scout's chat. A lane in the chat shows Quill's progress while it works.
4. **Approve.** Pilot's post pauses on an approval card showing the exact text and destination. You approve that one action, once. A password prompt along the way stops Pilot instead: you take over its live screen, type the secret yourself and hand the screen back.
5. **Evening.** Ledger's budget warning lands in your notification webhook. You pause one Dot, run `npm run backup` and close the laptop. Anything that was waiting for you is still waiting after a restart.

## Principles

**Yours.** One SQLite file holds conversations, pages, files, settings and the audit trail. Keys and tokens are encrypted at rest with AES-256-GCM and never sent to the browser. Back everything up with `npm run backup`, even while FullDots runs.

**Asked first.** Paying, deleting, Send and Publish buttons and destructive commands pause for you. With the rule **Send messages: Ask me first**, connector tools that send do too. An approval covers that exact action, once, and survives a restart. Dots reach only the Spaces, connectors and tools you grant, and connectors are read-only by default. A Dot you give [Full access](docs/APPROVALS.md#full-access) reaches all of them and hardly ever asks.

**Any model.** Seventeen provider presets, from ChatGPT, OpenAI, Anthropic, Gemini and OpenCode to Ollama and LM Studio, plus any OpenAI-compatible server. Each Dot can use its own model.

## Design

FullDots has one look, shared by the app and its website, and it opens in the dark theme.

- **Quiet chrome.** Flat neutral greys, thin rims and no drop shadows. Colour is kept for two things: the Dots, who each have their own, and status, which is always written in words too (amber always means "waiting for you").
- **One typeface.** Geist for text and Geist Mono for code. Both are bundled and served by FullDots itself, so the interface makes no outside requests.
- **A calm chat.** Your messages sit in a bubble and answers read as plain text, with dates between them. The message box is a rounded pill whose rim brightens while you type.
- **Every place in one spot.** The icons on the left never move, and the column beside them follows the page. Close it and only the icons stay.
- **Mission control at a glance.** Each Dot sits in its own band at the top of its card, with a coloured status pill, its queue and today's tokens.
- **Your choice of theme.** Dark by default; **Settings → Appearance** switches to Light or to System, with six accents. Both themes meet WCAG AA contrast for text, and a test keeps them in step.

![The same Scout chat in the Light theme, with the saved table beside it](docs/screenshots/chat-with-file-light.png)

<sub>The chat at the top of this page, in the Light theme. Everything else on this page is shown in Dark, the default.</sub>

## Connect your tools

![The Store: Notion and GitHub are connected, Linear waits for a sign-in, and more connectors to add stand below](docs/screenshots/store-connectors.png)

<sub><b>The Store.</b> Connect Notion, Linear, Atlassian, Sentry, Stripe and more over MCP, signed in with your browser. Skills, prompts and ready-made Dots and teams are here too.</sub>

## Features

| Area              | What you get                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Interface**     | Dark by default, with Light and System themes; Geist typeface; installs as an app on phones and desktops                                                                     |
| **Chat**          | Pin, retry, branch, edit and resend; attach images and text files; export a conversation as Markdown or JSON, or copy it; `Ctrl+K` search across chats, pages, Dots, prompts |
| **Files**         | Tables with search and sorting, Word, Excel, PDF, pictures, code, and HTML pages that run in a sandbox                                                                       |
| **Computers**     | One container per Dot with a browser, files and a shell; live screen, replay, take-over and an audit trail                                                                   |
| **Notes**         | Visible notes of what each Dot remembers about you, which you can read, edit and roll back                                                                                   |
| **Automations**   | Standing goals, schedules, quiet checks, reminders, webhook triggers with signed secrets, connector polls. See [Automations](docs/AUTOMATIONS.md)                            |
| **Flows**         | Every schedule and trigger as one line, with its last runs                                                                                                                   |
| **Budgets**       | Tokens per Dot per day from the provider's own counts, a daily warning and an optional hard budget                                                                           |
| **Limits**        | Steps, time, shell command time and file size, all set in `.env`                                                                                                             |
| **Notifications** | Optional webhook for new approvals, hand-offs and usage warnings (title, text and link only)                                                                                 |
| **Tests**         | 5,359 tests, including a planted-secret leak test that fails if a key reaches a response, log or webhook                                                                     |

## Quick start

You need a ChatGPT Plus or Pro plan, an OpenCode Go plan, an OpenRouter account, an API key for another supported provider, or a local [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) server.

### Desktop app

The quickest way to start. Download it from the [latest release](https://github.com/asasemahmed/FullDots/releases/latest), open it and add a model.

| System  | File                                                            |
| ------- | --------------------------------------------------------------- |
| Windows | `FullDots-x.y.z.msi`, or `FullDots-x.y.z-Setup.exe`             |
| macOS   | `FullDots-x.y.z-arm64.dmg` (Apple silicon) or `x64.dmg` (Intel) |
| Linux   | `fulldots_x.y.z_amd64.deb`                                      |

The installers are not signed yet, so your system warns you the first time. [Desktop](docs/DESKTOP.md) says what to press, and how to build it from source.

### Run it in your browser

Needs Node.js 24 or newer with npm.

```sh
git clone https://github.com/asasemahmed/FullDots.git
cd FullDots
npm ci
cp .env.example .env
npm run dev
```

Open <http://127.0.0.1:5173>, then connect a model on the first page: sign in with ChatGPT, OpenRouter or OpenCode Go, use Ollama, or paste a key. You can also set `OPENAI_API_KEY`, `OPENAI_BASE_URL` and `OPENAI_MODEL` in `.env` and restart. Without a model the app shows that page and never invents replies.

### With Docker

```sh
cp .env.example .env    # set OWNER_TOKEN to a random string of 24+ characters
docker compose up --build -d
```

Open <http://localhost:4310>. The port is bound to loopback, and data lives in the `opendots-data` volume.

### On a server

Deploy on your own server with HTTPS, a domain and automated backups: see [Deploy on a VPS](docs/DEPLOY-VPS.md) for a plain Linux VPS with Docker, or [Deploy on Dokploy](docs/DEPLOY-DOKPLOY.md) to manage it from GitHub.

### Optional extras

- **Dot computers** need Docker. The computer page can walk you through it. See [Computers](docs/COMPUTERS.md).
- **Page reader, voice calls and backups** are covered in [Setup](docs/SETUP.md).
- **Connectors** are added in **Store → Connectors**. See [Connectors](docs/CONNECTORS.md).
- **Slack and Telegram** let your listed owner accounts talk to a Dot and use approval buttons. Set them up in **Settings → Channels**. See [Channels](docs/CHANNELS.md).
- **Spaces** keep pages and files. See [Spaces](docs/SPACES.md).

## How it works

![The web and desktop app talks to the FullDots server, which stores data in SQLite, calls model providers and sends every Dot action through an approval gate to connectors, computers and teammate Dots](docs/brand/architecture.svg)

Every turn runs through the server. Before a Dot uses a computer, a connector or a teammate, the approval gate checks the action against that Dot's grants and approval mode. An action that needs you pauses the turn and is recorded, and the turn resumes once you decide. Only one turn runs per Dot at a time, across chat, voice, schedules and resumes, and a Stop button ends it.

## Configuration

All settings live in `.env`. [`.env.example`](.env.example) lists every variable with its default.

| Variable                                            | Purpose                                                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | The built-in default provider. Add others in **Settings → Models**.                                               |
| `OWNER_TOKEN`                                       | Required (24+ characters) when `HOST` is not loopback, and by the Docker setup.                                   |
| `APP_ORIGIN`                                        | The exact address you open the app at. Browser sign-in for connectors redirects back to it.                       |
| `DATABASE_PATH`                                     | The SQLite file. Default `data/opendots.sqlite`.                                                                  |
| `CONNECTOR_SECRET_KEY`                              | Key for stored secrets. If unset, `data/connector.key` is created once.                                           |
| `WEB_SEARCH_PROVIDER`, `SEARXNG_URL`                | `duckduckgo` (default), `browser`, `searxng` (your own SearXNG) or `disabled`.                                    |
| `COMPUTER_BROWSER_MODE`                             | `headed` (default, far fewer captchas) or `headless` for Dot computers.                                           |
| `SPACE_FILE_MAX_MB`                                 | Largest file a Space accepts. Default 10, at most 50.                                                             |
| `CONNECTORS_ALLOW_STDIO`                            | Lets connectors start local programs. Off by default.                                                             |
| `AGENT_TURN_TIMEOUT`, `AGENT_MAX_STEPS`             | How long and how many steps a Dot may take in one turn. Without them a Dot works until it is done or you stop it. |
| `CHAT_HISTORY_MAX_TOKENS`                           | When older messages of a long chat are summarised for the model. Default 60,000 tokens.                           |
| `NOTIFY_WEBHOOK_URL`                                | Optional. Receives a title, text and link for new approvals, hand-offs and usage warnings.                        |
| `BACKGROUND_CONCURRENCY`                            | Background tasks running at once (different Dots). Default 4, at most 8.                                          |
| `DOT_DAILY_TOKEN_WARN`                              | Tokens per Dot per day before you are warned. Default 2,000,000.                                                  |
| `TEAM_MAX_DEPTH`, `DELEGATION_TIMEOUT`              | How many hand-offs may chain (default 2) and how long a teammate may work (default: no limit).                    |
| `TEAM_MESSAGES_MAX`                                 | Messages and hand-offs between Dots for one request, before the Dot asks you how to go on. Default 20.            |

## Security

- **Your data stays local.** Outbound traffic goes only to your model providers, your search provider, the connectors you add and the pages a Dot reads.
- **Secrets are encrypted.** Model keys, connector keys and sign-ins use AES-256-GCM. Secrets set in `.env` are read from the environment and never stored or shown.
- **Remote access needs a token.** The server refuses to start on a non-loopback `HOST` without an `OWNER_TOKEN` of 24+ characters.
- **Risky actions wait for you.** Approvals and hand-offs keep you in the loop. The checks are heuristics, not a sandbox; see [Approvals](docs/APPROVALS.md).
- **Stored files cannot run.** HTML a Dot saves runs only in a sandbox with an origin of its own, without access to FullDots, your data or the network, and other scripts are shown as text. See [Spaces](docs/SPACES.md#security).
- **Leaks are tested.** [`tests/security.test.ts`](tests/security.test.ts) plants secrets where the server keeps them and checks that none reach a response, webhook, model request, stored conversation, audit record or log line.

FullDots has not been independently audited. Read [`SECURITY.md`](.github/SECURITY.md) for the design, its limits and how to report a vulnerability privately.

## Development

```sh
npm test              # Vitest suite
npm run typecheck     # TypeScript, no emit
npm run lint          # ESLint
npm run check-format  # Prettier
npm run build         # production build, then `npm start`
npm run backup        # consistent copy of the database and its key
npm run restore       # puts a backup back (see docs/SETUP.md)
npm run brand         # redraw the logo and penguin art from the same code the app uses
```

<details>
<summary><b>Project layout</b></summary>

```text
src/
  client/    React app: chat, sidebar, Spaces, settings, Dot form, computer page, penguins
  server/    Hono server: agent runtime, SQLite runner, connectors, approvals, teams, search
  shared/    Types and presets shared by client and server
  browser/   Page reader service (Playwright)
tests/       Vitest suites, fixtures and the security regression test
deployment/  Docker images for the app and Dot computers
docs/        Guides, brand assets and screenshots
```

</details>

<details>
<summary><b>Where each feature lives in the code</b></summary>

| Feature                 | Code                                                                                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local conversations     | [`sqlite-runner.ts`](src/server/sqlite-runner.ts)                                                                                                                                              |
| No telemetry            | [`privacy.ts`](src/server/privacy.ts), imported first in [`index.ts`](src/server/index.ts)                                                                                                     |
| Web search              | [`web-search.ts`](src/server/web-search.ts), [`browser-search.ts`](src/server/browser-search.ts)                                                                                               |
| Model providers         | [`model-providers.ts`](src/server/model-providers.ts), [`model-presets.ts`](src/shared/model-presets.ts)                                                                                       |
| Encrypted secrets       | [`connector-crypto.ts`](src/server/connector-crypto.ts)                                                                                                                                        |
| MCP connectors          | [`connectors.ts`](src/server/connectors.ts), [`connector-oauth.ts`](src/server/connector-oauth.ts), [`connector-auth-store.ts`](src/server/connector-auth-store.ts)                            |
| Approvals               | [`approval-gate.ts`](src/server/approval-gate.ts), [`approvals.ts`](src/server/approvals.ts), [`resume-queue.ts`](src/server/resume-queue.ts)                                                  |
| Owner hand-off          | [`handoff-service.ts`](src/server/handoff-service.ts), [`handoff-detect.ts`](src/server/handoff-detect.ts)                                                                                     |
| Teams                   | [`team-service.ts`](src/server/team-service.ts), [`lanes.ts`](src/server/lanes.ts)                                                                                                             |
| Spaces, pages and files | [`pages.ts`](src/server/pages.ts), [`space-files.ts`](src/server/space-files.ts), [`space-file-tools.ts`](src/server/space-file-tools.ts)                                                      |
| One turn per Dot        | [`turn-registry.ts`](src/server/turn-registry.ts)                                                                                                                                              |
| Live computer view      | [`computer-stream.ts`](src/server/computer-stream.ts), [`computer-panel/`](src/client/computer-panel/)                                                                                         |
| Work limits             | [`limits.ts`](src/server/limits.ts)                                                                                                                                                            |
| Audit and notifications | [`computer-store.ts`](src/server/computer-store.ts), [`notify.ts`](src/server/notify.ts)                                                                                                       |
| Penguin Dots            | [`penguin/engine.ts`](src/client/penguin/engine.ts), [`penguin/live.ts`](src/client/penguin/live.ts), [`DotCharacter.tsx`](src/client/DotCharacter.tsx), [`docs/brand/`](docs/brand/README.md) |

</details>

## Documentation

The guides are on the website, with a search: **[fulldots.asemahmed.com/docs](https://fulldots.asemahmed.com/docs/)**. The same text is here in the repository.

**New here?** [Install](docs/guides/install.md), [connect a model](docs/guides/connect-a-model.md), and make [your first Dot](docs/guides/first-dot.md). Then: [work that runs by itself](docs/guides/routines.md), [approvals and the Inbox](docs/guides/approve-and-inbox.md), [teams](docs/guides/first-team.md), [your own server](docs/guides/run-on-a-server.md), [updates and backups](docs/guides/update-and-back-up.md).

**Something does not work?** Look for the message you see in [Problems and fixes](docs/PROBLEMS.md).

| Guide                                       | Covers                                        |
| ------------------------------------------- | --------------------------------------------- |
| [Problems and fixes](docs/PROBLEMS.md)      | What you see, why, and what to do             |
| [Setup](docs/SETUP.md)                      | Running, Docker, storage, search and backups  |
| [Desktop](docs/DESKTOP.md)                  | The desktop app, its data folder and updates  |
| [Deploy on a VPS](docs/DEPLOY-VPS.md)       | Hosting on a plain Linux VPS with Docker      |
| [Deploy on Dokploy](docs/DEPLOY-DOKPLOY.md) | Hosting on your own server from GitHub        |
| [Models](docs/MODELS.md)                    | Providers, keys and per-Dot models            |
| [Agents](docs/AGENTS.md)                    | A Dot whose brain is an agent you run         |
| [Connectors](docs/CONNECTORS.md)            | MCP connectors, browser sign-in and grants    |
| [Approvals](docs/APPROVALS.md)              | Modes, what pauses, hand-offs and resumes     |
| [Automations](docs/AUTOMATIONS.md)          | Goals, triggers, parallel work, token budgets |
| [Skills](docs/SKILLS.md)                    | How a job is done, written down once          |
| [Private names](docs/PRIVATE-NAMES.md)      | Names that a hosted model never gets          |
| [Teams](docs/TEAMS.md)                      | Hand-offs between Dots                        |
| [Spaces](docs/SPACES.md)                    | Pages, files and what Dots can save           |
| [Computers](docs/COMPUTERS.md)              | A computer for each Dot                       |
| [Interface](docs/UI.md)                     | The chat, sidebar, themes and accessibility   |
| [Brand](docs/brand/README.md)               | Logo, penguin Dots, their states and colours  |
| [Roadmap](docs/ROADMAP.md)                  | What is done and what is next                 |
| [Changelog](docs/CHANGELOG.md)              | What changed in each release                  |

## FullDots and OpenDots

FullDots was forked from [CopilotKit OpenDots](https://github.com/CopilotKit/OpenDots) at upstream commit `c2569bb` (2 October 2026), and the upstream history is kept in this repository.

|                           | OpenDots at the fork point      | FullDots                                               |
| ------------------------- | ------------------------------- | ------------------------------------------------------ |
| Conversation storage      | Hosted CopilotKit Intelligence  | Local SQLite                                           |
| Web search                | Parallel by default, with a key | Keyless, or through the Dot's own browser              |
| Telemetry                 | CopilotKit telemetry            | Off                                                    |
| Models                    | One provider set in `.env`      | 17 presets, sign-in or encrypted keys, a model per Dot |
| Connectors                | None                            | MCP with browser sign-in and per-Dot grants            |
| Approvals and hand-off    | None                            | Risky actions pause, and you type the secrets          |
| Teams, Spaces with files  | None                            | Hand-offs, files and result cards                      |
| Slack, Automatic Learning | Included                        | Removed (both depend on Intelligence)                  |

OpenDots has kept moving since the fork. FullDots does not merge upstream wholesale; useful changes are ported one at a time, adapted and tested, and listed in the [changelog](docs/CHANGELOG.md). Not ported: dark mode ([#81](https://github.com/CopilotKit/OpenDots/pull/81); FullDots has its own dark and light themes), OpenDots's per-Dot MCP connections ([#52](https://github.com/CopilotKit/OpenDots/pull/52), FullDots has its own connectors), and anything tied to telemetry or the hosted Intelligence service.

FullDots is an independent project, not affiliated with or endorsed by CopilotKit. Thanks to Atai Barkai and the CopilotKit team for OpenDots, and for [CopilotKit](https://github.com/CopilotKit/CopilotKit), [AG-UI](https://docs.ag-ui.com) and [OpenBot](https://github.com/CopilotKit/OpenBot), which FullDots builds on. See [`NOTICE.md`](docs/NOTICE.md).

## Contributing

Bug reports, fixes and tests are welcome. Please read [`CONTRIBUTING.md`](.github/CONTRIBUTING.md) first, and report security problems privately as described in [`SECURITY.md`](.github/SECURITY.md). The [open issues](https://github.com/asasemahmed/FullDots/issues) list what is up for grabs.

## License

[MIT](LICENSE). Copyright (c) Atai Barkai. Copyright (c) 2026 asemabdallah (FullDots modifications).
