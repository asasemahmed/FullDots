# Notice

[Read this on the website](https://fulldots.asemahmed.com/docs/notice/)

## Origin

FullDots is derived from **OpenDots** by CopilotKit (<https://github.com/CopilotKit/OpenDots>). It was forked at upstream commit `c2569bb` ("feat: add Parallel search and extraction to research", PR #15, 2 October 2026). OpenDots is licensed under the MIT License, Copyright (c) Atai Barkai. That notice is kept in [LICENSE](../LICENSE), and the upstream commit history is preserved in this repository.

FullDots is an independent project. It is not affiliated with, sponsored by, or endorsed by CopilotKit. "CopilotKit" and "OpenDots" are names of their respective owners and are used here only to identify the original work.

Selected changes made upstream after the fork point are ported individually; each ported commit names its upstream pull request. See [FullDots and OpenDots](../README.md#fulldots-and-opendots).

The connected-apps session and tool adapter (`src/server/composio.ts`, `src/server/composio-tools.ts`) are ported from CopilotKit OpenDots, which is MIT licensed. FullDots adds the approval gate those files did not have. The key form (`src/server/composio-fields.ts`) follows OpenBot, which is also MIT licensed: which fields are drawn, and the connection body sent to Composio. The agent endpoint check (`src/server/agent-endpoint.ts`) follows OpenBot as well: which addresses are refused, and that every redirect is checked before it is dialled.

## What FullDots changed

Relative to OpenDots at `c2569bb`:

- Conversations are stored by a local SQLite agent runner ([`src/server/sqlite-runner.ts`](../src/server/sqlite-runner.ts)) instead of CopilotKit Intelligence. The runner is adapted from CopilotKit's MIT-licensed `@copilotkit/sqlite-runner` and rewritten for `node:sqlite` with local thread endpoints.
- Voice compute, call receipts and scheduled turns run in process through that runner.
- Parallel web search is replaced by keyless DuckDuckGo search ([`src/server/web-search.ts`](../src/server/web-search.ts)) and the local read-only page reader.
- CopilotKit telemetry is disabled in code ([`src/server/privacy.ts`](../src/server/privacy.ts)). OpenRouter attribution headers are not sent.
- Slack channels and Automatic Learning, which depend on CopilotKit Intelligence, are removed.
- Added: model providers (Settings → Models), MCP connectors with browser sign-in, approvals, owner handoff, one turn per Dot, a live computer view, configurable work limits, an audit trail, an optional notification webhook, a redesigned interface, and a larger test suite. [CHANGELOG.md](CHANGELOG.md) lists them.

## Third-party components

FullDots depends on open-source packages, including CopilotKit, AG-UI, TanStack AI, the Model Context Protocol SDK, Hono, React, Tiptap and Playwright. Each is under its own license; see `package.json` and `package-lock.json`.

The Agent Client Protocol TypeScript SDK and the optional `@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp` adapters are licensed under Apache-2.0. Each adapter is installed on demand inside a Dot computer from its lockfile in `deployment/computers/acp-bridge/adapter` or `adapter-codex`. Its dependencies retain their own licenses and terms.

The interface typefaces are Geist and Geist Mono by Vercel, under the SIL Open Font License 1.1. They are bundled from the `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` packages and served by FullDots itself.

Dot computers use container images built from CopilotKit OpenBot (MIT). See [`deployment/computers/`](../deployment/computers/README.md), which carries OpenBot's license in [`LICENSE.openbot`](../deployment/computers/LICENSE.openbot).

## Third-party art and trademarks

- The company logos in [`src/client/brands/logos/`](../src/client/brands/logos) are trademarks of their owners and are used only to identify those services. Their use does not imply affiliation with or endorsement by any of them. The drawings come from:
  - [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT, Copyright (c) 2023 LobeHub): the model providers and model makers, and Exa, GitHub, Hugging Face, MCP, Notion and Vercel.
  - [SVG Logos](https://github.com/gilbarbara/logos) (CC0): Airtable, Asana, Cloudflare, Figma, Gmail, Google Calendar, Google Drive, monday.com, Netlify, PayPal, Slack, Telegram and Zapier.
  - [Simple Icons](https://simpleicons.org) (CC0): Atlassian, Box, Confluence, Intercom, Jira, Linear, Neon, Prisma, Sentry, Stripe, Supabase, Webflow and Wix.
  - [Context7](https://github.com/upstash/context7) (MIT, Copyright (c) 2021 Upstash, Inc.): its own icon.
- The FullDots logo and the Dot characters in [`docs/brand/`](brand/README.md) are original artwork made for this project. They are released under the MIT License with the code.
