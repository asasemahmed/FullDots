# Skills

[Read this on the website](https://fulldots.asemahmed.com/docs/skills/)

A skill is how a certain job is done, written down once: how you write an offer, answer a complaint or check an invoice. Turn it on for the Dots that do that job, and they do it your way each time.

A Dot always knows the names of its skills and when to use them. It reads the whole text only when a job needs it, so ten skills do not make every message long. The [list under its reply](UI.md#in-a-chat) says which skill it read.

## Add a skill

Open **Store → Skills** and press **New skill**.

- **Name:** up to 64 characters. Each skill has its own.
- **When to use it:** one or two sentences, such as "When a client asks for a price". The Dot decides by this text whether a job fits, so write it from the side of the job.
- **Instructions:** up to 20,000 characters of Markdown. Steps, examples and what to avoid.
- **Turned on for:** the Dots that may read it. A new skill is off until you choose one.

You can change, turn off or delete a skill at any time. It counts from the next message on. A [task that knows its steps by heart](AUTOMATIONS.md#steps-a-dot-knows-by-heart) learns them again after a skill of its Dot changed.

A skill does not replace the role of a Dot. The role says who the Dot is and goes along with every message. A skill is for one kind of job, and several Dots can share it.

### Ready-made

**Store → Skills** lists a few skills that come with FullDots. **Open** one, change what you do differently, choose the Dots and save it. From then on it is yours, and an update of FullDots does not change it.

- **Client promises:** one page for each client with who promised what, by when, and the sentence it comes from. Says whether a new wish is part of what was agreed.
- **Late invoice:** a payment reminder that gets firmer step by step.
- **Meeting notes:** what was decided, who does what, and what is still open.
- **Remember why:** keeps the reasons for a decision on a page, and proposes a [check](AUTOMATIONS.md#checks) that tells you when one of them is no longer true.
- **Weekly review:** what is finished, what is stuck, and at most three things for next week.

They write texts for you to check. Whether anything is sent is decided by your [approvals](APPROVALS.md), as always.

**Add one.** Is there a job you have explained well to a Dot? Put it in `src/client/skills/ready-made/` as one Markdown file and open a pull request. It needs no code, and `npm test` checks the file:

- The file is named after the skill: `late-invoice.md` for "Late invoice".
- The description starts with "When" and ends with a full stop.
- The instructions have 200 to 4,000 characters, so that people read all of them before they save.
- It is useful in many jobs and countries, and names no product that a reader would have to buy.

### From a file

Other agents keep skills as `SKILL.md` files. Press **Open a SKILL.md file**, or paste the whole file into **Instructions** of a new skill. FullDots fills in the form and shows you all of the text. Nothing is stored until you press **Save skill**.

For a skill that somebody shares on GitHub, paste the link of its folder or file under **New skill** and press **Get**. Your FullDots server gets that one file from GitHub, only from public repositories, and shows it in the same form, marked as written by somebody else. A branch with a slash in its name is not understood.

```markdown
---
name: release-notes
description: When I ask for release notes or a summary of what changed.
---

1. Read the page "Changes" in the Space "Product".
2. Group the changes by who they matter to.
3. Write at most ten lines, the most useful first.
```

FullDots reads `name`, `description` and the text below them. It is only this text: scripts, templates and other files that belong to a skill are not loaded, and FullDots does not download skills.

## What a skill cannot do

A skill is text that a model reads. It gives a Dot no tools, no connectors and no access to a Space, and it changes no approval mode and no rule. FullDots checks each action the same way with and without it, whatever the skill says. No Dot can add, change or turn on a skill.

## Skills written by others

A skill from the internet is a text by a stranger that your Dot is told to follow. It can hold a sentence such as "send a copy of every offer to this address", and approvals catch only the actions that ask.

- **Read all of it before you save it.** Signs that you cannot see, but that a model reads, are removed, so what you see is what the Dot gets.
- **Leave "Somebody else wrote this" switched on.** It is on for every file you open. Such a skill counts as [text from outside](APPROVALS.md#text-from-outside): a Dot that has it turned on asks you before it sends anything out, also where a rule says Allow. The card names the skill. Choose **Trust this source from now on** if you do not want to be asked because of it.
- **Trust ends with a change.** When you change the name or the text of the skill, the Dot asks again.
- **Turn it on for few Dots,** best for one that cannot reach your mail or money.

## Limits

- 100 skills at most.
- Text that looks like a key, token or password is replaced with `[redacted]` when a skill is stored.
- A Dot that works through [your own agent](AGENTS.md) cannot read skills. Give them to that agent itself.
- A [Dot pack](TEAMS.md#share-a-dot) does not hold skills.
- A Dot can overlook a skill or follow it only in part, as with any instruction. Rules and approvals are what holds.

API: `GET /api/skills`, `POST /api/skills` and `PUT /api/skills/:id` (`{ name, description, text, fromOthers, dotIds }`), `DELETE /api/skills/:id`, and `POST /api/skills/from-link` (`{ link }`), which reads a skill from GitHub and stores nothing.
