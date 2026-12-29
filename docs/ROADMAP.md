# Roadmap

[Read this on the website](https://fulldots.asemahmed.com/docs/roadmap/)

FullDots aims to give always-on AI coworkers with their own computers, app connectors, approvals and teams, while staying local-first, private, model-agnostic and self-hosted. This is what is done and what is next.

| Phase | What the owner gets                                                                                                                                    | Status | Settings it adds                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------ |
| 0     | Working Docker setup, an audit trail, labels on server-started turns, per-Dot pause, `npm run backup`                                                  | Done   | none                                                                           |
| 1     | MCP connectors with presets, browser sign-in and per-Dot tool grants                                                                                   | Done   | `CONNECTORS_ALLOW_STDIO`, `CONNECTOR_RESULT_MAX_CHARS`, `CONNECTOR_SECRET_KEY` |
| 2     | Approvals before risky actions, owner handoff for passwords and codes, resume after restart                                                            | Done   | `APPROVAL_TTL`, `NOTIFY_WEBHOOK_URL`                                           |
| 3     | Standing goals, parallel background work, webhook and poll triggers, token use and budgets                                                             | Done   | `BACKGROUND_CONCURRENCY`, `DOT_DAILY_TOKEN_WARN`                               |
| 4     | Reach your Dots from anywhere: Slack and Telegram chat and approvals, an installable app                                                               | Done   | Settings → Channels                                                            |
| 5     | Teams of Dots: a Dot hands work to a teammate and gets the result back                                                                                 | Done   | `TEAM_MAX_DEPTH`                                                               |
| 6     | Computers that do more: a full Linux desktop, Claude Code and Codex as coding workers, Dots backed by an agent you run                                 | Done   | `COMPUTER_DESKTOP_IMAGE`, `AGENT_ENDPOINT_ALLOWED_HOSTS`                       |
| 7     | Dot computers on a server you own, reached over SSH, while FullDots stays where it is                                                                  | Done   | Settings → Computers, `COMPUTER_SSH_COMMAND`, `COMPUTER_SSH_CONFIG`            |
| 8     | Work that goes on without you and waits for your yes: a signing folder, checks, a morning brief, reminders, versions ready for each likely answer      | Done   | none                                                                           |
| 9     | Work you can check: what a Dot guessed, what a turn really did, taking it back, what is new in a request, text from strangers, private files and names | Done   | none                                                                           |
| 10    | Dots that learn your way: skills, quiet practice, lessons with proof, steps known by heart                                                             | Done   | none                                                                           |
| 11    | A bill you can plan: what each Dot costs, what a run usually costs, limits for a run, a second model for outages                                       | Done   | none                                                                           |
| 12    | Dots that help you run FullDots: a Dot changes its routines, your other Dots and connectors when you ask, you approve it, and can undo it              | Done   | none                                                                           |
| 13    | Dots that work things out between themselves: they write to each other and answer, and one you trust can get Full access                               | Done   | `TEAM_MESSAGES_MAX`                                                            |

## Next

Nothing here is promised, and the order can change.

- **Skills that travel.** [Turn a conversation into a skill](https://github.com/asasemahmed/FullDots/issues/259), [share skills in a Dot pack](https://github.com/asasemahmed/FullDots/issues/258), and [more ready-made ones](https://github.com/asasemahmed/FullDots/issues/254) for more kinds of work.
- **Schedules from your phone.** [Turn on a proposed schedule from Telegram and Slack](https://github.com/asasemahmed/FullDots/issues/260).
- **Less code for the same app.** [One Markdown component](https://github.com/asasemahmed/FullDots/issues/255), and [the old approvals page](https://github.com/asasemahmed/FullDots/issues/256) removed.

Run all of FullDots on a server with the [VPS guide](DEPLOY-VPS.md) or [Dokploy](DEPLOY-DOKPLOY.md).

Guides: [Connectors](CONNECTORS.md) · [Approvals](APPROVALS.md) · [Automations](AUTOMATIONS.md) · [Teams](TEAMS.md) · [Channels](CHANNELS.md) · [Computers](COMPUTERS.md) · [Remote computers](REMOTE-COMPUTERS.md) · [Setup](SETUP.md)

Ideas and help are welcome. The [open issues](https://github.com/asasemahmed/FullDots/issues) list what is up for grabs, and the pinned issue explains how to start.
