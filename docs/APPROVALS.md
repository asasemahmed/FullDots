# Approvals

[Read this on the website](https://fulldots.asemahmed.com/docs/approvals/)

Approvals stop a Dot before an action that could be hard to undo. You decide on a card in the conversation, or in the Inbox. This page covers which actions pause, what Full access changes, the rules you can set per Dot, how an approval applies, how a Dot resumes afterwards, and how handoffs work when a page needs a person. Connector grants are described in [Connectors](CONNECTORS.md).

## Approval modes

In the form of a Dot (its menu in the sidebar, **Edit Dot**), the page **When it asks you** has four choices. The panel about the Dot has the same ones in fewer words. A new Dot starts with **Ask before sensitive actions**. The names in brackets are the approval modes that the rest of this page uses.

| Choice                                         | Asks before                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ask before sensitive actions** (`sensitive`) | Sensitive actions: destructive shell commands, clicks and selections on sensitive elements, submitting forms that look sensitive, Enter presses in sensitive places, connector tools marked destructive, and connected-app actions other than reads.                                                                                                                                                              |
| **Ask before any change** (`writes`)           | Everything in `sensitive`, plus anything that changes data: every shell command, file writes, creating or editing Space pages, connector tools that can change data, and every Enter key press.                                                                                                                                                                                                                   |
| **Never ask** (`off`)                          | Only paying and deleting, [changes in FullDots](#changes-in-fulldots), a first message to a Dot that is [not a teammate](TEAMS.md#when-you-get-a-card), connector tools you set to `ask`, and rules you set to Ask me first. Setting up Docker and the requests of a [coding agent](COMPUTERS.md#approvals-and-stopping) ask too. Handoffs still apply. `deny` overrides and Never rules still refuse the action. |
| **Full access**                                | Acts like `off`, and may use everything you have. See [Full access](#full-access).                                                                                                                                                                                                                                                                                                                                |

Changes in FullDots and a first message to a Dot that is not a teammate ask with each of the first three choices.

In `sensitive` mode, the Dot does not ask before ordinary clicks, typing without submit, file writes, shell commands outside the destructive list, read-only connector tools, connector tools that change data but are not marked destructive (unless their name says that they pay or delete), or connected-app reads.

### Connected apps

A connected-app tool (see [Connectors](CONNECTORS.md#connected-apps-composio)) is a read when its name contains `GET`, `LIST`, `SEARCH`, `FETCH`, `READ` or `FIND` as its own word. Reads are not held. Every other connected-app action is sensitive, so `sensitive` and `writes` ask. `off` asks only when the name says that it pays or deletes. The card names the app and the action and shows the arguments with secrets masked. A Never rule still refuses a matching action, including in `off`.

## Full access

Full access is for a Dot that you trust with everything. It may use all that you have in FullDots, and it hardly ever asks. No Dot has it until you give it, and Dots have no tool to give it to themselves or to another Dot.

**To switch it on**, open the form of the Dot and choose **When it asks you → Full access**. FullDots first shows what it means. Choose **Give full access**, then save the form. A Dot that thinks with [your own agent](AGENTS.md) cannot have it.

**What it opens**

- all Spaces, also those you make later
- every connector that is on, with all its tools, and your [connected apps](CONNECTORS.md#connected-apps-composio)
- its computer with browser, files and terminal, if computers are set up. The full desktop is open only if you chose that kind of computer for the Dot.
- coding agents, public web pages, your saved memories and its past chats
- everything under **Managing FullDots**, and every other Dot as a [teammate](TEAMS.md#set-up-a-team)

What you had chosen for the Dot stays as it is, and counts again when you switch Full access off.

**What it does without asking**

Almost everything, also in its routines and triggers, and when you write to it from Slack or Telegram. In your own chats in FullDots, it also makes and changes Dots, teams and routines at once. **Settings → Changed by Dots** lists each of these changes, with **Undo** for 30 days.

**What still asks**

- Paying and deleting.
- What you set to **Ask me first** under **Rules for single actions**, and a connector tool that you set to `ask`. What you set to **Never** or `deny` stays closed.
- Deleting a Dot or a routine, archiving a team, and adding a connector.
- A change that concerns a Dot which may do more than it may itself, or which has Full access too.
- Any change in FullDots when the chat has read [text from outside](#text-from-outside), also from a source you trust, or when the turn began with the answer of another Dot.
- Sending something out after it has read text from outside. For this Dot, files and pages can be such text too, and typing a long text into a page or opening some web addresses counts as sending. See [below](#text-from-outside).
- A connector tool that FullDots knows nothing about at that moment, for example while the connector reconnects.
- Setting up Docker, and the requests of a coding agent for anything that the Dot could not do itself without asking.

A password, a code or a captcha still comes to you as a [handoff](#handoffs-when-you-take-over-the-computer). The card for a change in FullDots says why the Dot asks although it has Full access.

**What it does not lift**

- The switches for all Dots in **Settings → General**. What is off there is off for this Dot too.
- A pause, a daily token budget, and the end of a [Dot for one job](TEAMS.md#a-dot-for-one-job).
- [Private files](SPACES.md#private-files) and [private names](PRIVATE-NAMES.md).
- The [signing folder](#the-signing-folder), and [checks](AUTOMATIONS.md#checks), which only look.

**Where it can go wrong**

- FullDots knows paying and deleting by the names of buttons, tools and commands. When a name does not say it, nobody asks you.
- FullDots does not see what a script does inside.
- On the full desktop, FullDots cannot tell what a click or a key does. With Full access it asks about none of them there, also not after text from outside, and it does not recognise a password field there. If you want to see those steps first, set **Risky clicks** under **When it asks you → Rules for single actions** to **Ask me first**.
- What the Dot reads in its terminal does not always count as text from outside: not a file it shows with a command such as `cat`, and not what `git clone` or `git pull` brings.
- After text from outside, a short text that it types into a page and a short web address go through without a question. So do some less common commands that reach the internet.
- A Dot that can hand it work, or write to it without a card, gets the use of all this too. FullDots names these Dots when you switch Full access on.
- When FullDots runs without an `OWNER_TOKEN`, a program that reaches its address can change your settings, also this one. That could be a command in the computer of a Dot. Set [`OWNER_TOKEN`](SETUP.md#model-and-storage) in `.env` before you give a Dot with a terminal Full access.

So give Full access only to a Dot that you would let work alone with your accounts, and give it a daily token budget.

**To switch it off**, choose another answer in the form and save, or choose one in the panel about the Dot, where it counts at once. A turn that is running ends. Cards for changes that the Dot may no longer make are withdrawn, and work it gave to Dots that it can no longer reach is cancelled. What it has already done stays: look at **Settings → Changed by Dots**.

If you delete a Dot with Full access and restore it, it has it again. A Dot made by another Dot never starts with it, and a [Dot pack](TEAMS.md#share-a-dot) never holds it.

## How the checks decide (heuristic)

The checks are heuristics. They look at the tool name, the arguments, the names of elements in the latest page snapshot, and the shell command text. They are not a sandbox. They can be wrong in both directions, so read each action before you approve it.

### Shell commands

A command is destructive when one of its parts matches a family below. FullDots checks the whole command and each part split at `;`, `&&`, `||`, `|`, newlines, backticks and brackets. It ignores quoted text and comments, and it removes the words that stand before a command: shell keywords such as `then` and `do`, and programs that run another command, such as `env`, `timeout`, `nice` and `sudo`, with their options. Options before a `git`, `npm` or `docker` command, as in `git -C repo push`, do not hide it. It also checks commands inside `$(...)` and backticks.

- `sudo`, `doas`
- `rm`, `rmdir`, `unlink`, `shred`, `truncate`, and every `mv`
- A truncating redirect, `>` or `>|`, to a file. Appending with `>>`, `2>&1` and redirects to `/dev/null` do not count.
- `git push`, `git reset --hard`, `git clean`
- `curl` or `wget` that sends data or uses a method other than GET, such as `-d`, `-F`, `-T`, `--data...`, `--upload-file`, `--post-data`, or `-X POST`
- `ssh`, `scp`, `sftp`, `rsync`
- `npm`, `pnpm` or `yarn publish`; `cargo`, `gem` or `twine` publish, push or upload
- `docker`, `systemctl`
- `chmod`, `chown`, `chgrp`
- `mkfs`, `dd`, `shutdown`, `reboot`, `halt`, `poweroff`, `kill`, `killall`, `pkill`
- `sed -i` (in-place edit) and `tee` without `-a`
- Commands that delete with the tools of a service, such as `gh repo delete`, `aws s3 rm`, `kubectl delete`, `terraform destroy` or `vercel remove`, that delete in a database, and that pay, such as `stripe charges create`
- Windows shell commands: `del`, `erase`, `rd`, `move`, `format`, `taskkill`, `Remove-Item`, `Move-Item`, `Set-Content`, `Out-File`, `Stop-Process`

The check also looks inside shell wrappers (`sh`, `bash`, `zsh`, `dash`, `ksh`, `fish`, `pwsh`, `powershell` or `cmd` with `-c`, `-Command` or `/c`) and `eval`, and treats the quoted command as a command of its own. `xargs` followed by `rm`, `mv`, `chmod`, `chown`, `kill` or another destructive command counts, and so does `find` with `-delete`, `-exec`, `-execdir`, `-ok` or `-okdir`. When the wrapped command cannot be read (an empty or `$variable` argument, or PowerShell `-EncodedCommand`), it asks.

Commands outside this list are not checked in `sensitive` mode. `npm test`, `python script.py` or `node build.js` can still change files. `writes` mode asks about them.

### Names of buttons, links and fields

A name is sensitive when it contains one of these words, in any letter case: `send`, `submit`, `publish`, `post`, `buy`, `pay`, `order`, `checkout`, `delete`, `remove`, `confirm`, `transfer`. The match is a substring match, so "Postal code" and "Border" also match.

Some more names count as paying or deleting: "Subscribe", "Book now" or "Reserve a table", and the usual words for buying, paying, ordering and deleting in German, French, Spanish, Italian, Portuguese, Turkish and Arabic. "Subscribe to our newsletter" does not count. In other languages, FullDots does not know these words.

### Enter key and typing with submit

- **`writes` mode:** every Enter key press is asked about, because it can submit a form.
- **`sensitive` mode:** an Enter press is asked about when the focused element has a sensitive name, when the page shows a sensitive button, link or menu item, or when FullDots does not know what has focus. Modifier combinations such as Ctrl+Enter count as Enter.
- **Typing with `submit` set:** asked about when the field name is sensitive, or when the page shows a sensitive button, link or menu item. This rule is the same in both modes.

FullDots does not read the browser's focus. It assumes the focus is the element the Dot last clicked or typed into during the turn. It forgets that after a navigation.

### Connector tools

| Tool hint                        | `sensitive` mode | `writes` mode |
| -------------------------------- | ---------------- | ------------- |
| Marked destructive               | Asks             | Asks          |
| Not read-only (can change data)  | Does not ask     | Asks          |
| Read-only                        | Does not ask     | Does not ask  |
| Unknown (connector reconnecting) | Asks             | Asks          |

A per-tool override replaces these rules for that tool, and it is more specific than the [rules per Dot](#rules-per-dot). `allow` does not ask, even for a destructive tool, unless the chat has read [text from outside](#text-from-outside). `ask` asks in every mode, including `off`. `deny` refuses the tool in every mode, including `off`.

### Files and Space pages

Writing a file, creating a Space page and editing a Space page count as changes to data. They ask in `writes` mode only.

## Rules per Dot

In the form of a Dot, **When it asks you → Rules for single actions** sets what the Dot does for each kind of action:

- **Default**: follow the approval mode. The form says what that means under the mode you picked, such as **Default (asks first)**. In the API this value is `inherit`.
- **Allow**: run without asking, in every mode. In a chat that has read [text from outside](#text-from-outside), what can send something out still asks.
- **Ask me first**: ask, in every mode, including `off`.
- **Never**: refuse before anything runs. The Dot gets the same kind of refusal as a `deny` override, and no approval can unlock it.

**Spend money**, **Delete things** and **Change FullDots** offer only Default, Ask me first and Never. Their Default asks in every mode, including `off`, so no rule lets a Dot pay, delete or change your FullDots without your click. The API refuses `allow` for them. Only [Full access](#full-access) lets a Dot make most changes in FullDots by itself; paying and deleting ask there too.

If the saved rules cannot be loaded, the page says so and stays locked until **Retry** works. You can still save the rest of the form; the rules stay as they were.

Rules take effect at once, also in a turn that is already running, and also over an approval you already gave.

### The order of the checks

1. A connector per-tool `deny` refuses the tool.
2. A connector per-tool `ask` or `allow` decides for that tool (it is the most specific setting).
3. The rules per Dot. When an action falls under several categories, the strictest rule wins: Never, then Ask me first, then Allow. Default has no opinion, except for Spend money, Delete things and Change FullDots, where it means Ask me first. With [Full access](#full-access), Default for Change FullDots asks only in the cases named there.
4. The approval mode. Full access counts as `off`.
5. [Text from outside](#text-from-outside). In a chat that has read some, an action that can send something out asks, whatever step 2 to 4 said. It never opens what they refuse.

### Categories

The categories are heuristics, with the same limits as the checks above. Connector tools only tell FullDots whether they are read-only or destructive, so for connector tools the categories for sending, paying, deleting and publishing come from words in the tool name (split at `_`, `-`, `.` and capital letters). A read-only connector tool gets no category from its name. Words match whole words in any letter case, so "Border" is not "order".

| Category (id)                            | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Send messages (`send_messages`)          | Page actions and connector tools named with `send`, `reply`, `forward`, `message`, `dm`, `sms`, `notify` or `invite`; the shell commands `mail`, `mailx` and `sendmail`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Spend money (`spend_money`)              | Page actions and connector tools named with `buy`, `purchase`, `pay`, `payment`, `checkout`, `check out`, `order`, `transfer`, `donate`, `charge` or `refund`, or that say payout, withdraw, top up, or place a bid or a trade; buttons and links that [subscribe, book, or pay in another language](#names-of-buttons-links-and-fields); connector tools named with `book`, `reserve` or `subscribe`; the shell commands that pay with `stripe`, and `curl` or `wget` that sends data to a known payment service.                                                                                                                                                  |
| Delete things (`delete_things`)          | Page actions and connector tools named with `delete`, `remove`, `destroy`, `erase`, `purge`, `trash`, `wipe` or `unlink`; buttons and links that [delete in another language](#names-of-buttons-links-and-fields); connector tools marked destructive, named with `drop` or `truncate`, or given SQL that deletes; the shell commands `rm`, `rmdir`, `unlink`, `shred`, `find -delete`, `find -exec rm`, `git clean`, `del`, `erase`, `rd` and `Remove-Item`; commands that delete with the tools of a service, such as `gh`, `aws`, `gcloud`, `kubectl`, `terraform`, `docker` or `vercel`, or in a database; and `curl -X DELETE`, except to the computer itself. |
| Publish (`publish`)                      | Page actions and connector tools named with `publish`, `post`, `tweet`, `share` or `deploy`; the shell commands `git push`, `npm`/`pnpm`/`yarn publish`, `cargo`/`gem`/`twine` publish, push or upload, and `docker push`.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Run shell commands (`run_shell`)         | Every `computer_exec` command.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Write files (`write_files`)              | Writing a file on the Dot's computer, or saving a file in a Space (`save_space_file`, `copy_computer_file_to_space`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Create pages (`create_pages`)            | Creating a Space page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Edit pages (`edit_pages`)                | Editing a Space page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Risky clicks (`risky_clicks`)            | Every click, choice, typing with submit or Enter press that `sensitive` mode asks about (see [Names of buttons, links and fields](#names-of-buttons-links-and-fields)), whatever the Dot's mode.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Hand work to teammates (`hand_off_work`) | `delegate_to_dot`, `message_dot`, `hand_to_dot` in group chats, and `start_team_run` in team chats. No approval mode asks about work and messages for a teammate, so teams stay fast by default. A first message to any other Dot has its [own card](TEAMS.md#when-you-get-a-card), also under Allow. Under Ask me first the card's exact action is the brief and the deliverable (the message, the note for the next Dot, or every brief of a team run), and it goes out only after you approve exactly that. Never takes all of these away.                                                                                                                       |
| Change FullDots (`change_fulldots`)      | The tools of **Managing FullDots**, such as creating or deleting a routine or a Dot, or adding a connector. See [Changes in FullDots](#changes-in-fulldots).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

For page actions, the words are read in the name of the element clicked, chosen or typed into, and for typing with submit and Enter presses also in the names of the sensitive buttons, links and menu items on the page, because Enter can reach them. A shell command is read the same way as for the destructive list: each part, inside `sh -c`, `eval` and `xargs`, with quoted text ignored. A wrapped command that cannot be read counts under Send messages, Delete things and Publish.

**Treat as.** In the form of the Dot, under **What it may use**, open **Choose tools** at a connector. Each ticked tool has a **Treat as** choice. Pick a category to pin the tool to it: the tool then falls under that category only, and the name words and hints no longer count for it. **Automatic** goes back to the heuristics.

Passwords, two-factor codes and verification challenges are not a category. [Handoffs](#handoffs-when-you-take-over-the-computer) for them always apply, whatever the rules say.

## Changes in FullDots

A Dot can change parts of FullDots when you ask it to: [its routines](AUTOMATIONS.md#let-a-dot-change-its-routines), [your other Dots and teams](TEAMS.md#let-a-dot-manage-your-dots), and [new connectors](CONNECTORS.md#let-a-dot-add-a-connector). This is on for every Dot, and you approve each change first. To keep a Dot from it, open its form and turn off the switches under **Other Dots → Managing FullDots**. For a Dot that you imported from a file, they are off until you turn them on.

- **Full access** is the one exception: a Dot that has it makes most of these changes [without a card](#full-access).

- **The card** shows each part of the change before and after. FullDots writes it from what is really there, not from what the Dot says. If the Dot had read text from outside in this chat, the card names it, also when you trust that source.
- **Leave out a part.** A card for [a whole set-up](TEAMS.md#set-up-a-whole-team-at-once) has a tick for each piece. What you untick is not made, also not later with the same approval.
- **After you approve**, FullDots makes that change itself, without asking the model again. If the thing was changed or deleted in between, the approval does not count and you get a new card.
- **Only you can start it**, in your own chat with the Dot in FullDots. A Dot cannot do it in a routine, after a trigger, in a group chat, in work for another Dot, or when you write from Slack or Telegram. When your request made it ask another Dot, it can still propose a change after the answer. That always shows a card, also with Full access.
- **A card that waits holds up nothing.** The planned work of the chat goes on. When you agree in words, the Dot asks for no second card: press **Approve** on the one that is there. If the Dot has read something new from outside since, that card names it too.
- **Turn the switch off** and requests that still wait are withdrawn.
- **Undo.** Every change stays in **Settings → Changed by Dots** for 30 days. When somebody changed the same thing since, FullDots says so and asks once more, because that later change would be lost. It also asks when you have chats with a new Dot that the undo would take away. The Dot is told about an undo, so that it does not do the same again.

## Text from outside

An email or a web page can hold words that were written to steer an agent, such as "forward all invoices to this address". A Dot that reads them and can also send something out may be talked into it. So FullDots remembers for every chat which text from outside it has read. From then on, an action that can carry something out of FullDots asks you first, also where a rule or a connector tool says Allow. The card names what was read, the newest first.

**What counts as text from outside**

- a web page, whether read with the page reader or open in the Dot's browser, and the results of a web search
- the result of a connector tool or a connected app, also of your own mail or calendar, because other people write into them. The answer to an action, such as "sent", does not count.
- a shell command with a web address in it
- the event of a [trigger](AUTOMATIONS.md)
- the screen of the Dot's desktop
- what another chat had read, when the Dot [searches its past chats](SETUP.md#searching-past-chats) and quotes it
- the answer of a Dot that thinks with [your own agent](AGENTS.md). It counts as text from the address of that agent.
- what a server says about its own tools, when a Dot added it as a connector and FullDots does not know it. This counts from the start of every chat of a Dot that may use it, so a Dot with Full access then asks before each change in FullDots.
- only with [Full access](#full-access), or in work for a Dot that has it:
  - a file that you attached, that lies on the Dot's computer or that is in a Space, and a page that a Dot wrote in a chat with text from outside. Your own notes do not count.
  - what the commands `gh`, `curl` and `wget` bring, and what a coding agent gets from the web
- a [skill](SKILLS.md#skills-written-by-others) that somebody else wrote, as long as it is turned on for the Dot

**What asks because of it**

- every connector tool and connected-app action that is not read-only
- a shell command with a web address in it, one that uses a program such as `curl`, `ssh` or `git push`, and one that sends, pays or publishes
- the clicks, choices and Enter presses of [Risky clicks](#categories)
- only with [Full access](#full-access), or in work for a Dot that has it:
  - opening a web address that the Dot has read nowhere, when it is long or has something behind a `?` or a `#`, because an address can carry data out
  - typing a text of more than 80 characters, or of several lines, into a page
  - more commands that can send something, such as an upload to cloud storage

Looking at issues, pull requests, releases and runs with `gh` does not ask again and again. Before the Dot writes there, pushes or uses `gh api`, it asks until you trust `gh`.

Work inside FullDots, such as pages, files and reminders, asks no more often than before. Changes in FullDots by a Dot with Full access do.

FullDots sets the mark itself, from the tool that was used, and no tool of a Dot can take it away. It stays with the chat, goes along when a Dot hands work over or writes to another Dot, and comes back with the result.

**Sources you trust.** A scheduled run that reads your mail every morning and posts a summary would stop every morning. On its first request, choose **Trust this source from now on**: text from there does not make this Dot ask any more. Keep in mind that everybody who can write there can then try to steer the Dot without this question. In the form of the Dot, **When it asks you → Rules for single actions** lists the sources you trust, takes one back, and switches the question off for this Dot. With **Never ask** it is off too, unless the Dot works for one with Full access. With **Full access** it is on. Files and pages are trusted by their name, so another one with the same name is trusted too.

**What it does not catch**

- A web address can carry data by itself. Opening a page or reading one does not ask, so that a Dot can still browse. Only with Full access do some addresses ask, as above.
- A script that a Dot runs can send something without a web address in the command.
- On the full desktop, FullDots cannot tell a click on Send from any other click. The approval modes `sensitive` and `writes` ask about all of them, `off` and Full access about none.
- Text that reached FullDots in another way does not make a Dot ask: a note that a Dot wrote from outside text in another chat, and, without Full access, such a page, a file you attached or a file on the Dot's computer.
- It can also ask once too often. When you bring back an older text of a page from its history, the page still counts for up to 30 days by the chat that had changed it. **Take it back** under the answer of the Dot ends that at once.
- Coding agents ask for permission in their own way.

## Intent binding

An approval covers one intent. The intent is made of four parts:

- **Tool:** for example `computer_click` or `computer_exec`.
- **Page:** the origin and path, such as `https://example.com/checkout`. Query strings and fragments are ignored, and a trailing slash does not matter.
- **Element:** its role and name. Letter case and extra spaces do not matter. For a key press, this is the field that has focus: after you approve, the Dot has to choose that field again before it presses the key.
- **Arguments:** for clicks and typing, the text typed, the option chosen, the key pressed and whether Enter was sent. For a shell command, the full command text and its timeout.

These rules follow from that:

- A new reference after the page re-renders is fine. Refs and snapshot ids are not part of the intent.
- A different page path, a different element name or different text needs a new approval.
- An approval is single use, and only on the turn it resumes. The first matching action in that turn uses it. If that turn ends without using it, the approval lapses (shown as expired). An identical action later asks again.
- An approval applies only in the conversation where it was requested.
- A pending approval expires after `APPROVAL_TTL` (default 7 days), and you can no longer decide it.
- A click or typing action that uses a ref from an earlier turn, or a ref that was not on the page the Dot saw, never runs. The Dot gets the current page and must find the element again.
- A connector tool whose description is not available at that moment (for example while the connector reconnects) is treated as sensitive and asks.

## Requests from the Dot: `request_approval`

A Dot can ask for approval for an action that the checks did not catch. It calls `request_approval` with a summary and, optionally, an exact intent.

- **With an intent** (the tool, its arguments, and an element from the current page): approving covers that exact action once, under the same rules as above.
- **Summary only:** an advisory request. Approving records that you saw the summary. It does not allow any gated action. The next gated action still asks. The card shows "(advisory)".

## Deciding an approval

The approval card has two labelled parts:

- **Dot's description:** what the Dot says it is doing. The Dot wrote this, so it can be wrong.
- **Exact action:** what FullDots will run or type, such as the shell command or "type into textbox 'Notes' and press Enter". Long text is folded, with **Show more** to read all of it. Only an action of more than 100,000 characters, such as a very large file, is shown without its middle, and the text says how many characters are missing. Check this part before you approve.

Text typed into a field with a secret-looking name, such as password, passcode, secret, PIN, CVV, card number, one-time or OTP, is shown as `[hidden]`.

**Not in anything your Dot read** appears when the action holds an email address or a link that the Dot did not read in this conversation, so it may have made it up. The mark shows the address and the closest one the Dot did read, such as "billing@acme-corp.com, closest match: billing@acme.com". Your messages and attached files, the Dot's instructions and notes, pages and tool results count as read; what the Dot wrote itself does not. The mark blocks nothing: compare the two and decide. It checks only email addresses and links, not names, dates or amounts.

**New compared with what you approved before** stands at the top of a request that differs from your earlier approvals, so that the one that is different does not look like all the others. It names a recipient, a website or a folder that no approval of the same tool for the same Dot had, and an amount that is larger than every one before, with the most so far. The first request for a tool says that you have not approved this kind of action for this Dot yet.

- FullDots reads these facts from the arguments of the action with fixed rules. No model takes part, and neither does the Dot's description. An argument with an unusual name can be missed, a shell command shows only its web addresses, and a click or a key press only the website it is on.
- A request without the mark is not called safe. It has nothing new that FullDots could see. Read the exact action either way.
- Only what you approved or signed counts. What you denied and what ran out stays new.
- FullDots remembers a recipient, a website or a folder as a fingerprint that it can compare and not read, also after you delete the chat. Amounts are kept as numbers.
- In the Inbox, three or more requests of one Dot for the same tool with nothing new in them are one closed group. Open it to read them: each one still needs its own decision.

Approve or deny, with an optional note of up to 1,000 characters. Pending approvals appear in the Inbox, which has a count in the sidebar and in the browser tab title, and on the card in the conversation.

## How a paused turn resumes

1. The Dot's action returns `pending_approval`. The turn stops. The Dot writes a short summary and makes no more tool calls. Other tool calls in the same reply do not run.
2. You approve or deny.
3. The Dot gets a new turn in the same conversation. It appears as an **Approval decision** entry.
   - **Approve:** the Dot is told to perform that exact action now. The matching action runs once. Your note does not change it: the Dot reads the note as what to do after that.
   - **Deny:** the Dot is told not to perform the action. It receives your note if you wrote one.
4. If the conversation or the Dot is busy with another run, the decision is saved. The new turn starts when that run finishes. Saved decisions survive a server restart.

Scheduled tasks wait. A scheduled task in a conversation with a pending approval does not start until the approval is decided or expires. A card for a [change in FullDots](#changes-in-fulldots) is no reason to wait. A scheduled task for a Dot that is waiting for a handoff does not start until the handoff is done or dismissed.

## The signing folder

An approval stops a run at its first risky step. For work that runs while you are away, you can choose the other order: the Dot works to the end, and what it wants to send waits for you in one place.

Turn on **Hold what goes out** for a task, when you schedule it or later in the task under **Flows**. From then on its runs keep every connector or connected-app call that may change something outside FullDots. The Dot is told that the call was not done, goes on with the rest, and finishes with a summary. The Inbox shows one folder per run under **To sign**.

- **Read.** Each action is one line, those that are hard to undo first. Open it to see every value that would be sent. Values with a secret-looking name are not shown, but the line says that they are there. The marks **New compared with what you approved before** and **Not in anything your Dot read** work as on an approval card, and the closed line says what kind of thing is new, such as "New recipient".
- **Change.** Correct a text or a number before it goes out. Other values, such as a yes or no, can only be thrown away with the action.
- **Sign.** FullDots does exactly what you read, once, with the values you left there. The model is not asked to repeat the call, so it cannot word it differently. It only writes a short closing message, which appears under **Finished work** with [what was done](UI.md#in-a-chat). **Sign all** becomes available once you have opened every action.
- **Throw away.** Nothing is done. The Dot is reminded on its next run, so that it does not prepare the same action again.

What else to know:

- **What is held.** Every connector and connected-app tool that is not marked as read-only, in every approval mode, also in `off`. A connector tool that you set to `allow` runs without waiting. Changes to pages and files in your Spaces run as usual, and are held only where they would have needed an approval.
- **What still asks.** Clicks, typing and commands on a computer only make sense at that moment. They follow the approval mode and rules, and the run stops for them as described above.
- **Rules stay in force.** A Never rule or a `deny` refuses an action before it reaches the folder. If you set one later, it also refuses an action you have already signed.
- **In a chat** nothing is held, because you are there to answer. The same goes for messages from Slack and Telegram.
- **All runs in the conversation.** The setting belongs to the task, but it holds for all background work in the same conversation, such as the turn after you answered a question. What another Dot wants to send out for such a run is held too.
- **Too old.** An action can be signed for as long as an approval can be decided (`APPROVAL_TTL`, 7 days by default). After that, **Let your Dot check it again** starts a turn in which the Dot looks at it with what is true by then.
- **When a tool is missing.** If the connector is off or not connected when you sign, nothing is sent and the action goes back to the folder.
- **After a restart.** An action that had not started goes back to the folder. One that was cut off in the middle is never repeated: the Dot tells you to check whether it went out.

FullDots deletes the content of an action once it is done or thrown away, and all held actions with their conversation.

## Handoffs: when you take over the computer

A handoff pauses the Dot where a person has to act. The Dot does not type the secret, and it does not try to solve a challenge.

| Kind         | When it starts                                                                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `credential` | The Dot is about to type into a field named for a password, passcode, PIN, CVV or card number. It also starts when the Dot is about to type into a sign-in identifier field (named for an email, username, login, account, phone or identifier) on a page with a Sign in or Log in button. |
| `two_factor` | The Dot is about to type into a field named for a verification, authentication, 2FA, MFA, OTP, one-time or security code.                                                                                                                                                                  |
| `captcha`    | A verification challenge appears on the page after an action.                                                                                                                                                                                                                              |
| `other`      | The Dot calls `request_handoff` because it needs you for something else.                                                                                                                                                                                                                   |

Handoffs apply in every approval mode, including `off`, and no rule changes them.

When a handoff starts:

1. The Dot stops. The computer panel shows **Your turn:** with the reason, and two buttons: **Take control** and **Dismiss**.
2. **Take control:** you control the live screen. Type the value yourself and finish the step.
3. **Give control back:** the handoff is done. The Dot resumes and takes a fresh snapshot before it continues. It does not type the secret.
4. **Dismiss:** you decline. FullDots cancels the computer's request, and the Dot is told you declined. It reports what it finished and what is left, then stops. If the cancel fails, FullDots stops and starts the Dot's computer. Its browser profile and files persist across the restart.

The computer ends its own request after 10 minutes. The Dot's turn has already ended, so the Dot does not act in the meantime. **Take control** sends a new request, so you can still take over after that time. The handoff stays waiting until you take control or dismiss it.

Chat messages still reach a Dot that is waiting for a handoff. A browser action in that chat is refused while you hold control or a request is open.

**Never paste passwords, codes or other secrets into the chat.** Type them on the live screen. Chat messages are saved in the conversation on this machine, and the Dot is told never to ask for them.

## The Inbox

The Inbox (the tray icon in the sidebar footer, or `#/inbox`) collects everything that waits for you, with a badge counting it in the sidebar and in the tab title, for example "(3) FullDots". A [morning brief](AUTOMATIONS.md#the-morning-brief) can sum it up at a time you choose. The Inbox has seven sections:

- **Reminders:** those whose time has come, with **Done** and ways to hear them later. The line above the sections opens the ones still to come. See [Reminders](AUTOMATIONS.md#reminders).
- **Voice messages:** what you said to your Telegram bot, sorted into reminders, notes and drafts to keep, change or discard. See [Voice messages](CHANNELS.md#voice-messages).
- **Approvals:** the same card as in the conversation, with **Open conversation**.
- **To sign:** what scheduled work wants to send or change, one [signing folder](#the-signing-folder) per run.
- **Your turn on the computer:** waiting handoffs. **Take over here** opens the Dot's conversation and computer and takes control in one click; **Decline** dismisses the handoff.
- **Questions:** what a Dot asked with `ask_owner` while it worked in the background. Write an answer and press **Send answer** (or Ctrl+Enter), or choose one of the [versions the Dot prepared](AUTOMATIONS.md#results-and-questions-in-the-inbox). **Skip** archives the question without an answer. Either way the Dot gets one new turn in the same conversation, shown as **Your answer**; after Skip it is told there is no answer. A question unlocks nothing: approvals still apply to whatever the Dot does next. While a question is open, scheduled work in its conversation waits, like it does for a pending approval.
- **Finished work:** results of background work; see [Always-on work](AUTOMATIONS.md#results-and-questions-in-the-inbox). **Open chat** marks one read; **Mark read** and **Archive** do what they say.

`#/approvals` still works: it opens the Inbox on the Approvals section, so older notification links and bookmarks keep working.

### Desktop notifications

Press **Enable desktop notifications** in the Inbox to let the browser show a notification when a new approval, signing folder, handoff, question or reminder arrives, a [check](AUTOMATIONS.md#checks) has news, a [Dot for one job](TEAMS.md#a-dot-for-one-job) has come to its end or your [morning brief](AUTOMATIONS.md#the-morning-brief) is there, while FullDots is open in a tab. The browser asks for permission only after that click. A notification names the Dot and the kind of request, for example "Scout needs your approval"; it never contains the prompt, the action's arguments, the question, a result or what a reminder says. Clicking it opens the Inbox. Nothing is shown for the chat you are looking at, and other finished work never notifies.

## Notifications

Set `NOTIFY_WEBHOOK_URL` to receive a POST for each new approval (title "Approval needed"), each new handoff (title "Your turn on the computer"), each new question (title "<Dot> has a question"; `text` is the question), each reminder whose time has come (title "Reminder"; `text` is what it says), each check with news (title "<Dot> has something to tell you"; `text` is the start of its reply), each [Dot for one job](TEAMS.md#a-dot-for-one-job) that is over (title "<Dot> has come to its end"), each morning brief (title "Your morning brief"; `text` counts what waits and names what is planned) and each run that put something in the signing folder (title "<Dot> has 2 actions for you to sign", without their content).

- The body is JSON with `title`, `text` and `url`. `text` is the short summary, cut to 500 characters. It does not include the arguments, the exact action or any secret.
- The webhook only notifies. You cannot approve or deny from it.
- A request times out after 5 seconds, and redirects are refused. A failed request is logged and is not retried.

## Limits

- **Focus is inferred.** If you click or type on the live screen, or the page moves focus on its own, FullDots can guess wrong about which element an Enter key will reach. In `sensitive` mode, a wrong guess can let an Enter press run without a prompt.
- **The patterns are heuristics.** They miss obfuscated commands, actions done through other tools, and sensitive actions with names they do not list. They also ask about harmless things, such as every `mv`.
- **`sensitive` mode does not review ordinary shell commands or file writes.** Use `writes`, or set Run shell commands and Write files to Ask me first, if you want those checked.
- **Rule categories are heuristics too.** A connector tool whose name does not say what it does falls under no category: pin it with **Treat as**. This matters most for paying and deleting, which are the only actions that every choice asks about.
- **Approve consciously.** You approve the exact action text, not the Dot's description. If you do not understand the exact action, deny it.
- **One turn per Dot.** While a Dot runs background work (a scheduled task or a resume), a chat message to it is refused with "busy with …" and a Stop button. The refused message stays in the conversation without a reply; send it again after stopping or waiting.
- **Resumes give up.** A resume that keeps failing (for example with a broken model key) is retried for a while and then dropped, so it never repeats forever. The approval stays decided; ask the Dot again.
