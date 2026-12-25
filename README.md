<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/fulldots-logo-light.svg" />
  <img src="docs/brand/fulldots-logo.svg" alt="FullDots" width="320" />
</picture>

<br />

<img src="docs/brand/dot-indigo.svg" alt="An indigo Emperor penguin Dot" width="64" /> <img src="docs/brand/dot-mint.svg" alt="A mint Adélie penguin Dot with headphones" width="64" /> <img src="docs/brand/dot-coral.svg" alt="A coral Rockhopper penguin Dot with glasses" width="64" /> <img src="docs/brand/dot-lilac.svg" alt="A lilac Macaroni penguin Dot in a beanie" width="64" /> <img src="docs/brand/dot-amber.svg" alt="An amber Chick penguin Dot in a scarf" width="64" />

### AI coworkers with their own computers.

Self-hosted and local-first. Bring any model, connect your tools, and approve every risky action.

[![Version 2.5.0](https://img.shields.io/badge/version-2.5.0-4f46e5.svg)](docs/CHANGELOG.md)
[![CI](https://github.com/asasemahmed/FullDots/actions/workflows/ci.yml/badge.svg)](https://github.com/asasemahmed/FullDots/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 24+](https://img.shields.io/badge/node-%3E%3D24-339933.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)
![Status: alpha](https://img.shields.io/badge/status-alpha-orange.svg)
[![M8ven Score](https://m8ven.ai/badge/mcp/asasemahmed-fulldots-1p2yvw)](https://m8ven.ai/mcp/asasemahmed-fulldots-1p2yvw?s=readme)

[Quick start](#quick-start) · [Features](#features) · [How it works](#how-it-works) · [Documentation](#documentation) · [FullDots and OpenDots](#fulldots-and-opendots)

</div>

<br />

![Scout, a research Dot, answers a question and saves the comparison as a table that opens beside the chat](docs/screenshots/chat.png)

<sub>Scout compared five hosts, saved the result into a Space and the table opened beside the conversation. Nothing here left the machine except the model request.</sub>

<br />

**Hire a flock, not a chatbot.** Most AI tools give you one chat box and ask you to trust it. FullDots gives you a small team and keeps you in charge of it.

Each **Dot** is a coworker with a role, a model, the tools you grant it and, if you want, a computer of its own with a browser, files and a shell. You talk to it, hand it standing goals, let it call on its teammates and review what it did. Every Dot is a round penguin with its own colour, species and gear, so a team reads at a glance, and the penguin shows what it is doing right now.

Everything lives in one SQLite file. There are no accounts, no telemetry and no hosted service in the middle; the app talks only to the model providers and connectors you set up.

> [!NOTE]
> FullDots is built for a single owner: there are no user accounts or shared workspaces. It started as a fork of [CopilotKit OpenDots](https://github.com/CopilotKit/OpenDots); see [FullDots and OpenDots](#fulldots-and-opendots).

## What's new in 2.5

Version 2.5.0 makes repeating work faster, and finishes it while you are away.

- **Known by heart.** A task that repeats learns its reading steps and does them without the model, so it gets faster and cheaper by itself.
- **The signing folder.** A Dot works to the end at night, and everything that would go out waits for your signature in the morning.
- **Take it back.** One click undoes what a Dot changed in your Spaces, or only a part of it.
- **Say it once.** "Every Monday at 9, list my open invoices" gives you a card, and one click turns it on. You can ask for reminders and quiet checks in a chat too.
- **Skills, and lessons with proof.** Write down once how a job is done. Or correct a page: the Dot writes one rule from it and shows what that rule would do to its older pages before you keep it.
- **Private names.** A hosted model gets a stand-in instead of your client's name, and you still read the real one.

Dots also ask before they send anything after reading text from outside, a second model takes over when the first is down, and each Dot shows what it costs. The full list is in the [changelog](docs/CHANGELOG.md).

## What's new in 2.4

Version 2.4.0 shows what a Dot had to guess, and helps you pick work up again.

- **What I assumed.** When you leave something open, a Dot lists what it guessed under its finished work. Press **Right**, or change one guess without starting over.
- **Park this.** Press the bookmark in a chat and the Dot writes down where you stopped, the next small step and what is still open.
- **Bring your chats.** Import the export file of ChatGPT or Claude and go on with those chats here. The import itself sends nothing to a model.
- **Job times.** Write down how long a job took. The next time you quote the same kind of job, you see how long the last ones really took.
- **Write while it works.** Your message waits until the turn ends, or goes out at once with **Send now**.
- **Safer sending.** An approval marks email addresses and links that your Dot did not read anywhere.

Triggers can also have "Only if" rules, a Dot that goes in circles stops early, and a schedule goes on after a failed run. The full list is in the [changelog](docs/CHANGELOG.md).

## What's new in 2.3

Version 2.3.0 lets a Dot look up what you told it before.

- **Search past chats.** Turn it on for a Dot, and it can search its own earlier chats and the pages in its Spaces instead of asking you again. It says which chat or page a fact comes from. It is off until you turn it on.
- **Download a whole Space.** All its pages as Markdown files in one ZIP, with subpages in folders.
- **Test an SSH server before you save it.** One click says whether the login works, and what is wrong if it does not.

It also fixes three errors in what the app shows. The full list is in the [changelog](docs/CHANGELOG.md).

## What's new in 2.2

Version 2.2.0 lets a Dot learn a job by practising it.

- **Quiet practice.** A Dot writes its own version of a job you still do yourself, from the notes you choose. You compare the two, and after three judged tries it asks whether it may write the drafts. You can take the job back at any time.
- **Page history.** A page keeps its last 50 versions, with who wrote each one, and you can restore any of them.
- **Files in a message.** Add images and text files with the paperclip, by pasting or by dropping them on the page.
- **Schedules at a time of day,** for example on weekdays at 08:00 in your time zone.
- **Take a conversation with you.** Export it as JSON or copy it as Markdown.

It also fixes fifteen reported bugs. Version 2.2.1 is a security update on top of it, with five more fixes for reported bugs. The full list is in the [changelog](docs/CHANGELOG.md).

## What's new in 2.1

Version 2.1.0 puts FullDots on your desktop.

- **A desktop app** for Windows, macOS and Linux. It runs FullDots on your own computer in a window of its own, keeps your Dots working from the tray, and updates itself. It is the same app as the web version, from the same code. See [Desktop](docs/DESKTOP.md).
- **A calmer window.** A frame, a slim rail of your Dots and one panel for the page. A new chat is one line of text and the message box.
- **One shelf for a Space.** Pages and files together, with tabs by kind, pictures shown as pictures, and who made each item: you or one of your Dots.
- **More for Dot computers.** A full Linux desktop, Codex beside Claude Code, and a page reader that uses the browser you already have.

The full list is in the [changelog](docs/CHANGELOG.md).

## What's new in 2.0

Version 2.0.0 is the first release that feels like a workplace rather than a prototype.

| Before                                              | Now                                                                                                                        |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| One Dot at a time, one chat at a time               | **Teams.** A Dot hands part of a task to the teammate whose role fits, and the answer returns to the same conversation.    |
| Results lived inside chat messages                  | **Spaces with files.** Dots save CSVs, reports and HTML pages, and a card in the chat opens them beside the conversation.  |
| A generic avatar                                    | **Penguin Dots.** Five species, five pieces of gear, nine colours, and live states: thinking, writing, working, waiting.   |
| Work stopped when you closed the tab                | **Always-on work.** Standing goals, webhook and poll triggers, parallel background turns and per-Dot token budgets.        |
| You asked, the Dot answered                         | **Mission control, an inbox and group chats.** See who is busy, what needs you, and `@mention` several Dots into one chat. |
| Searching depended on a service that blocks servers | **Search with the Dot's own browser**, a private SearXNG as a fallback, and a headed browser that captchas far less.       |
| Setting up Docker by hand                           | **Guided setup** for Dot computers. Every command is shown, and nothing runs until you allow it.                           |

The full list, including every ported upstream fix, is in the [changelog](docs/CHANGELOG.md).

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

<table>
<tr>
<td width="50%"><img src="docs/screenshots/dot-look.png" alt="The Dot form, with colour, penguin and gear pickers" /></td>
<td width="50%"><img src="docs/screenshots/mission-control.png" alt="Mission control: six penguin Dots, each with its state, queue and token use" /></td>
</tr>
<tr>
<td><sub><b>Make a Dot yours.</b> Colour, species and gear, then its role, model, connectors and approval rules.</sub></td>
<td><sub><b>Mission control.</b> Who is working, who is waiting on you, and what each Dot has used today.</sub></td>
</tr>
</table>

## A day with your Dots

A walk through what 2.0 is for, using nothing but the features in this repository.

1. **Morning.** Open mission control. Ledger finished a standing goal overnight and found nothing odd; Sage has a plan waiting for your review. One card in the inbox needs you: Pilot wants to publish a post.
2. **Ask.** You tell Scout to compare hosting for a single-owner deployment. It searches with its own browser, reads three pages and saves `hosting-options.csv` into the **Launch week** Space. The card opens a sortable table beside the chat.
3. **Hand off.** You ask Scout for release notes too. It passes that to Quill, who works in a separate conversation and returns the draft to Scout's chat. A lane in the chat shows Quill's progress while it works.
4. **Approve.** Pilot's post pauses on an approval card showing the exact text and destination. You approve that one action, once. A password prompt along the way stops Pilot instead: you take over its live screen, type the secret yourself and hand the screen back.
5. **Evening.** Ledger's budget warning lands in your notification webhook. You pause one Dot, run `npm run backup` and close the laptop. Anything that was waiting for you is still waiting after a restart.

## Principles

**Yours.** One SQLite file holds conversations, pages, files, settings and the audit trail. Keys and tokens are encrypted at rest with AES-256-GCM and never sent to the browser. Back everything up with `npm run backup`, even while FullDots runs.

**Asked first.** Sending, paying, deleting, publishing and destructive commands pause for you. An approval covers that exact action, once, and survives a restart. Dots reach only the Spaces, connectors and tools you grant, and connectors are read-only by default.

**Any model.** Fourteen provider presets, from OpenAI, Anthropic and Gemini to Ollama and LM Studio, plus any OpenAI-compatible server. Each Dot can use its own model.

## Design

FullDots has one look, shared by the app and its website, and it opens in the dark theme.

- **Quiet chrome.** Flat neutral greys, thin rims and no drop shadows. Colour is kept for two things: the Dots, who each have their own, and status, which is always written in words too (amber always means "waiting for you").
- **One typeface.** Geist for text and Geist Mono for code. Both are bundled and served by FullDots itself, so the interface makes no outside requests.
- **A calm chat.** Your messages sit in a solid bubble and answers read as plain text. The message box is a rounded pill whose rim brightens while you type.
- **Mission control at a glance.** Each Dot sits in its own band at the top of its card, with a coloured status pill, its queue and today's tokens.
- **Your choice of theme.** Dark by default; **Settings → General → Appearance** switches to Light or to System. Both themes meet WCAG AA contrast for text, and a test keeps them in step.

![The same Scout chat in the Light theme: a black bubble for your message, the answer as plain text and the saved table beside it](docs/screenshots/chat-light.png)

<sub>The chat at the top of this page, in the Light theme. Everything else on this page is shown in Dark, the default.</sub>

## Screenshots

<table>
<tr>
<td width="50%"><img src="docs/screenshots/spaces.png" alt="hosting-options.csv open in the Launch week Space as a sortable table" /></td>
<td width="50%"><img src="docs/screenshots/connectors.png" alt="The connector gallery with Notion, Linear, Atlassian and Asana" /></td>
</tr>
<tr>
<td><sub><b>Spaces.</b> Pages and files in one place, edited by you and by the Dots you grant.</sub></td>
<td><sub><b>Connectors.</b> Notion, Linear, Atlassian, Sentry, Stripe and more over MCP, signed in with your browser. No OAuth app to register.</sub></td>
</tr>
</table>

## Features

| Area              | What you get                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Interface**     | Dark by default, with Light and System themes; Geist typeface; installs as an app on phones and desktops                                                                     |
| **Chat**          | Pin, retry, branch, edit and resend; attach images and text files; export a conversation as Markdown or JSON, or copy it; `Ctrl+K` search across chats, pages, Dots, prompts |
| **Computers**     | One container per Dot with a browser, files and a shell; live screen, replay, take-over and an audit trail                                                                   |
| **Notes**         | Visible notes of what each Dot remembers about you, which you can read, edit and roll back                                                                                   |
| **Automations**   | Standing goals, schedules, quiet checks, reminders, webhook triggers with signed secrets, connector polls. See [Automations](docs/AUTOMATIONS.md)                            |
| **Budgets**       | Tokens per Dot per day from the provider's own counts, a daily warning and an optional hard budget                                                                           |
| **Limits**        | Steps, time, shell command time and file size, all set in `.env`                                                                                                             |
| **Notifications** | Optional webhook for new approvals, hand-offs and usage warnings (title, text and link only)                                                                                 |
| **Tests**         | 3,832 tests, including a planted-secret leak test that fails if a key reaches a response, log or webhook                                                                     |

## Quick start

**Requirements:** Node.js 24 or newer with npm, and either an API key for a supported provider or a local [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) server.

### From source

```sh
git clone https://github.com/asasemahmed/FullDots.git
cd FullDots
npm ci
cp .env.example .env
npm run dev
```

Open <http://127.0.0.1:5173>, then add a provider in **Settings → Models**. You can also set `OPENAI_API_KEY`, `OPENAI_BASE_URL` and `OPENAI_MODEL` in `.env` and restart. Without a model the app shows a setup screen and never invents replies.

### With Docker

```sh
cp .env.example .env    # set OWNER_TOKEN to a random string of 24+ characters
docker compose up --build -d
```

Open <http://localhost:4310>. The port is bound to loopback, and data lives in the `opendots-data` volume.

### As a desktop app

FullDots Desktop runs FullDots on your own computer in a window of its own, for Windows, macOS and Linux, and updates itself. It is the same app as the web version, from the same code. Download it from the [latest release](https://github.com/asasemahmed/FullDots/releases/latest), or run it from source:

```sh
npm ci
npm --prefix desktop ci
npm run desktop
```

See [Desktop](docs/DESKTOP.md).

### On a server

Deploy on your own server with HTTPS, a domain and automated backups: see [Deploy on a VPS](docs/DEPLOY-VPS.md) for a plain Linux VPS with Docker, or [Deploy on Dokploy](docs/DEPLOY-DOKPLOY.md) to manage it from GitHub.

### Optional extras

- **Dot computers** need Docker. The Computer panel can walk you through it. See [Computers](docs/COMPUTERS.md).
- **Page reader, voice calls and backups** are covered in [Setup](docs/SETUP.md).
- **Connectors** are added in **Settings → Connectors**. See [Connectors](docs/CONNECTORS.md).
- **Slack and Telegram** let your listed owner accounts talk to a Dot and use approval buttons. Set them up in **Settings → Channels**. See [Channels](docs/CHANNELS.md).
- **Spaces** keep pages and files. See [Spaces](docs/SPACES.md).

## How it works

![The web app talks to the FullDots server, which stores data in SQLite, calls model providers and sends every Dot action through an approval gate to connectors, computers and teammate Dots](docs/brand/architecture.svg)

Every turn runs through the server. Before a Dot uses a computer, a connector or a teammate, the approval gate checks the action against that Dot's grants and approval mode. An action that needs you pauses the turn and is recorded, and the turn resumes once you decide. Only one turn runs per Dot at a time, across chat, voice, schedules and resumes, and a Stop button ends it.

## Configuration

All settings live in `.env`. [`.env.example`](.env.example) lists every variable with its default.

| Variable                                            | Purpose                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | The built-in default provider. Add others in **Settings → Models**.                         |
| `OWNER_TOKEN`                                       | Required (24+ characters) when `HOST` is not loopback, and by the Docker setup.             |
| `APP_ORIGIN`                                        | The exact address you open the app at. Browser sign-in for connectors redirects back to it. |
| `DATABASE_PATH`                                     | The SQLite file. Default `data/opendots.sqlite`.                                            |
| `CONNECTOR_SECRET_KEY`                              | Key for stored secrets. If unset, `data/connector.key` is created once.                     |
| `WEB_SEARCH_PROVIDER`, `SEARXNG_URL`                | `duckduckgo` (default), `browser`, `searxng` (your own SearXNG) or `disabled`.              |
| `COMPUTER_BROWSER_MODE`                             | `headed` (default, far fewer captchas) or `headless` for Dot computers.                     |
| `SPACE_FILE_MAX_MB`                                 | Largest file a Space accepts. Default 10, at most 50.                                       |
| `CONNECTORS_ALLOW_STDIO`                            | Lets connectors start local programs. Off by default.                                       |
| `AGENT_TURN_TIMEOUT`, `AGENT_MAX_STEPS`             | How long and how many steps a Dot may take in one turn. Defaults: 90 seconds and 8 steps.   |
| `CHAT_HISTORY_MAX_TOKENS`                           | When older messages of a long chat are summarised for the model. Default 60,000 tokens.     |
| `NOTIFY_WEBHOOK_URL`                                | Optional. Receives a title, text and link for new approvals, hand-offs and usage warnings.  |
| `BACKGROUND_CONCURRENCY`                            | Background tasks running at once (different Dots). Default 4, at most 8.                    |
| `DOT_DAILY_TOKEN_WARN`                              | Tokens per Dot per day before you are warned. Default 2,000,000.                            |
| `TEAM_MAX_DEPTH`, `DELEGATION_TIMEOUT`              | How many hand-offs may chain (default 2) and how long a teammate may work (default 300 s).  |

## Security

- **Your data stays local.** Outbound traffic goes only to your model providers, your search provider, the connectors you add and the pages a Dot reads.
- **Secrets are encrypted.** Model keys and connector tokens use AES-256-GCM. Secrets set in `.env` are read from the environment and never stored or shown.
- **Remote access needs a token.** The server refuses to start on a non-loopback `HOST` without an `OWNER_TOKEN` of 24+ characters.
- **Risky actions wait for you.** Approvals and hand-offs keep you in the loop. The checks are heuristics, not a sandbox; see [Approvals](docs/APPROVALS.md).
- **Stored files cannot run.** HTML a Dot saves previews in a frame with every sandbox restriction on, and scripts are only ever downloads. See [Spaces](docs/SPACES.md#security).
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
  client/    React app: chat, sidebar, Spaces, settings, Dot form, computer panel, penguins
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

| Guide                                       | Covers                                        |
| ------------------------------------------- | --------------------------------------------- |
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

|                           | OpenDots at the fork point      | FullDots                                      |
| ------------------------- | ------------------------------- | --------------------------------------------- |
| Conversation storage      | Hosted CopilotKit Intelligence  | Local SQLite                                  |
| Web search                | Parallel by default, with a key | Keyless, or through the Dot's own browser     |
| Telemetry                 | CopilotKit telemetry            | Off                                           |
| Models                    | One provider set in `.env`      | 14 presets, encrypted keys, a model per Dot   |
| Connectors                | None                            | MCP with browser sign-in and per-Dot grants   |
| Approvals and hand-off    | None                            | Risky actions pause, and you type the secrets |
| Teams, Spaces with files  | None                            | Hand-offs, files and result cards             |
| Slack, Automatic Learning | Included                        | Removed (both depend on Intelligence)         |

OpenDots has kept moving since the fork. FullDots does not merge upstream wholesale; useful changes are ported one at a time, adapted and tested, and listed in the [changelog](docs/CHANGELOG.md). Not ported: dark mode ([#81](https://github.com/CopilotKit/OpenDots/pull/81); FullDots has its own dark and light themes), OpenDots's per-Dot MCP connections ([#52](https://github.com/CopilotKit/OpenDots/pull/52), FullDots has its own connectors), and anything tied to telemetry or the hosted Intelligence service.

FullDots is an independent project, not affiliated with or endorsed by CopilotKit. Thanks to Atai Barkai and the CopilotKit team for OpenDots, and for [CopilotKit](https://github.com/CopilotKit/CopilotKit), [AG-UI](https://docs.ag-ui.com) and [OpenBot](https://github.com/CopilotKit/OpenBot), which FullDots builds on. See [`NOTICE.md`](docs/NOTICE.md).

## Contributing

Bug reports, fixes and tests are welcome. Please read [`CONTRIBUTING.md`](.github/CONTRIBUTING.md) first, and report security problems privately as described in [`SECURITY.md`](.github/SECURITY.md). The [open issues](https://github.com/asasemahmed/FullDots/issues) list what is up for grabs.

## License

[MIT](LICENSE). Copyright (c) Atai Barkai. Copyright (c) 2026 asemabdallah (FullDots modifications).
