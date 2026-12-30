# Changelog

[Read this on the website](https://fulldots.asemahmed.com/releases/)

All notable changes to FullDots are listed here. The project follows [Semantic Versioning](https://semver.org), and releases before 1.0 may have changed without notice.

## Unreleased

### Added

- **Turn a chat into a skill.** When a Dot has done a job the way you like, choose **Save as a skill** in the **…** menu of the chat. The Dot writes down how it was done in the end, with your corrections in the steps, and you get that in the form of a new skill. You read it, change it and save it. Nothing is stored before that. When the chat has read text from outside, such as an email or a web page, the form says so and the skill counts as written by others. See [From a chat](SKILLS.md#from-a-chat) ([#259](https://github.com/asasemahmed/FullDots/issues/259)).
- **Health Vietnam in the Store.** A connector with health guides, calculators and a directory of clinics in Vietnam. It needs no sign-in and can only read. See [Presets](CONNECTORS.md#presets).

### Fixed

- **Reading further up in a chat.** When a Dot finished its reply, the chat jumped to the end and you lost your place. Now it stays where you read, and goes to the end when you are there already or send a message ([#311](https://github.com/asasemahmed/FullDots/issues/311)).

## 2.16.0 (2026-12-29)

Your Dots can write to each other and answer, you can give a Dot you trust Full access, and you connect a service with one click in the chat.

### Upgrading from 2.15.1

Nothing to set. On a server, pull the new version, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

- **The Dots you have.** Where none of the three switches under **Managing FullDots** was on, all three are on now. This also goes for Dots that you imported from a file before. Where you had turned on one or two, only those stay on. Everything else about your Dots stays as it was, and none has Full access.
- **Dots from a file.** A Dot that you import from now on starts with the three switches off.

### Added

- **Dots write to each other.** "Write the offer, ask Critic what is weak in it, and improve it until Critic is happy." The Dot writes to the other one, the answer comes back by itself, and it can write again. The two go on in the same chat, so they remember what was said. You see each message and each answer in the chat, and one result in the Inbox at the end. See [Dots that write to each other](TEAMS.md#dots-that-write-to-each-other).
- **You decide who writes to whom.** A Dot writes without a card to the Dots you ticked under **Can hand work to**, to the members of a team it leads, and to a Dot it made itself. For any other Dot you first get a card with the whole message. After 20 messages and hand-offs for one request, the Dot sums up and asks you how to go on. On a server, `TEAM_MESSAGES_MAX` changes that number.
- **Full access for a Dot you trust.** It is a new choice under **When it asks you** in the form of a Dot. The Dot may then use all your Spaces and connectors, its computer, coding agents, your memories and its past chats, and work with every other Dot. It hardly ever asks, also in its routines and in Slack or Telegram. It still asks before it pays or deletes, adds a connector, or sends something out after it has read text from outside. It is off for every Dot until you switch it on. Read first [what it opens, what still asks and where it can go wrong](APPROVALS.md#full-access).
- **Connect a service in the chat.** Tell a Dot to connect something, and a card opens. Sign in, paste a key or token, or choose a service from the Store or the address of your own MCP server. One click is enough, and the Dot goes on with your work. Before, the card led to a page in the Store. The key goes from the card to FullDots, and never into the chat or to the model. A Dot can now also ask for a connector you already have. See [Let a Dot add a connector](CONNECTORS.md#let-a-dot-add-a-connector).

### Changed

- **Every Dot can help you run FullDots.** When you ask it to, a Dot changes its routines, your other Dots and teams, and your connectors. This was off until now, and is on also for the Dots you have. You still approve each change on a card, and **Undo** works for 30 days. To switch it off, open the form of the Dot and turn off the switches under **Other Dots → Managing FullDots**. See [Changes in FullDots](APPROVALS.md#changes-in-fulldots).
- **Simpler settings for a Dot.** **Edit Dot** is now one short page, with a row for each topic that says what is set and opens a page of its own. The rules are under **When it asks you**, where **Inherit** is now called **Default**, and export and delete are under **Advanced**. **Save changes** now also saves a note that you typed there.
- **A new Dot made by a Dot** gets the model and the backup model of the Dot that made it, no longer the default model. The card names the model when it is not the usual one.

### Security

- **Slack and Telegram can no longer change FullDots.** A message there could make a Dot propose changes to its routines, your other Dots and your connectors. Now this works only in a chat in FullDots, as the docs said, and the Dot tells you so. See [What a Dot can do from here](CHANNELS.md#what-a-dot-can-do-from-here).
- **Paying and deleting are recognised in more cases.** Dots now also ask before buttons such as "Subscribe" or "Book now", before the usual words for paying and deleting in seven more languages, before commands that delete in the cloud or in a database, and before more connector tools. Payouts, withdrawals, top-ups, bids and trades count as spending money. This holds for every choice, also for **Never ask**. FullDots still goes by names, so it can miss one.
- **Text from outside** is noticed in more places. A Dot that quotes one of its past chats now also takes over what that chat had read, and the results of connector tools that read messages or posts now count too. So does the answer of a Dot that thinks with your own agent.
- **Hold what goes out** now also holds what another Dot wants to send for the same run.

### Fixed

- **Work that went on to a third Dot.** The first Dot got "I asked Writer" as the result, and never the real answer. A Dot in the middle now reports only when it has its own answers. Its lane says whom it waits for.
- **Stop on a Dot that reads a result** did not last: the same turn could start again by itself. Now it stays stopped. **Stop** on the work of another Dot also closes the card or the question that waits in its chat.
- **"Thread already running".** A message or a routine that came due in a chat where a turn had just ended failed with these words. It now simply runs next.
- **Answers during a voice call.** When a teammate finished its work while you were talking, the note about the call was lost. The answer now waits until the call is over. A call that was cut off by a restart is shown as failed.
- **Short results of a teammate** keep their links and lists, and the links can be seen.
- **A card that ran out** in a teammate's chat left the work open for good. The Dot that asked now hears that you did not answer.

### Good to know

- A Dot that may change FullDots gets about 2,000 tokens of instructions for it in each turn of your own chats with it. Switches that you turn off save their part. Writing to other Dots takes about 300 more, also in routines.
- When you ask for a schedule in a chat, the card now has **Approve** in place of **Turn on** and **Change**. The old card comes only from a Dot whose switch **Routines** is off.
- FullDots 2.15.1 does not know Full access. If you go back, a Dot that has it acts with its other settings again and asks as before. In a chat where a Dot had read a file or used `gh` or `curl`, that version also asks before something goes out. The switches under **Managing FullDots** stay on, and each change shows a card. When you update again, Full access is on for that Dot again.

## 2.15.1 (2026-12-29)

A new install window on the Mac, and updates that an unsigned Mac app cannot install are no longer downloaded.

### Upgrading from 2.15.0

Nothing to set. On a Mac, download the new version and drag it into Applications again. On a server, pull `v2.15.1`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Changed

- **A new window for installing on a Mac.** It shows the way from FullDots to the Applications folder, on a sharp picture with the Dots. While the app is not signed, it also says how to open it the first time.

### Fixed

- On Macs with an Intel processor, the picture in that window could be missing.
- A Mac app that is not signed downloaded each new version again and again, and could not install it. It now shows the link to the download instead.

## 2.15.0 (2026-12-28)

A Dot can ask you with buttons or a short form, and you answer with a click.

### Upgrading from 2.14.1

Nothing to set. On a server, pull `v2.15.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Answer with a click.** When a Dot needs something from you, it can ask with buttons or a short form at the end of its reply. A click sends the answer as your message, and you can always type instead. See [Answer with a click](UI.md#answer-with-a-click).
- **It stays a question, not an approval.** What a Dot sends, buys or deletes still needs its own card. Fields for passwords and keys cannot be filled in, and an address that you only clicked is not taken for one that you gave.

### Changed

- The setting **Tables and charts in replies** is now called **Tables, charts and forms in replies**, and turns both on or off.

### Good to know

- The instructions for drawings and questions are now about 650 tokens in each turn, up from 500.
- FullDots 2.14.1 and older do not know these questions. If you go back, a reply that holds one shows it as text or code.

## 2.14.1 (2026-12-28)

Fixes and small improvements for routines, managed Dots, connectors and teams, after a review of the last four releases.

### Upgrading from 2.14.0

Nothing to set. On a server, pull `v2.14.1`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Security

- **Connectors.** A connector server on the internet could make FullDots send sign-in requests to programs on your own computer; FullDots now refuses them. Extra headers of a connector, such as an API key, now go only to the connector's own address, and no longer to a sign-in server at another one. When a link in a chat opened a second connector while the page of another one was open, a key you pasted could be saved to the first one. It now goes to the connector you see.
- **New Dots.** A Dot made by another Dot now keeps to the same **Never** and **Ask me first** rules and the same daily budget as that Dot, and the card says so. Before, it started without them.
- **Cards for Dots and teams** now also say what your **Allow** rules let a Dot do without asking, for example "send messages without asking you".

### Fixed

- **Routines go on after a break.** A repeating routine that was cut off by a restart, a pause or a changed setting never ran again until you retried it, and nothing told you. The run that was cut off is still not repeated, but the schedule goes on. When FullDots itself stopped in the middle of such a run, a message in the Inbox says so.
- **Waiting cards no longer stop routines.** While a card for a change in FullDots waited for your answer, the planned work of that chat stood still. A question of a Dot that you had deleted could block a chat too.
- **Deleting a chat** left its routines behind, without a chat to run in. They are now deleted with it, and FullDots says how many before you confirm.
- **Cards for routines.** When you agreed in words instead of pressing **Approve**, the Dot could make a second card, and approving both made the routine twice. "Only five more times" could end a routine at once, because the limit counts all earlier runs. Days that were asked for together with an interval were left out without a word. The card did not say when a routine moved to another time zone, or that **Run now** also turns a stopped schedule on again.
- **A Dot for one job** lost its last piece of work when its tokens or its days were used up. Now the result arrives first, and then the Dot is paused. One long job stops near the limit and sums up what it has. When the job is over, your Inbox tells you, and the sidebar says **Its job is over**.
- **Try it first** showed no answer on the card in the Inbox. Now both cards show it, with the job it belongs to.
- **Undo of a new team or Dot** took your chats with it away without a word. FullDots now asks once more when you have already used it. **Changed by Dots** no longer offers Undo for a Dot that is gone for good.
- **Your answers on a card.** What you unticked was ticked again after a reload or in the Inbox. A note that you wrote with **Approve** never reached the Dot; now the Dot follows it in what it does next.
- **Deleting the Dot whose chat was open** left an error at the top that came back every few seconds.
- **Deleting a model provider** that a Dot under **Deleted Dots** still needs is refused now. After Restore, the chats of that Dot went to another provider.
- **Connectors that do not work.** A Dot was not told when one of its connectors was signed out while another one worked. It now knows which one and why. Errors are one short sentence instead of a whole web page, also when a browser sign-in cannot start. A key that a service refused is tried again after an hour instead of every minute, and at once when you save, test or reload.
- **The page of a connector** could show an old state after you came back to it. A change to browser sign-in deleted the key you had pasted without asking; now FullDots asks first.

### Changed

- **Plan work once.** A Dot that may change its routines can plan work for one later time within a week, such as "Tomorrow at 9". If that run fails, it waits for you.
- **Cards for routines** also say when the routine runs next. **Open** beside **Undo** takes you to the routine in **Flows**. A Dot can also see why its routine did not run, so you can ask it.
- **Restore a Dot.** Right after you delete a Dot, a line at the top offers **Restore** for some seconds. A Dot you restore answers in Slack or Telegram again by itself, and FullDots tells you when that is not possible. When you delete a Dot that has a computer, FullDots says that the files and sign-ins on it stay, and how to delete them.
- **Set up a team.** A button under the reply opens the new team. Long roles on a card show their start, with **Show the whole role**. You can stop a try of a new role. A team that you took back no longer counts towards the five new Dots a day, and a Dot that may not set up a team tells you which switch to turn on.
- **Add a connector.** For most services, the page for a token links to the place where you make it and says what to choose there. After you connect a service for a Dot, the page says that the Dot goes on, with a link back to the chat. A Dot that you ask for Gmail or Google Drive now knows that you can add them yourself, and what is needed.

### Good to know

- A routine that shows **Interrupted** from before this update stays off until you retry it in **Flows**.
- A routine at a time of day that ends after one run now counts as work for that one moment: when the run fails, it waits for you, and no longer tries again at the next time.
- FullDots 2.14.0 does not go on with a routine that was cut off. If you go back to it, look in **Flows** for routines that show **Interrupted** and retry them.

## 2.14.0 (2026-12-28)

A Dot can draw tables, comparisons, key numbers and charts in its reply.

### Upgrading from 2.13.0

Nothing to set. On a server, pull `v2.14.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Tables and charts in replies.** Ask a Dot to compare three offers or to show how a year went, and it draws the answer in the chat while it writes: a table you can sort, a comparison with its recommendation marked, key numbers, bars or a line. They fit light and dark, a phone, and Arabic and Hebrew. See [Tables and charts in replies](UI.md#tables-and-charts-in-replies).
- **The same facts as text everywhere else.** Copy, read aloud, search, a Markdown export, a page from the chat, Slack and Telegram get a table or a list in place of a drawing.
- **A setting for each Dot.** **Tables and charts in replies**, under **Model** in the form of a Dot. It is on for models from a provider, and off for a model on your own computer until you turn it on.

### Good to know

- The instructions for drawings add about 500 tokens to each turn in a chat. Choose **Off** for a Dot that never needs them.
- FullDots 2.13.0 does not know drawings. If you go back to it, a reply that holds one shows it as code.

## 2.13.0 (2026-12-28)

A Dot can set up a whole team for you, and you can try a new Dot before you agree to it.

### Upgrading from 2.12.0

Nothing to set. On a server, pull `v2.13.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **A whole team on one card.** "Set up a team for my newsletter" gives you the Dots, their routines and the team in one card. Untick what you do not want, and the rest is made in one step. One **Undo** takes it all away again. See [Set up a whole team at once](TEAMS.md#set-up-a-whole-team-at-once).
- **Try it first.** Before you agree to a new Dot or to another role, give it a small job on the card and read the answer. It can look things up on the web, and saves and sends nothing. See [Try a role before you agree](TEAMS.md#try-a-role-before-you-agree).
- **A Dot for one job.** It stays for some days, or until it has used so many tokens. Then FullDots pauses it, and you keep it or delete it. See [A Dot for one job](TEAMS.md#a-dot-for-one-job).
- **Ask how a Dot is doing.** A Dot that manages your Dots can see their last 30 days: failed runs, what you did not approve and why, tokens and cost. It can then propose a better role. See [Ask how a Dot is doing](TEAMS.md#ask-how-a-dot-is-doing).

All of this needs the switch **Managing FullDots → Other Dots and teams** in the form of the Dot that you ask. It is off until you turn it on.

### Good to know

- FullDots 2.12.0 does not know about Dots for one job. If you go back to it, they stay and are not paused at their end. A whole set-up shows there as deleted in **Changed by Dots**, and cannot be undone.

## 2.12.0 (2026-12-28)

You can paste the key of a connector into the app, and a Dot can add a connector when you ask it to.

### Upgrading from 2.11.0

Nothing to set, and keys in `.env` go on working. On a server, pull `v2.12.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Paste a key for a connector.** A token or an API key goes into the page of the connector, without `.env` and without a restart. FullDots encrypts it, shows its last four characters at most, and sends it only to the address you pasted it for. A variable in `.env` still works. See [Paste a key](CONNECTORS.md#paste-a-key).
- **A Dot can add a connector** when you ask it to: "Connect my Linear and tell me what is due this week." Turn it on in the form of the Dot under **Managing FullDots → Connectors**. A card shows the address and how the service signs in, and you approve it. You sign in or paste the key on a page of FullDots, and the Dot goes on by itself. Only that Dot gets the connector, with the tools that only read. See [Let a Dot add a connector](CONNECTORS.md#let-a-dot-add-a-connector).

## 2.11.0 (2026-12-28)

You can delete a Dot, and a Dot can manage your other Dots when you ask it to.

### Upgrading from 2.10.0

Nothing to set. On a server, pull `v2.11.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Delete a Dot.** **Delete Dot…** is in the menu of each Dot and in its form. It says what goes along first. For 30 days the Dot waits in **Settings → Deleted Dots**, and **Restore** brings it back with its chats, routines and teams; then it goes for good. Pages stay. See [Delete a Dot](UI.md#delete-a-dot).
- **A Dot can manage your other Dots** when you ask it to: make one, change its role or name, pause, resume or delete it, and put Dots in teams. Turn it on in the form of the Dot under **Managing FullDots → Other Dots and teams**. You approve every change on a card that shows the whole role and what that Dot may do, and **Undo** works for 30 days. A Dot can never give a Dot a connector, a computer or a freer approval mode, or anything it does not have itself. See [Let a Dot manage your Dots](TEAMS.md#let-a-dot-manage-your-dots).
- **Who wrote a role.** The form and the panel of a Dot say when another Dot wrote its role, and which text from outside that Dot had read before.

### Good to know

- FullDots 2.10.0 does not know about deleted Dots. If you go back to it, they are in the list again and their routines run, so restore or delete them for good first. **Changed by Dots** does not open there while it lists a change of a Dot or a team.

## 2.10.0 (2026-12-28)

A Dot can change its own routines when you ask it to, and you can undo it.

### Upgrading from 2.9.3

Nothing to set. On a server, pull `v2.10.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **A Dot can change its own routines** when you ask it to: create, change, pause, resume, run and delete the work it does by itself at set times. Turn it on in the form of the Dot under **Managing FullDots → Routines**. A card shows every change before and after, in every approval mode, and FullDots makes exactly what you approved. See [Let a Dot change its routines](AUTOMATIONS.md#let-a-dot-change-its-routines).
- **Undo for 30 days.** What a Dot changed in FullDots has **Undo** under the reply, and all of it is in **Settings → Changed by Dots**. A deleted routine comes back too.
- **Edit text and Delete** for each piece of planned work in **Flows** and **Schedule**. Until now its text was fixed, and it could only be cancelled.

### Changed

- **Help opens the website.** What's new, Guides, and the help links in Settings lead to [fulldots.asemahmed.com](https://fulldots.asemahmed.com/docs/), where the guides have a search. **Problems and fixes** takes the place of **Report a problem**, and says how to report one.
- **Flows says when a Dot wrote the text** of a piece of planned work, also of one it proposed and you turned on. An email address or a link in it does not count as yours until you choose **I have read it, keep it**.
- An approval that waits in the Inbox now shows which text from outside the Dot had read, as the card in the chat does.

## 2.9.3 (2026-12-28)

A page for problems, eight short guides, and a lock screen that fits the window.

### Upgrading from 2.9.2

Nothing to set. On a server, pull `v2.9.3`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Problems and fixes**: one page with what you see, why it happens and what to do, from the Windows and macOS notices to a server that does not start. It takes the place of the troubleshooting parts of six guides, which now lead there. See [Problems and fixes](PROBLEMS.md).
- **Eight short guides with pictures**: [install](guides/install.md), [connect a model](guides/connect-a-model.md), [your first Dot](guides/first-dot.md), [work that runs by itself](guides/routines.md), [approvals and the Inbox](guides/approve-and-inbox.md), [teams](guides/first-team.md), [a server](guides/run-on-a-server.md), and [updates and backups](guides/update-and-back-up.md).

### Changed

- An install counter that comes with a dependency (`@scarf/scarf`) is switched off for `npm ci` and Docker builds. The desktop app never had it.

### Fixed

- **Approvals** in the form of a Dot said that sending always waits for you. With the start setting, a connector tool that sends asks only when it is marked as risky. The form now says so, and [the guide](guides/approve-and-inbox.md#how-often-it-asks) shows how to see every message first.
- **The lock screen of a server** fills the window. In the light theme it was a grey band on a white page.
- The guide for a VPS said to use `docker compose restart` after a change in `.env`. That does not read the file again; `docker compose up -d` does.

## 2.9.2 (2026-12-28)

The new version shows as soon as an update is done.

### Upgrading from 2.9.1

Nothing to set. On a server, pull `v2.9.2`, then run `npm ci` (from source), or rebuild or pull the images, and refresh the page in your browser once. The Dot computer images have not changed.

On Windows, the update to 2.9.2 is still done by the version you have. If it stays at "Downloading an update: 100%", quit FullDots from the tray icon and open it again.

### Fixed

- **The old version after an update**: FullDots had updated, but its window could show the page of the version before, and that version's number in **Settings → About**, until it was refreshed. The desktop app now drops the saved page when its version changes, and the server tells browsers to ask for a new one, so a self-hosted FullDots shows an update at once too.
- **Updates on Windows** could stay at "Downloading an update: 100%" when the new version was installed already and an older one was running. FullDots now says to quit it from the tray icon and open it again.

## 2.9.1 (2026-12-28)

Real company logos, shorter Models and Connectors pages, and no more empty space below a chat.

### Upgrading from 2.9.0

Nothing to set. On a server, pull `v2.9.1`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Changed

- **Settings → Models** and **Store → Connectors** are much shorter. What you have is one list with its state and next step on the right; what you can add stands below it. Models sorts the providers by what you need for them: an account, an API key, or your own computer.
- **Real logos** of OpenAI, OpenCode, Groq, xAI, OpenRouter and every other company, in both themes. They also show in the model picker, on a provider's page, in Model prices, Channels and Import. Where a provider serves the models of many companies, each model has the logo of who made it.

### Fixed

- **Empty space below a chat**: once a Dot had done something, you could scroll the chat away into an empty panel, further with every message. An open list of computer steps did the same.
- **What a Dot did**, listed under its reply, came up half hidden behind the message box, with **Take it back** out of sight. The chat now goes on to it.
- A connector of your own took the logo of a service whose name was only part of its address: Dropbox looked like Box.
- **Images** stood below its own checkbox in a provider's list of models.

## 2.9.0 (2026-12-26)

Your Dots can work on your OpenCode Go plan.

### Upgrading from 2.8

Nothing to set. On a server, pull `v2.9.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **OpenCode Go** is a provider: your Dots work on your Go plan. Sign in with your browser, or paste a key. Its page shows how much of the 5-hour, weekly and monthly limits is used, and a Dot says so when one is reached.
- **OpenCode Zen** takes the same sign-in, and lists Claude, Gemini, Qwen and MiniMax models too.

### Fixed

- **OpenCode Zen** listed Big Pickle, a free model that OpenCode refuses to every other app.

## 2.8.2 (2026-12-26)

Updates on Windows that finish by themselves.

### Upgrading from 2.8.1 or older

An older FullDots on Windows still has the old updater. If it offers **Download** instead of **Restart**, quit FullDots from the tray icon and run `FullDots-2.8.2-Setup.exe` once. Your chats stay. Later updates install themselves.

### Fixed

- **Updates on Windows** stopped when the download stalled, and FullDots then sent you to the releases page. The download goes on where it stopped, also after FullDots was closed, shows how far it is, and ends with **Restart**.

## 2.8.1 (2026-12-26)

The first 2.8 you can install. 2.8.0 has no installers and no images, because its package list missed two entries. If you run from source, skip 2.8.0: its `npm ci` stops with an error.

### Fixed

- **`npm ci` and the Docker builds** stopped with "Missing: @emnapi/core from lock file".

## 2.8.0 (2026-12-26)

Replies that say what happened, code and formulas you can read, and a Store that gets you to the end.

### Upgrading from 2.7

Nothing to set. On a server, pull `v2.8.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **Code in colour, with a copy button**, formulas, and Mermaid diagrams drawn in the chat. A diagram is a picture that cannot load anything from another server.
- **Arabic and Hebrew** run from the right, part by part, in replies and in the message box. Code stays from the left.
- **Read aloud** under a reply. It uses only voices installed on your computer, so the text goes nowhere.
- **Describe a Dot** in one sentence and your model writes its name and role, or start from one of the ready-made Dots. Both only fill in the form.
- **A skill from GitHub**: paste its link in **Store → Skills**, read it, save it.
- **Dots that may use it**: give a connector to your Dots on its own page.
- A long text pasted into the message box goes along as a file. Before, all after 4,000 characters was cut without a word. A message can now have 12,000.

### Changed

- **Errors of a provider** say what is wrong and what to do: no credit, wrong key, a chat too long for the model, a program that is not running. "Connection error." is gone.
- A model with a small memory gets a summary of a long chat earlier, so the chat goes on. This needs a provider that tells how much its models can read.
- **Retry** no longer shows the model the answer you turned down, unless that answer used tools.
- The list of models says why it is empty, and leaves out models that cannot chat.
- The search for connectors finds words in any order, and leads to **Discover** when there is no match. **Discover** marks what you have.

### Fixed

- A reply that hit the length limit, was blocked by a filter, or ended after its steps without a word looked finished. It says so now.
- When the line to FullDots broke during a reply, the chat showed an error. It comes back by itself with the reply.
- An old error came back each time a chat was opened, and held up queued messages.
- **Stop** in a group chat stopped only the Dot that was speaking; the next ones still answered.
- A tool call too long for one reply could repeat for ever. The turn ends after three.
- Models that want `max_completion_tokens`, Mistral's short ids, and a broken tool call from Groq no longer end a turn. A provider that asks to wait for minutes is not retried in vain.
- A new connector stayed on "Connecting…", and its page hid why it had failed. A server that wants a sign-in offers one.
- A program from **Discover** did not start until its optional settings were filled in too.
- A skill could not be saved after one of its Dots moved to your own agent.
- Importing a Dot pack opens the new Dot. Archiving a prompt can be undone.

### Security

- A Dot pack could set rules to **Allow** without showing it. Those follow the approvals of the new Dot now, the preview names them and shows every prompt, and signs that a person cannot see are removed.

## 2.7.0 (2026-12-25)

Watch a Dot at its computer without leaving the chat, on a computer page that is worth opening.

### Upgrading from 2.6

Nothing to set. On a server, pull `v2.7.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

### Added

- **A small live window beside the chat.** While a Dot, or a teammate it handed work to, uses a browser, its screen shows on the right with the address and the current step. It goes away when the work is done. When the Dot needs you, it says why and offers **Take over**. Close it if you do not want it; **View live** in the chat brings it back. In a narrow window, on a phone, or beside another pane, it is a slim strip above the chat. It only watches: it never starts a computer, and it stays away for web searches, files and commands.

### Changed

- **The computer page is new.** The screen stands in one frame, with the address above it and who is in control below it. **Activity**, **Files**, **Terminal** and **Keys** are always beside it, not folded under **More tools**.
- **Files** is a list of folders and files. Open one, change it and save it, or make a new one. A new file does not take the name of a listed one by accident, and a file too long to load whole cannot be saved over.
- **Terminal** keeps your commands and their output, and Enter runs a command.
- **Activity** is a timeline that joins repeated steps into one line.
- A computer that is off shows what the Dot may use on it before you start it.
- Labels no longer lie over the page on the live screen.

### Fixed

- **Take it back** opened under the header and the message box of the chat, so its title and close button were covered, and on a phone there was no way to close it. It opens on top of everything again. A panel left open no longer keeps the Tab key to itself while another page is on screen.
- **The chat behind another page.** A file dropped on the Library or another page went to the message box of the chat you had left. It is not taken there now. Coming back to a chat shows the reply that was written meanwhile instead of stopping above it. A voice call goes on when you open another page, and its End and Mute buttons now stay on the screen with it.
- **The panel about a Dot** kept your text only when it could be saved. After a failed save, or with too short a text, what you typed was gone; now it stays, with the reason. **All settings**, opened right after typing, showed the old role and could put it back over the new one; it waits for the save now. **Scheduled work** said "None" for a Dot with repeating work.
- **Back** on the first page left FullDots, with whatever was typed and not sent. Back and Forward go through the pages of FullDots only now, and are grey when there is none.
- **Alt+N and Alt+U on a Mac** opened a new chat instead of writing "ñ" or "ü". In a text field those keys write letters again.
- **Excel files** show numbers as their cells do. A total of 36:30 hours read "1899-12-31 12:30", a share of 19% read 0.19, and an amount could read 19.989999999999998. Money and shares also sort by their size.
- **HTML files** without a background of their own were black on dark grey in the dark theme. They are on white now, as in a browser.
- **Retry in a group chat** asks the Dot that answered, not the Dot the chat started with, and folds its earlier answer under your message.
- **Continue in a copy of this chat** made an empty chat while the first answer was still being written. It says now to wait for the reply.
- **The last line of a chat** in the list showed "You: Check the mailbox" for a prompt of scheduled work that had failed. Only what you or a Dot said is shown.
- **Scheduled and handed-over work** that ended with a tool, after a thought, was marked as failed although it was done.
- **Settings and the Store** went back to an older tab, and forgot a switch you had not saved yet, each time you came back to them. "Saved" also stayed on screen after the next change.
- **Flows**: the search finds scheduled work too, not only what ran once. A flow says when it waits for your approval, how many of its runs are done, and whether it was cancelled or only waits for its turn.
- **Usage**: "Read from cache" counts only the tokens of known models, so older days no longer make it look lower. "Model" has a row for what was used before FullDots kept the model, and a provider you renamed stays one row.
- **Two windows** of FullDots undid each other's read marks, tabs and hidden Dots. Each one follows the other now.
- **The filter for unread chats** came back by itself with the next new message, after the last one was read.
- **Typing in a long chat** was slow, because every key drew all answers again.
- **A chat opened or reloaded while a Dot works** says so, shows its steps as running, and has the Stop button. It looked finished before.
- **Cards of saved files and pages** stay together under the reply, and show in the chat of a teammate too.
- **An earlier attempt** no longer shows its buttons all the time, as if it was the newest reply.

## 2.6.0 (2026-12-25)

A new way around FullDots. Chats work like a messenger, everything about a Dot is one click away, and what a Dot makes opens where you are: tables, Word and Excel files, and web pages that run. Dots also leave their computer alone unless a task needs it.

### Upgrading from 2.5

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.6.0`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

What works differently from the start:

- **A Dot works until it is done or you press Stop.** A long job can use many tokens. To keep the limits of 2.5, set `AGENT_TURN_TIMEOUT=90`, `AGENT_MAX_STEPS=8`, `TASK_TIMEOUT=90` and `DELEGATION_TIMEOUT=300` in `.env`.
- **Web search no longer opens a Dot's computer.** To search in the computer's browser first, as before, set `WEB_SEARCH_PROVIDER=browser`.
- **The computer panel does not open by itself.** The steps show in the chat, and the computer has a page of its own.
- **Scheduled and activity** is now **Flows**, and Settings is a page instead of a dialog.

### Added

- **Connect a model on the first page.** Sign in with ChatGPT to use your own Plus or Pro plan, or with OpenRouter, without copying a key. Ollama and LM Studio are found when they run on your computer, and a pasted key finds its provider. Then choose a model and start. Settings → Models has the same sign-in ([`docs/MODELS.md`](MODELS.md#the-first-start)).
- **OpenCode Zen** is a provider.
- **Pictures in the chat.** Ask a Dot for pictures and it shows them, with a viewer to go through them, instead of a list of links.
- **Steps.** What a Dot thinks and the tools it uses show as one list of steps while it works, and fold away when the reply starts.
- **Retry** is also on the latest reply.
- **Usage**, a page of its own: tokens and estimated cost of the last 7 or 30 days, by Dot, model or day, with budgets and model prices.
- **Flows** draws every schedule and trigger as one line, from what starts it to the Dot and what it does, with its last runs. It takes the place of Scheduled and activity.
- **Library** shows the pages and files of all Spaces together, with a look inside pictures and text files.
- **Chats like a messenger.** A Dot's row shows what was said last and when, and marks replies you have not seen. The chats you open are tabs along the top until you close them, with messages in the Dot's colour and dates between them.
- **New replies, in order.** Dots with something new are at the top of the list, with a count, and the Chats icon shows how many wait. Show only those with **Unread**, mark a chat as read or unread by hand, or mark all as read.
- **Catch up** opens the new replies one after another, with **Alt+U** or its button, until you are all caught up.
- **Threads** lists every chat with every Dot: first what needs you, then new replies, work that is running, and the rest by day. A line at the top gives new work to any Dot.
- **Schedule** shows a week of your Dots: what ran and how it ended, what runs next, and your reminders.
- **Find a Dot or a chat** at the top of the list, and hide a Dot you rarely use.
- **Your own rail.** **More** lists every place, and its pins decide which stay on the rail. In a low window the rest move into it. **Help** has what is new, the guides and the shortcuts.
- **Settings, complete.** Pages in three groups, with a field that finds a setting by words such as "telegram" or "theme":
  - **Appearance:** the theme, six accent colours, calm motion, and the text size and width of chats, with a chat to see it on.
  - **Notifications:** choose which of the seven kinds may show on your screen.
  - **Keyboard:** send with Enter or Ctrl+Enter, and every shortcut in one list.
  - **Voice:** calls, and what turns voice messages into text (it was under Channels).
  - **App and updates,** in FullDots Desktop: check for an update, open at login, keep running in the tray, and keep the computer awake for your flows.
  - **Data:** what is in FullDots, its folder or how to back it up, import, and a button that puts the look and lists back.
- **More ways to start a chat:** with any Dot from the arrow beside **New chat**, with **+** or **Alt+N**, or as a copy of the chat you are in.
- **About a Dot.** Click the open Dot for everything about it in a panel beside the chat, and change it there.
- **The provider and model** of the open Dot, with its thinking effort, are in the strip along the top. The list starts with the provider you chose in Settings.
- **HTML files run live** in a sandbox that cannot reach FullDots, your data or the network. You can let one load styles, scripts and pictures from the web.
- **Word and Excel files** open in FullDots. Tables have a search box and understand semicolons, and source code files show as text.
- **Store** brings connectors, skills, prompts and ready-made Dots and teams together.
- **An `.msi` installer for Windows**, beside `Setup.exe`. It installs for you only, needs no administrator, and updates itself in the same way.
- **New start and update screens.** FullDots starts with a Dot in a moving ring, a different one from time to time. Installing has one too, and an update shows its download, its installation and the first start of the new version.

### Changed

- **Dots work until they are done or you press Stop.** A turn no longer ends after 90 seconds or 8 steps, a scheduled run after 90 seconds, or handed-over work after 5 minutes. You can still set limits ([`docs/SETUP.md`](SETUP.md#work-limits-and-per-dot-models)).
- **Longer replies.** A model may write 8,192 tokens in one reply instead of 2,200, so a long page is not cut off.
- **A new way around.** Every place is an icon on the left, and the column beside it follows the page. Pages open at once and keep what you were doing, and Back and Forward work. Settings is a page instead of a dialog. With the sidebar closed, only the places are left.
- **The computer is a page of its own.** Its button opens it and starts it. It no longer shares a panel with files, and no longer opens by itself.
- **Dots use their computer only when a task needs one.** Web search no longer opens the computer's browser first; it does so only when DuckDuckGo refuses to answer, or with `WEB_SEARCH_PROVIDER=browser`.
- **Dots look alive everywhere.** The eyes of every idle Dot, not only the large ones, follow your pointer and the box you type in. When you rest, each looks around and blinks in its own time.
- **A calmer chat.** A slim header, a message box with its buttons inside, text that fades in as it is written, and the shape of a chat while it loads.

### Fixed

- A Dot checked a page again and again in the same reply in which it made it, before any answer could reach it.
- `</thoughts>` showed in replies of some DeepSeek models.
- A scheduled run that was cut off by a crash is free again within three minutes, however long it may run.
- The desktop app showed Electron's icon in the taskbar when started with `npm run desktop`.
- **Delete provider** in Settings → Models did nothing but show “Use application/json.”
- The model shown for a Dot stayed the old one after you chose another default in Settings.
- Tables broke words in the middle in narrow columns.
- A finished reply listed a tool before the thought that led to it.
- A turn broke off with "Run ended without emitting a terminal event" when a model shared what it thought and then used a tool.
- The development server showed a blank page, because it sent `src/client/api.ts` to the backend.

## 2.5.0 (2026-12-25)

Repeating tasks get faster by themselves, work gets finished while you are away and waits for your signature, and what a Dot changed can be taken back with one click. Dots also learn how you work, from skills you write once and from your corrections, and show you what a new rule would do before you keep it.

### Upgrading from 2.4

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.5.0`, then run `npm ci` (from source), or rebuild or pull the images. The database updates itself on start. The Dot computer images have not changed.
5. **If you start Dot computers by hand on a server,** use the new places of the two Compose files. `compose.computers.yml` is now `deployment/computers/compose.yml`, and `compose.computers-app.yml` is now `deployment/computers/compose.app.yml`. [Computers](COMPUTERS.md) has the full commands. The desktop app needs nothing.

What works differently from the start:

- **Text from outside makes a Dot ask.** Once a chat has read a web page, an email or a connector's answer, sending something out asks you first, also where a rule says Allow. A scheduled run that reads and sends stops for this once: choose **Trust this source from now on** if you do.
- **A repeating task learns its reading steps** after three runs that began the same way. The task has **Switch off**.
- **Long chats are summarised for the model** above about 60,000 tokens. The chat itself keeps every message. `CHAT_HISTORY_MAX_TOKENS=0` turns it off.

The signing folder, private names, private files, skills, the morning brief, a second model and your own try first are off until you turn them on.

### Added

#### Work while you are away

- **By heart: repeating tasks get faster and cheaper by themselves.** When three runs of a task began with the same reading steps, FullDots does those steps without the model, side by side where it can, and the model goes on from the results. It learns only steps that read; everything that changes something is still decided by the model and goes through your approvals. The task shows what is known, what it saves, and has buttons to forget it or switch it off. See [Steps a Dot knows by heart](AUTOMATIONS.md#steps-a-dot-knows-by-heart) ([#214](https://github.com/asasemahmed/FullDots/issues/214)).
- **The signing folder: work gets finished while you are away, and nothing goes out without you.** Turn on **Hold what goes out** for a task, and its runs no longer stop at the first e-mail or booking. They work to the end, and everything that would change something outside FullDots waits in your Inbox. Read each action, correct a text or a number, and sign it or throw it away. FullDots then does exactly what you signed, once, without asking the model to repeat it. See [The signing folder](APPROVALS.md#the-signing-folder) ([#216](https://github.com/asasemahmed/FullDots/issues/216)).
- **Set up a schedule by saying it.** Ask for something every Monday, or to keep an eye on a page, and the Dot fills in the form. A card under its reply shows what it will do and when, and **Turn on** starts it. Nothing is scheduled before that. With the ready-made skill "Remember why", a Dot keeps the reasons for a decision and proposes a check that tells you when one of them is no longer true. See [Just say it](AUTOMATIONS.md#just-say-it) ([#249](https://github.com/asasemahmed/FullDots/issues/249), [#148](https://github.com/asasemahmed/FullDots/issues/148)).
- **Checks that only tell you what matters.** A new kind of scheduled work: the Dot looks at what you name, has no tools to change or send anything, and writes to your Inbox only when there is something to tell. A run without news leaves one line in the history of the task. See [Checks](AUTOMATIONS.md#checks) ([#120](https://github.com/asasemahmed/FullDots/issues/120)).
- **Reminders.** "Remind me on Friday at nine to send the quote" now works, in a chat, from Slack or Telegram, or during a Dot's own work. When the time comes you hear it in the Inbox, as a notification and in the chat you asked in, without a model call. Dots also know your local time and weekday now, instead of only UTC. See [Reminders](AUTOMATIONS.md#reminders) ([#235](https://github.com/asasemahmed/FullDots/issues/235)).
- **A morning brief.** One card at the time you choose: what your Dots finished, what needs you, and what is planned for today. FullDots writes it from its own records, without a model, so it costs nothing and no Dot reads the chats of another one. It is off until you turn it on in the Inbox. The browser also tells you now when a check has news. See [The morning brief](AUTOMATIONS.md#the-morning-brief) ([#120](https://github.com/asasemahmed/FullDots/issues/120)).
- **Both answers ready.** When a Dot works while you are away and needs a decision for a text, it can write a finished version for each likely answer. In the morning you read one sentence on how they differ, choose one, and it opens as a page. Nothing is saved before you choose. See [Questions in the Inbox](AUTOMATIONS.md#results-and-questions-in-the-inbox) ([#147](https://github.com/asasemahmed/FullDots/issues/147)).
- **A second model for outages.** Choose another model for a Dot, and it takes over when the first one is down, busy or silent, so scheduled work goes on at night. It continues in the middle of a turn without repeating a step, and a line under the reply says which model answered and why. It is off until you choose one, because the conversation then goes to that provider too. See [A second model for outages](MODELS.md#a-second-model-for-outages) ([#119](https://github.com/asasemahmed/FullDots/issues/119)).

#### Dots that learn how you work

- **Skills.** Write down once how a job is done, and turn it on for the Dots that do it. A Dot knows when to use its skills and reads the text only when a job needs it. `SKILL.md` files from other agents can be opened too, and you see all of the text first. A skill is only text: it gives no tools and skips no approval, and one that somebody else wrote makes a Dot ask before it sends anything out. See [Skills](SKILLS.md) ([#115](https://github.com/asasemahmed/FullDots/issues/115)).
- **Ready-made skills.** Five to start from, in **Settings → Skills**: Client promises, Late invoice, Meeting notes, Weekly review and Remember why. "Client promises" keeps one page for each client with who promised what, by when, and the exact sentence, and tells you when a wish goes beyond the agreement. Everybody can add a skill with one Markdown file. See [Ready-made skills](SKILLS.md#ready-made) ([#149](https://github.com/asasemahmed/FullDots/issues/149)).
- **Lessons with proof.** Change what a Dot wrote, and choose **Learn from my changes** in the page's menu. The Dot writes one rule for next time and shows, side by side, what it would do to its older pages. You keep the rule, change it or drop it. See [Learn from my changes](SPACES.md#learn-from-my-changes) ([#146](https://github.com/asasemahmed/FullDots/issues/146)).
- **What you ask again and again.** FullDots can find the requests that keep coming back in your chats, also in those from ChatGPT or Claude, and turn one into a saved prompt or a task with a click. It compares words on your computer, without a model, and only when you ask. See [What you ask again and again](UI.md#what-you-ask-again-and-again) ([#219](https://github.com/asasemahmed/FullDots/issues/219)).
- **Your own try first.** Name what you want to stay good at, such as pricing or writing offers. A Dot then asks for your own try before it helps, and works from your answer: what is good in it, what to change and why. One click skips it, it never asks twice for one request, and scheduled work never waits for it. It is off until you name something in **Settings → General**. See [In a chat](UI.md#in-a-chat) ([#169](https://github.com/asasemahmed/FullDots/issues/169)).

#### You stay in control

- **Take it back.** Undo everything a Dot changed in your Spaces in one turn with a click, or only a part of it, and bring it back if you change your mind. What you edited later is not touched without asking, and what cannot be undone, such as a sent email, is listed as such. Approvals say it before you approve. See [Take it back](SPACES.md#take-it-back) ([#167](https://github.com/asasemahmed/FullDots/issues/167)).
- **Stranger alarm.** An email or a web page can hold words written to steer a Dot. Once a chat has read text from outside, everything that can send something out of FullDots asks you first and names what was read, also where a rule says Allow. The mark goes along when work is handed to a teammate. A scheduled run that reads and sends will therefore ask once after this update: trust its source with a click, and it runs on its own again. See [Text from outside](APPROVALS.md#text-from-outside) ([#170](https://github.com/asasemahmed/FullDots/issues/170)).
- **Requests say what is new in them.** When a Dot asks for your approval, the card names a recipient, a website or a folder that you have not approved for it before, and an amount larger than any so far. Requests that only repeat each other are one closed group in the Inbox, so the one that differs stands alone. Fixed rules find it, never a model, and a request without the mark is not called safe. See [Deciding an approval](APPROVALS.md#deciding-an-approval) ([#168](https://github.com/asasemahmed/FullDots/issues/168)).
- **What was done, under the reply.** After a turn that changed something, FullDots lists what really happened, from its own record and not from what the Dot says: pages and files saved, commands run, connector tools called, and what failed. When a reply says something was sent, saved, scheduled or deleted and nothing did that, it tells you. The list also shows on finished work in the Inbox. See [In a chat](UI.md#in-a-chat) ([#215](https://github.com/asasemahmed/FullDots/issues/215)).

#### Private

- **Private names.** List the clients, account numbers and addresses that no AI company should read. A hosted model gets a stand-in such as PersonK4T instead, and you and your tools get the real name back. The list under a reply shows the text as it was sent. Pictures and voice messages are held back too, because a name in them cannot be hidden, unless you allow them. It is not anonymisation, and the guide says what it does not cover. See [Private names](PRIVATE-NAMES.md) ([#171](https://github.com/asasemahmed/FullDots/issues/171)).
- **Private files: read here, think there.** In a Space you choose, only a model on your own computer reads the files. Your Dots keep their stronger hosted model, ask the local one questions, and get short answers instead of the file. Under each reply you can read every answer that left. Less leaves your computer, not nothing; the guide says exactly what. See [Private files](SPACES.md#private-files) ([#221](https://github.com/asasemahmed/FullDots/issues/221)).

#### Chats, models and cost

- **Talk it out.** Send your Telegram bot a voice message, and it is sorted into reminders, notes and drafts in your Inbox, each with the sentence it came from. Nothing is saved or sent until you keep it. Speech can be turned into text by OpenAI, Groq, Mistral or a Whisper server on your own computer. See [Voice messages](CHANNELS.md#voice-messages) ([#220](https://github.com/asasemahmed/FullDots/issues/220)).
- **Long chats keep working.** When a chat grows past about 60,000 tokens, its Dot gets a summary of the older messages and the newest ones word for word, so long chats and standing goals stay affordable and within what the model can take. The chat itself keeps every message, and a line at its top shows the summary. Set the size with `CHAT_HISTORY_MAX_TOKENS`; `0` turns it off. See [Long chats](SETUP.md#long-chats) ([#114](https://github.com/asasemahmed/FullDots/issues/114)).
- **What your Dots cost.** Enter your provider's prices per million tokens under **Model prices** in **Scheduled and activity**, and each Dot shows an estimate for today and this month, with a lower price for cached input where you have one. It is right for a Dot that changed models, covers the days before you entered the price, and says "at least" or "unknown" where something is missing instead of counting it as zero. A turn that you stop now counts what it had used until then. See [What it costs](AUTOMATIONS.md#what-it-costs) ([#117](https://github.com/asasemahmed/FullDots/issues/117)).
- **Know what a job costs before it starts.** Each task shows what its runs usually cost and how long they take, and what a long one takes, from its own last runs and never from a guess. Set a limit in dollars or tokens, and a run that would go over it ends with a summary of what is done and what is left. See [What a run costs](AUTOMATIONS.md#what-a-run-costs-before-it-starts) ([#218](https://github.com/asasemahmed/FullDots/issues/218)).
- **Thinking effort for each Dot.** Let a Dot for quick checks think little and one for hard problems think longer. FullDots sends the level in the form each provider expects. See [Thinking effort](MODELS.md#thinking-effort) ([#118](https://github.com/asasemahmed/FullDots/issues/118)).
- **OpenAI's newest models work.** Models such as GPT-6 Astra refuse tools over the chat API, so every message to a Dot failed. FullDots now asks them through OpenAI's Responses API, without storing anything there, and finds out by itself which models need it. See [OpenAI's Responses API](MODELS.md#openais-responses-api) ([#231](https://github.com/asasemahmed/FullDots/issues/231)).

### Changed

- **Faster and cheaper replies in longer chats.** The time and the page you have open used to stand in the middle of a Dot's instructions, so every message changed the start of the request and the model read the whole chat again. They now go behind your newest message. Everything before it stays the same, and providers and local servers that reuse what they have already read, such as Ollama and LM Studio, can do so ([#217](https://github.com/asasemahmed/FullDots/issues/217)).
- **The repository has a tidier root.** Nothing in the app changes, but two Compose files have moved. If you start Dot computers by hand, use `deployment/computers/compose.yml` instead of `compose.computers.yml`, and `deployment/computers/compose.app.yml` instead of `compose.computers-app.yml`. On its own, the first one also needs `--project-directory .`, as [Computers](COMPUTERS.md) shows. `docker compose up` and Dokploy work as before. If you build the app image without Compose, its Dockerfile is now `deployment/Dockerfile`.

### Fixed

- **Rules are readable on a phone.** In the settings of a Dot, the line that says what **Inherit** means for a rule stood in a column one word wide.
- **DeepSeek and Mistral models that think.** DeepSeek now thinks by default and then refuses requests with tools that do not return its thinking; FullDots tells it not to. The replies of Mistral models that think can be read now. Research no longer sets a temperature, which newer models refuse ([#233](https://github.com/asasemahmed/FullDots/issues/233)).

## 2.4.0 (2026-12-24)

A Dot shows what it had to guess, a chat can be parked and picked up later, and you can bring your chats from ChatGPT or Claude. A Space can also remember how long your jobs really take. This release keeps schedules going after a failed run, stops a Dot that goes in circles, and updates packages with security advisories.

### Upgrading from 2.3

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.4.0`, then run `npm ci` (from source), or rebuild or pull the images. The database updates itself on start.
5. **If your Dots have computers,** rebuild the computer images too, as [Computers](https://github.com/asasemahmed/FullDots/blob/v2.4.0/docs/COMPUTERS.md) describes. Each computer is replaced on its next start, which ends its active work, and keeps its files and sign-ins. Without this step the computers keep working with the older packages.

What works differently from the start:

- **What I assumed** is on for every Dot. Turn it off in a Dot's settings with **Show what it assumed**.
- A Dot that makes the same call with the same answer five times ends its turn.
- A schedule goes on after a failed run, and stops only after ten failures in a row.

### Added

- **A Dot that goes in circles stops early.** After the same call with the same answer three times it is told, and at the fifth the turn ends with a summary of what it found and where it got stuck ([#188](https://github.com/asasemahmed/FullDots/issues/188)).
- **"Only if" rules for triggers,** such as "type is invoice.payment_failed". Events that do not match are skipped before the Dot starts, and Activity shows how many were skipped ([#191](https://github.com/asasemahmed/FullDots/issues/191)).
- **An approval marks what your Dot did not read:** email addresses and links that it saw nowhere, with the closest one it did read, so a made-up address is easy to spot ([#190](https://github.com/asasemahmed/FullDots/issues/190)).
- **Write to a Dot while it works.** Your message waits as **Queued** and goes out when the turn ends, or at once with **Send now** ([#189](https://github.com/asasemahmed/FullDots/issues/189)).
- **What I assumed:** when you leave something open, a Dot lists what it guessed under its finished work. Press **Right**, or **Change** to correct one guess without starting over. Guesses from scheduled work show in the Inbox ([#193](https://github.com/asasemahmed/FullDots/issues/193)).
- **Park this:** press the bookmark in a chat and the Dot writes down where you stopped, the next small step and what is still open. The lines wait at the top of the chat, and mission control lists what you parked ([#194](https://github.com/asasemahmed/FullDots/issues/194)).
- **Import from ChatGPT or Claude:** **Settings → Import** opens the export file you got from them, lets you choose chats, and saves them as chats of one of your Dots. The same file twice makes no copies, and nothing is sent to a model ([#192](https://github.com/asasemahmed/FullDots/issues/192)).
- **Job times:** write down in a Space how long you expect a job to take and how long it took. The next time you plan or quote the same kind of job, you see how long the last ones really took, and a Dot with access to the Space reminds you in chat ([#195](https://github.com/asasemahmed/FullDots/issues/195)).

### Fixed

- **A schedule goes on after a failed run.** Before, one failure ended it until you retried it by hand. You hear about a row of failures once, and ten in a row switch the schedule off ([#187](https://github.com/asasemahmed/FullDots/issues/187)).
- **Dependencies with security advisories are updated.** `cross-spawn` 7.1.2 (one critical and two high advisories, on Windows only), `hono` 4.13.28 and `@hono/node-server` 2.1.13 in the coding agents of a Dot's computer, `katex` 0.18.2, which comes with CopilotKit, and `glob` and `minimatch` in the tools that build the desktop app. These agents run in Linux containers, so the critical one did not affect them. Rebuild the computer images to get them; a computer then downloads its coding agent once more, also when it already had this version. One advisory stays: `zod` 3 inside the CopilotKit packages, which do not work with the fixed version yet; `audit-allowlist.json` says why it is acceptable for now.

## 2.3.0 (2026-12-23)

A Dot can look up what you told it before, a Space can be downloaded as a whole, and an SSH server can be tested before you save it. This release also fixes three errors in what the app shows.

### Upgrading from 2.2

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.3.0`, then run `npm ci` (from source), or rebuild or pull the images. The database updates itself on start. The Dot computer images have not changed.

Nothing works differently until you use it: **Search past chats** is off for every Dot, also for new ones.

### Added

- **Test an SSH server before you save it.** **Test connection** logs in once and says what is wrong: an unknown name, a closed port, no answer or a refused login. ([#96](https://github.com/asasemahmed/FullDots/issues/96))
- **Download all pages of a Space.** **Download pages** saves them as Markdown files in one ZIP, with subpages in folders. ([#93](https://github.com/asasemahmed/FullDots/issues/93))
- **Search past chats:** a new switch in a Dot's settings lets it look up its own earlier chats and the pages in its Spaces, and say where a fact comes from. It is off by default ([#116](https://github.com/asasemahmed/FullDots/issues/116)).

### Fixed

- **Scheduled and activity** clears a refresh error once a refresh works again. ([#134](https://github.com/asasemahmed/FullDots/issues/134))
- Escape closes the mention list for the current mention only. A new `@` at the same place opens it again. ([#136](https://github.com/asasemahmed/FullDots/issues/136))
- **Spaces:** the message about a failed upload, new page or download stays on the page. Before, it disappeared after 3 seconds at most.

## 2.2.1 (2026-12-23)

A security update. It closes five gaps in approvals, rules, group chats and webhooks that a code review of FullDots found, and fixes five reported bugs. Please update, above all if your Dots use a computer, group chats or webhooks.

### Upgrading from 2.2.0

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.2.1`, then run `npm ci` (from source), or rebuild or pull the images. The Dot computer images have not changed.

What you may notice afterwards:

- Some shell commands that ran without asking now ask first, and a rule set to **Never** refuses them.
- A guest in a group chat no longer sees the host's Spaces. If it should, grant them in **Edit Dot**.
- An approval of a key press that was waiting during the update has to be given again.

### Fixed

- **A webhook body is limited to 256 KB for every sender.** FullDots stops reading at that size and answers 413, also when the sender did not declare a length.
- **In a group chat, each Dot uses its own Space access.** The page and file tools used the access of the chat's host for every Dot in it. If a guest needs one of the host's Spaces, grant it in **Edit Dot**.
- **An approval card shows the whole action.** The text ended after 2,000 characters. It now goes up to 100,000, and a longer one says how many characters are missing. In Slack and Telegram, an action too long to read there has no buttons and is decided in FullDots.
- **Approvals and rules recognise more forms of a shell command:** inside `if` and loops, behind `timeout` or `sudo`, with options before the command of `git`, `npm` or `docker`, and next to comments. A rule set to **Never** covers them too. A command written in an unusual way can no longer hold up the server while it is checked.
- **An approved key press counts only in the field it was approved for.** The Dot chooses that field again before it presses the key, and a key press in another field asks again.
- **Search always lists an item whose title matches.** With many newer items that mention the word, the item with that exact title could be missing (closing [#139](https://github.com/asasemahmed/FullDots/issues/139)).
- An exported conversation no longer shows the internal prompt after a voice call as something you wrote (closing [#135](https://github.com/asasemahmed/FullDots/issues/135)).
- **An exported Dot pack can always be imported.** A pack holds up to 100 prompts instead of 20, and a Dot that does not fit is not exported, with the reason shown (closing [#140](https://github.com/asasemahmed/FullDots/issues/140)).
- Renaming a chat with a Japanese, Chinese or Korean input method no longer saves the name when Enter confirms a word. The model search and the forms in Settings are fixed too (closing [#137](https://github.com/asasemahmed/FullDots/issues/137)).
- **Saving a prompt no longer closes Settings.** It also saved the other settings, and hid the error when the prompt could not be saved (closing [#133](https://github.com/asasemahmed/FullDots/issues/133)).

## 2.2.0 (2026-12-23)

Dots learn a job by practising it, pages keep their history, and messages can carry images and files. Tasks can run at a time of day. This release also fixes fifteen reported bugs, several of which could lose text, rules or data.

### Upgrading from 2.1.2

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer. macOS asks again for each new version until the app is signed with an Apple certificate.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.2.0`, then run `npm ci` (from source), or rebuild or pull the images. The database updates itself on start. The Dot computer images have not changed.

### Added

- **Export a conversation as JSON.** A chat's menu has **Export as JSON** beside the Markdown export, for scripts and other tools. Like the Markdown, it names each tool a Dot used and never holds what the tool was given or returned (closing [#88](https://github.com/asasemahmed/FullDots/issues/88)).
- **Copy a conversation.** **Copy as Markdown** in the same menu puts the export on the clipboard (closing [#89](https://github.com/asasemahmed/FullDots/issues/89)).
- **The version in the tray menu.** The desktop app's tray menu starts with the version that is running (closing [#95](https://github.com/asasemahmed/FullDots/issues/95)).
- **Page history.** A page keeps its last 50 versions, with who wrote each one: you or a Dot. **Page history** in the page’s menu shows an earlier text and restores it, and what a restore replaces is kept too. Before, every save replaced the old text for good (the first step of [#145](https://github.com/asasemahmed/FullDots/issues/145)).
- **Quiet practice.** With **Practise this job** in a page’s menu, a Dot writes its own version of a job you still do yourself, from the notes you choose and without seeing your version. You compare the two side by side. After three judged tries on different pages, the last two good, it asks once whether it may write the drafts for that one job, and you can take the job back at any time. Practice is a model call without tools, so it can only write text (closing [#145](https://github.com/asasemahmed/FullDots/issues/145)).
- **Attach files to a message.** Add images and text files to a chat message with the paperclip, by pasting or by dropping them on the page. Each one shows before you send and can be removed, and a file that is too large or of another kind is refused with the reason. Images need a model with **Images** turned on in Settings → Models (closing [#113](https://github.com/asasemahmed/FullDots/issues/113)).
- **Schedules at a time of day.** A task or goal can run at a clock time on the days you pick, in a named time zone, for example on weekdays at 08:00. It stays at that time however long a run takes and when the clocks change, and the task list shows the next run. Intervals work as before (closing [#112](https://github.com/asasemahmed/FullDots/issues/112)).

### Fixed

- **The first message of a new chat stays with that chat.** When it could not be sent yet, because the Dot was paused or the chat was still connecting, the next chat you opened sent it to its own Dot instead. It now waits for its own chat and is sent once, when that chat is open and can send. While the Dot is paused the chat shows the waiting message, and the sidebar keeps the chat listed (closing [#121](https://github.com/asasemahmed/FullDots/issues/121)).
- **Saved rules and teammates are no longer erased when they fail to load.** Edit Dot showed every rule as Inherit and no teammate ticked when it could not load them, and saving one change then replaced the whole set, so a rule set to Never was lost. Each section now says what went wrong, offers Retry, and stays locked until it has loaded. The rest of the form can still be saved, and what did not load is left as it was ([#122](https://github.com/asasemahmed/FullDots/issues/122)).
- Restoring a backup could bring back newer data or damage the database, because SQLite’s `-wal` file stayed beside it. FullDots now closes its databases when it stops, and `npm run restore -- <backup>` puts a backup and its key back safely and keeps your current data beside it (closing [#123](https://github.com/asasemahmed/FullDots/issues/123)).
- **Pause all Dots** used up approvals and answers given during the pause: each waiting turn was started, stopped and counted as a failure until it was dropped. Waiting work and polling triggers now stay as they are during the pause, and waiting turns start as soon as it ends (closing [#124](https://github.com/asasemahmed/FullDots/issues/124)).
- A Dot could never list or read files on its own computer, even with **Files** on: the approval check did not know these two tools and always refused them (closing [#125](https://github.com/asasemahmed/FullDots/issues/125)).
- A Dot whose computer is on your own server got no computer tools in a conversation, or used this machine’s computer service when there was one. Its turns now go to the assigned server and never fall back to this machine (closing [#126](https://github.com/asasemahmed/FullDots/issues/126)).
- When a Dot added rows to a Space file saved in another encoding, such as an Arabic CSV from Excel, the existing text was destroyed. Adding to such a file is now refused with a clear reason and changes nothing (closing [#138](https://github.com/asasemahmed/FullDots/issues/138)).
- Text you typed no longer disappears. A draft is still there after you open another chat or the Inbox, and a message that could not be sent goes back into the message box after **Reconnect** (closing [#131](https://github.com/asasemahmed/FullDots/issues/131) and [#132](https://github.com/asasemahmed/FullDots/issues/132)).
- A hand-off no longer stays "running" forever when you cancel its task, delete the teammate's chat, or the server stops during its turn. The lead is told, team runs finish with the other results, and **Try again** works (closing [#127](https://github.com/asasemahmed/FullDots/issues/127)).
- A webhook trigger that is called slightly more than 30 times a minute keeps its 30 calls a minute instead of being blocked completely (closing [#128](https://github.com/asasemahmed/FullDots/issues/128)).
- A webhook call without a delivery id that is sent again within ten minutes always counts as a retry. Before, it ran twice when the clock passed a ten-minute mark in between (closing [#129](https://github.com/asasemahmed/FullDots/issues/129)).
- Changing the interval of a goal that is achieved, or of a repeat that reached its run limit, no longer starts it again (closing [#130](https://github.com/asasemahmed/FullDots/issues/130)).
- Telegram and Slack keep working after you delete their conversation in FullDots: the next message starts a new one (closing [#142](https://github.com/asasemahmed/FullDots/issues/142)).
- Exporting a conversation works with every title. Before, some long titles made the server answer 500 (closing [#141](https://github.com/asasemahmed/FullDots/issues/141)).
- **Dependencies with security advisories are updated.** `axios` 1.23.0 (GHSA-6746-99mh-37fc) and `es-toolkit` 1.54.0 (GHSA-mc5p-3gj7-h877) had high advisories. `hono` 4.13.28 and `@hono/node-server` 2.1.13, which serve the app, close seven moderate and low ones, and `fast-uri`, `semver`, `minimatch`, `ip-address` and `vitest` are updated too.

### Documentation

- A troubleshooting checklist for the desktop app ([#94](https://github.com/asasemahmed/FullDots/issues/94)), the environment variables FullDots sets itself ([#86](https://github.com/asasemahmed/FullDots/issues/86)), and computers on your own server marked as done in the roadmap ([#97](https://github.com/asasemahmed/FullDots/issues/97)).

## 2.1.2 (2026-12-22)

A security update. It brings fixed versions of five packages with high or critical advisories, four of which are part of the app.

### Upgrading from 2.1.1

1. **On Windows,** the app updates itself.
2. **On macOS,** download the new `.dmg` and replace FullDots in Applications. Open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. If macOS then asks to use "FullDots Safe Storage" in your keychain, enter your Mac password and choose **Always Allow**: the window stays on the start screen until you answer. FullDots encrypts its cookies with that key, and macOS asks again for each new version until the app is signed with an Apple certificate.
3. **On Linux,** install the new `.deb`.
4. **On a server,** back up, pull `v2.1.2`, then run `npm ci` (from source), or rebuild or pull the images.

### Fixed

- **Dependencies with high and critical advisories are updated.** `ws` 8.23.4 stops a WebSocket peer from exhausting the server's memory (GHSA-37g9-w4hg-h9qr) and includes four later fixes. `cross-spawn` 7.1.2 closes three command and argument injection holes on Windows, where it starts local MCP connectors (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f). `parse5` 8.1.1 (GHSA-wp8c-jm64-5g84) and `dompurify` 3.5.0 (GHSA-hrxw-jjj6-2g2j) are used when a chat message is drawn. `vite` 8.3.7 fixes the development server (GHSA-p4f5-76q4-ffq7), which is not part of the built app.

## 2.1.1 (2026-12-21)

The Mac app opens. The 2.1.0 download for macOS had a broken signature, so macOS called it damaged and would not open it. This release fixes that, adds the installers 2.1.0 was missing for Intel Macs and Linux, and lets Dot computers run on a server of your own.

### Upgrading from 2.1.0

1. **On macOS,** download the new `.dmg` and replace FullDots in Applications. The app is not signed with an Apple certificate yet: open it once and close the notice, then choose **Open Anyway** in **System Settings → Privacy & Security**. See [Desktop](DESKTOP.md#install).
2. **On Windows,** the app updates itself.
3. **On a server,** back up, pull `v2.1.1`, then run `npm ci` (from source), or rebuild or pull the images. The database updates itself on start. The Dot computer images have not changed.

### Added

- **Dot computers on your own server.** Settings → Computers has a Where computers run choice: This machine, or Your server (SSH). You type an ssh alias from your own ssh config and nothing else; FullDots never asks for or stores a key, password or passphrase, never accepts an unknown host key, and never falls back to this machine when the server cannot be reached. The supervisor and every computer run on the server bound to its loopback, and the API, live screen, take-over, replay and coding bridge travel through one ssh process per server that FullDots restarts when it drops and stops when it is no longer used. Set up this server builds the pinned images there and starts the supervisor, one approved step at a time. Each use checks that the container is still the hardened one FullDots expects; an unsafe one is refused, never repaired. A Dot can use its own server, and moves only when its computer is gone from the old one. See [`docs/REMOTE-COMPUTERS.md`](REMOTE-COMPUTERS.md).
- **`npm run doctor`.** Checks a local setup before you start: the Node.js version, the `.env` file, that the data folder can be written, the ports FullDots uses, and Docker (by [Emre Öcel](https://github.com/emreocell)).
- **Installers for Intel Macs and Linux.** Releases now include `FullDots-x.y.z-x64.dmg` and a `.deb`.

### Fixed

- **The Mac app could not be opened.** Packaging changed the app after it was signed. The app is now signed again after packaging, and a release stops if the signature is not intact.
- **Shortened text is cut cleanly.** Chat titles and search snippets no longer split an emoji in half, exported file names no longer end in a space, and Dot pack names no longer end in a dash (by [aymanmali](https://github.com/aymanmali)).
- **A malformed address is refused.** The check on which chat a request belongs to now denies broken percent-encoding instead of failing on it (by [aymanmali](https://github.com/aymanmali)).
- **ssh settings separated by tabs are read.** Port forwards in an ssh config are recognised whatever whitespace separates them (by [aymanmali](https://github.com/aymanmali)).

## 2.1.0 — the desktop app (2026-11-12)

FullDots is now also an app for Windows, macOS and Linux, and the window is calmer everywhere: a frame, a slim rail of your Dots and one panel for the page. The same release adds a full Linux desktop for Dot computers, Codex beside Claude Code, connected apps through Composio, Dots that think with an agent you run, Dot packs, Slack and Telegram channels, and a library that shows a Space's pages and files on one shelf.

### Upgrading from 2.0.0

1. Back up first. From source, run `npm run backup` while FullDots runs. With Docker, copy the data volume as shown in [Deploy on Dokploy](DEPLOY-DOKPLOY.md#6-backups).
2. Pull `v2.1.0`, then run `npm ci` (from source), or rebuild the images with the same compose files and profiles you started with plus `--build`. To run the published images instead of building, see [Setup](SETUP.md#use-the-published-images). The database updates itself on start.
3. Rebuild the Dot computer images: their tags changed. Open the computer panel and run **Create computers** again, or run `docker compose -f compose.computers.yml build computer-image computer-supervisor` and then `docker compose -f compose.computers.yml up -d computer-supervisor`. Each Dot's files and browser profile live in volumes and stay.
4. The window looks different. The sidebar starts as a slim rail (the panel icon at its top opens it), and the computer panel starts closed (the screen icon in the strip along the top opens it). A choice you had already made for either is kept.
5. To use the desktop app instead of a browser tab, download it from the release. To bring your workspace along, quit both and copy your `data` folder into the app's data folder. See [Desktop](DESKTOP.md#your-data).

### Added

- **FullDots Desktop.** FullDots is now also an app for Windows, macOS and Linux. It starts FullDots on your own computer, on that computer only, and opens it in a window of its own, with a title strip you drag the window by. It is the same app as the web version, built from the same code, so both change together. On Windows it stays in the tray when the window is closed, so scheduled work carries on, and it updates itself from GitHub releases. Your workspace lives in one data folder laid out like a self-hosted install. The guided Docker setup for Dot computers works from the data folder, the page reader starts with the app using Edge or Chrome, and PDFs open inside the window. See [`docs/DESKTOP.md`](DESKTOP.md).
- **A calmer window.** The app is now a frame with one rounded panel for the page. Your Dots are a slim rail on the left, which opens into the full sidebar. The strip along the top holds only where you are and two icons, pause and computer. A new chat starts with one line of text and the message box. The computer panel stays closed until you open it or a Dot starts using its computer. Phones keep their top bar and drawer. See [`docs/UI.md`](UI.md).
- **One shelf for a Space.** A Space's library shows pages and files together. Tabs with counts pick a kind (pages, images, documents, data), pictures are shown as pictures, and the shelf is split into Today, This week and Earlier. Each item names who made it, you or one of your Dots, and you can filter by maker. See [`docs/SPACES.md`](SPACES.md).
- **Nine more connector presets.** Settings → Connectors now offers monday.com, Airtable, Prisma, Netlify, Webflow and Wix with browser sign-in, and DeepWiki, Exa and Context7 with no sign-in. Each one is the vendor's own hosted server, and its card links to the vendor's setup page. monday.com can also use a personal API token from `.env`. See [`docs/CONNECTORS.md`](CONNECTORS.md#presets) (closing [#10](https://github.com/asasemahmed/FullDots/issues/10)).
- **A full Linux desktop for each Dot.** Choose Full desktop in computer settings to use Linux apps, native mouse and keyboard input, whole-screen viewing, takeover and replay. Desktop actions require an owner-enabled Images flag for the Dot's model; typing always asks unless approvals are off. The desktop image is built locally, runs its GUI as a separate user, and defaults to 4 GiB of memory. See [Dot computers](COMPUTERS.md#full-desktop).

- **Install FullDots as an app.** A web app manifest and app icons let you install FullDots on phones and desktops. On a phone, choose Add to Home Screen; on a desktop browser, click Install in the address bar. The app opens in its own window. It still needs your server running; there is no offline mode. See [`docs/UI.md`](UI.md#install-fulldots-as-an-app) (closing [#12](https://github.com/asasemahmed/FullDots/issues/12)).

- **A Dot can use an agent you run.** In the Dot dialog, Advanced takes an https AG-UI endpoint and an optional authorization header. The header is encrypted and is not sent back to the browser. That Dot's turns then go to the agent. Chat, mission control, pause and stop work as they do for any Dot. A remote agent uses its own tools, which the approval gate does not see. Hand-offs, Spaces and the computer stay FullDots tools. Private and local addresses are refused unless the host is listed in `AGENT_ENDPOINT_ALLOWED_HOSTS`. See [`docs/AGENTS.md`](AGENTS.md).
- **Codex as a second coding agent.** With Coding agents on, each Dot's settings now have a Coding agent list: Claude Code (the default) or Codex. Codex is pinned to version 2.2.2 and installed on demand inside the Dot's computer (about 430 MB, not in the image). You sign in inside the computer with an API key or your ChatGPT account; FullDots never stores it. Codex starts in its read-only preset and every permission request waits for your approval, like Claude Code's. See [`docs/COMPUTERS.md`](COMPUTERS.md#choose-claude-code-or-codex).
- **Share a Dot as a file.** Export a Dot from its form to a small Dot pack file, and import the file on this or another FullDots install to create a copy. A pack holds the role, look, approval mode, rules and that Dot's saved prompts. It never holds conversations, notes, memories, connector or Connected apps access, computer access, the model or any key, and secret-looking text is replaced with `[redacted]` both ways. An import shows a preview and creates a new Dot with no access. A pack cannot turn approvals off; it starts on Sensitive. See [`docs/TEAMS.md`](TEAMS.md#share-a-dot).
- **A guide to running FullDots on a VPS.** Step-by-step instructions for running FullDots for a single owner on a plain Linux VPS with Docker Compose and Caddy for HTTPS, without Dokploy or a platform manager. Covers hardware sizing, security and firewall setup, .env configuration, starting services with SearXNG and Dot computers, backups, automated cron tasks, updates and troubleshooting. See [`docs/DEPLOY-VPS.md`](DEPLOY-VPS.md) (closing [#17](https://github.com/asasemahmed/FullDots/issues/17)).
- **Coding workers inside Dot computers.** Enable Coding agents per Dot to delegate coding tasks with buffered tool progress, owner approvals for permission requests, and an in-computer sign-in hand-off. Workers stop when access is revoked, the Dot is paused or the worker leaves manual mode. The adapter and sign-in home stay outside the Files root in the persistent profiles volume, with managed-only settings and hooks. See [`docs/COMPUTERS.md`](COMPUTERS.md#coding-agents).
- **A dark theme.** FullDots follows your operating system's light or dark setting, and you can pin Light or Dark in Settings → General → Appearance. The choice is saved per browser and applies before the first paint, so a dark screen never flashes light. Every screen has both versions, and text meets WCAG AA contrast in each. Dots keep their own colours in both themes. See [`docs/UI.md`](UI.md) (by @naet001, closing [#7](https://github.com/asasemahmed/FullDots/issues/7)).
- **Connected apps through Composio.** With `COMPOSIO_API_KEY` set, Settings → General and each Dot gain a Connected apps switch, both off until you turn them on. A Dot can then use apps such as Gmail, Google Calendar and GitHub. An optional toolkit list limits which apps; a blank list allows every toolkit in the Composio project. Reads follow the Dot's approval mode, and every other action waits for approval. A missing sign-in shows Composio's Connect link in the chat. Arguments and results pass through Composio. See [`docs/CONNECTORS.md`](CONNECTORS.md#connected-apps-composio).
- **Add a registry server as a connector.** Each Discover result with a hosted endpoint, or a local npm or PyPI package, has an Add button. It opens the connector form already filled in, with the name, address or pinned command and the environment variable names. Nothing is saved, connected or run until you press Save. Hosted addresses must be https and must not point at this machine or a private network. A local program needs `CONNECTORS_ALLOW_STDIO=true`; without it the button says why. See [`docs/CONNECTORS.md`](CONNECTORS.md#discover-servers).
- **API keys for connected apps.** When an app asks for a key, a token, or a short set of fields you already have, the chat card shows those fields instead of a Connect link. The values go from the browser to the FullDots server and straight to Composio. FullDots does not store them, log them, or give them to the model. A failed check names the error type and the HTTP status. Settings → General lists the apps connected for you and can disconnect one. Apps that need an operator-registered OAuth app are still not offered. See [`docs/CONNECTORS.md`](CONNECTORS.md#a-key-you-already-have).
- **Discover MCP servers.** Settings → Connectors has a Discover tab that searches the public MCP registry by server name and lists matches with a link to each repository. It only lists: nothing is installed from it yet. Off by default: set `CONNECTORS_REGISTRY_SEARCH=true` to turn it on, because each search sends the text you type to `registry.modelcontextprotocol.io`. See [`docs/CONNECTORS.md`](CONNECTORS.md#discover-servers).
- **Secrets are removed from notes and saved memories.** Before a Dot note, a line a Dot proposes for its note, or a saved memory is stored, text that looks like a secret is replaced with `[redacted]`: API keys with a known prefix (`sk-`, GitHub, GitLab, Slack, Google, AWS and others), bearer tokens and authorization headers, passwords inside URLs, private key blocks, JWTs and long random-looking strings. Ordinary text, links, file paths, git hashes and UUIDs are left alone. The chat itself is not changed, and the log records how many values were hidden, never the values. See [`docs/SETUP.md`](SETUP.md#dot-notes).

- **Talk to Dots from Slack and Telegram.** Settings → Channels connects your own bots, restricts messages and approval buttons to listed owner accounts, and keeps pending buttons across restarts. Slack uses Socket Mode and Telegram uses long polling, with no hosted account or public callback URL. See [Channels](CHANNELS.md) (closing [#15](https://github.com/asasemahmed/FullDots/issues/15)).
- **Published Docker images.** Each release now publishes the app as `ghcr.io/asasemahmed/fulldots` and the page reader as `ghcr.io/asasemahmed/fulldots-browser`, for `linux/amd64` and `linux/arm64`, tagged with the version (such as `2.1.0`), the minor line (`2.1`) and, for stable releases, `latest`, with a signed build provenance attestation. Set `FULLDOTS_IMAGE` and `FULLDOTS_BROWSER_IMAGE` in `.env`, then `docker compose pull` and `docker compose up -d` to run them without building. Building locally stays the default; the local builds are now named `fulldots:local` and `fulldots-browser:local`. The Dot computer images are still built locally. See [`docs/SETUP.md`](SETUP.md#use-the-published-images) (closing [#18](https://github.com/asasemahmed/FullDots/issues/18)).

### Changed

- **A new look, dark first.** The interface now matches the FullDots website: flat neutral greys, the Geist and Geist Mono typefaces (bundled, no outside requests), softer 14–16px corners, and colour kept for the Dots and for status. FullDots opens in the dark theme; **Settings → General → Appearance** still offers Light and System. In a chat, your messages sit in a solid white bubble (black in Light) while answers read as plain text, and the message box is a rounded pill that brightens its rim on focus. Links and selections use the brand indigo, Mission control cards show each Dot in its own band with coloured status pills, and the voice call screen is near-black. See [`docs/UI.md`](UI.md#themes).
- **A new main layout.** The sidebar lists only your Dots. Each Dot shows what it is doing (its computer step in plain words, such as "Searching the web"), or its role while idle, and an amber count when something waits for you. Its chats sit behind an arrow beside it, closed until you open them, newest first with a time. Search, Inbox, Mission control, Spaces, Teams, Scheduled and activity and Memories moved to icons in the sidebar footer, next to **Settings** and **Apps**, which shows a few app logos and opens Settings → Connectors; Spaces and Teams open in a panel there. The computer panel on the right opens on wide windows until you close it, and the **Computer** button in the top bar brings it back. The top bar names the open chat. The sidebar's title filter is gone: Search everywhere (Ctrl+K) finds chats, messages, pages, Dots, prompts and teams. See [`docs/UI.md`](UI.md#in-the-sidebar).
- **FullDots now uses ag-ui 1.0, TanStack AI 1.0 and CopilotKit 1.80.** Shared protocol types use one version throughout the agent stack; streaming, approvals and saved conversations keep their existing behavior.
- **Dot computers are limited to 2 CPUs.** The supervisor now sets a CPU limit on each computer next to its memory limit. Change it with `COMPUTER_CPUS` (a decimal such as `0.5` or `4`; `0` means no limit). A computer created earlier keeps its old limit until its container is removed (`docker rm -f opendots-computer-<dot id>`; its files and browser profile stay in volumes) and started again, and the supervisor image must be rebuilt once to pick the setting up. See [Dot computers](COMPUTERS.md).

### Fixed

- **The scrollbar beside a conversation.** A long chat scrolled inside its narrow column, which put the scrollbar down the middle of the page. The whole chat area now scrolls, so the scrollbar is at its edge, and the column of messages is a little wider.
- **A first computer build that failed as it finished.** With Docker's containerd image store, the guided setup could stop with "image already exists" after everything was built. The build is now tried once more, which finishes from the cache.
- **Two dependency advisories are fixed.** `follow-redirects` is pinned to 1.16.2 (GHSA-mrwp-f3q8-3g9p). `graphql-scalars` is pinned to 1.24.0, the last release before its PhoneNumber pattern became exponential (GHSA-x8rm-f576-gq67); FullDots does not use it directly, and the CopilotKit runtime uses only its JSON scalars, and 1.24.0 is inside both dependents' ranges.
- **Keyboard and screen reader access in Settings, dialogs and approval cards.** Every modal dialog now shares one focus trap: Tab and Shift+Tab stay inside it and skip hidden Settings tabs and disabled controls, Escape closes it, and focus returns to the button that opened it, including from a sidebar menu. The trigger dialog gains Escape and the trap it lacked. The status chip on an open connector or provider page and approval badges are read out when they change, focus stays on an approval card after you answer it, and "Add a note" moves focus into the note. The Dot character settles at rest when reduced motion is turned on while the page is open, and Inbox jumps no longer scroll smoothly under reduced motion. See [`docs/UI.md`](UI.md#accessibility).

- **Review desktop typing before approving.** Pending approvals show the proposed text in the app, with its character count and escaped control characters. The removable preview stays out of channels, audit records and replay. Desktop settings now explain that Full desktop includes a terminal even with Terminal off, and connector tabs reference only their rendered panel.

- **A remote agent name is checked at the address it really points to.** A public name that resolves to this machine, a private network, or a cloud metadata address is refused, including when the name changes its answer before the connection. A host listed in `AGENT_ENDPOINT_ALLOWED_HOSTS` may still point at a private address. Metadata addresses stay refused. See [`docs/AGENTS.md`](AGENTS.md#which-addresses-are-allowed).
- **Codex can no longer read its private coding files.** In the read-only preset, sandboxed file reads and shell commands now refuse `/profiles/.coding`, including the sign-in file. The rule names that directory. A glob deny is not used, because denying `/proc` that way makes every sandboxed command fail. The sandbox already has its own process namespace. See [`docs/COMPUTERS.md`](COMPUTERS.md#choose-claude-code-or-codex).
- Settings > Connectors: the Connectors and Discover switch is now a set of tabs that screen readers announce and the arrow keys move between.
- A dark theme no longer flashes light when the page loads under `npm start` or in Docker. The server's Content-Security-Policy (`script-src 'self'`) blocked the inline script that applies the saved theme before the first paint, so it only ran under `npm run dev`. The script is now `public/theme-init.js`, loaded from `<head>`, and the policy is unchanged.
- Computer actions now answer with the right status (403, 404, 409, 502, 503) instead of 400 for everything, and unhandled computer failures mask raw error details.
- Browser search recognises Brave's current bot check ("Verifying you're not a bot"), which a new browser profile often sees. It used to be read as a results page with no results; now the search moves on to the next engine in `WEB_SEARCH_ENGINE`.

## 2.0.0 — the flock (2026-10-22)

The first major release since FullDots was forked: penguin Dots, teams, Spaces with files, browser search through each Dot's own computer, and work that runs on its own. The major version marks two changes to how an existing install behaves: Dot computers now run a headed browser, and the leftover Automatic Learning settings are gone (see Removed).

### Upgrading from 0.1.0

1. Back up first. From source, run `npm run backup` while FullDots runs; it copies the database and `data/connector.key` together. With Docker, copy the data volume as shown in [Deploy on Dokploy](DEPLOY-DOKPLOY.md#6-backups).
2. Pull `v2.0.0`, then run `npm ci` (from source) or rebuild the images with the same compose files and profiles you started with plus `--build`. The database updates itself on start.
3. Dot computers created before the upgrade keep a headless browser. To switch one, stop it, remove its container (`docker rm -f opendots-computer-<dot id>`; its files and browser profile live in volumes and stay), and start it again from the Computer panel. See [Dot computers](COMPUTERS.md).
4. Optional: for search with fewer captchas, set `WEB_SEARCH_PROVIDER=browser`, start SearXNG as the fallback (`COMPOSE_PROFILES=search`), and leave Google out of `WEB_SEARCH_ENGINE`. See [Web search](SETUP.md#web-search-and-page-reader).

### Added

- **Penguin Dots.** Every Dot is now a round penguin. Choose its species (Emperor, Adélie, Rockhopper, Macaroni or Chick) and its gear (headphones, glasses, beanie, scarf or bow tie) in the Dot's settings, next to its colour, which gains Ink. Dots that have not chosen keep a stable species from their id. The penguin shows what the Dot is doing: three pulsing dots while it thinks, three hopping dots while it writes, focused eyes while it uses a tool, an amber badge when it needs you, a burst of confetti when it is done, and a small grey dot when paused. Hand-offs and reviews have their own motion. The logo, favicon and brand art are drawn from the same code (`npm run brand`); see [`docs/brand/README.md`](brand/README.md).
- **Cards for what a Dot creates or edits.** Saved and updated files and created or edited pages show in the chat as cards; clicking one opens it in a pane beside the chat (and keeps it current) instead of leaving for the Space. `update_space_file` lets a Dot replace or append to a text file, and `read_space_file` takes a file name, so a wrong guess lists the files that exist. See [`docs/SPACES.md`](SPACES.md#files-from-a-dot).
- **Dots can keep files in Spaces.** `save_space_file`, `list_space_files`, `read_space_file` and `copy_computer_file_to_space` save a CSV, report or HTML page straight into a Space. A saved file shows in the chat as a card that opens the viewer, and HTML previews safely in a locked-down frame. Saving counts as Write files for approvals. See [`docs/SPACES.md`](SPACES.md#files-from-a-dot).
- **Files in Spaces.** Upload files to a Space (or drop them on its library) and keep them beside its pages, under a page or at the top. A viewer shows CSV as a sortable table, Markdown rendered, text, JSON, images and PDFs; everything else downloads. Files are stored in the same SQLite database, up to `SPACE_FILE_MAX_MB` (default 10). See [`docs/SPACES.md`](SPACES.md).
- **Guided Docker setup for Dot computers.** The Computer panel checks, starts and installs Docker and creates the computers with buttons. Each step shows its exact commands and runs them only after you allow them (`DOCKER_SETUP=off` hides it). A Dot can also do the setup itself through the approval gate, with the exact commands on the approval card and no terminal output. See [`docs/COMPUTERS.md`](COMPUTERS.md#set-up-from-the-app).
- **Command palette and saved prompts.** Ctrl+K (Cmd+K) opens a keyboard-driven palette that searches chats, messages, pages, Dots and prompts (`GET /api/search`) and runs actions such as New chat with a Dot or Pause a Dot. Saved prompts live in Settings > Prompts (`/api/prompts`); deleting archives them.
- **Teams of Dots.** A Dot hands work to a teammate with `delegate_to_dot`; the teammate works in its own conversation and the result comes back as a new turn. Team grants per Dot, a depth limit (`TEAM_MAX_DEPTH`), loop protection and at most three hand-offs per turn ([`docs/TEAMS.md`](TEAMS.md)).
- **Fast hand-offs.** Teammates start as soon as work is handed over, the results of one turn's hand-offs come back to the lead in one reply (`TEAM_RESULT_BATCH_MS`), a teammate's turn may take up to `DELEGATION_TIMEOUT` (300 s), teammates reply with the deliverable only, and child chats are named "Lead → Member: brief". `npm run bench:team` times it.
- **Pause a single Dot** from its sidebar menu. Its turns stop and its background work waits until it is resumed.
- **`npm run backup`** writes a consistent copy of the database (and the connector key) while FullDots runs.
- [`docs/ROADMAP.md`](ROADMAP.md).
- **Deploy on Dokploy** with [`compose.dokploy.yml`](../compose.dokploy.yml) and [`docs/DEPLOY-DOKPLOY.md`](DEPLOY-DOKPLOY.md). The app image includes `scripts/backup.mjs`.
- **Search with the Dot's own browser.** When a Dot has a running computer with Browser access, `search_web` and `computer_search` search in that Dot's Chromium, visible in the live view, and return a short list of `{title, url, snippet, ref}` results instead of a page dump. Cookie banners on the search host are declined, a soft bot check moves the search to the next engine in `WEB_SEARCH_ENGINE` (DuckDuckGo, Brave, Bing, Startpage, Google), and a captcha hands the screen to you once. Computers run their browser headed on a virtual display (`COMPUTER_BROWSER_MODE=headed`), which search engines challenge far less than headless Chrome, and Brave's results are read from its real page layout. With `WEB_SEARCH_PROVIDER=browser`, SearXNG answers when the browser cannot. See [Web search](SETUP.md#web-search-and-page-reader).
- **Export a conversation as Markdown** from its menu in the sidebar (`GET /api/conversations/:id/export.md`).
- **Private web search with SearXNG.** `WEB_SEARCH_PROVIDER=searxng` searches through your own SearXNG at `SEARXNG_URL`, keyless, so Dots can search from a VPS that DuckDuckGo blocks. Both compose files run it with `COMPOSE_PROFILES=search`, on an internal network without a public port. When DuckDuckGo answers with its bot check, Dots now say the server's address is blocked and point to SearXNG instead of asking you to wait.
- **Standing goals.** A goal runs on a schedule until the Dot calls `mark_goal_done`, with an optional run limit. Repeats get run limits too ([`docs/AUTOMATIONS.md`](AUTOMATIONS.md)).
- **Parallel background work.** `BACKGROUND_CONCURRENCY` (default 4) tasks run at once on different Dots.
- **Triggers.** Webhooks with bearer, URL or HMAC secrets (hashed or sealed, shown once, rotatable), dedupe, rate and size limits; and polls of read-only connector tools that fire when the answer changes. Events become tasks in the trigger's conversation.
- **Token use and budgets.** Provider-reported tokens per Dot per UTC day, a once-a-day warning (`DOT_DAILY_TOKEN_WARN`), and an optional daily budget that pauses a Dot's background work.
- **Delete a page.** Its subpages move up to the deleted page's parent, and a retried review approval cannot recreate it (ported from OpenDots [#49](https://github.com/CopilotKit/OpenDots/pull/49)).

### Changed

- Dot computers run their browser headed by default. Set `COMPUTER_BROWSER_MODE=headless` to keep the 0.1.0 behaviour.
- A new README with current screenshots and an architecture diagram ([`docs/brand/architecture.svg`](brand/architecture.svg)).
- Dependencies and GitHub Actions are up to date.

### Fixed

- `compose.yml` passes `BACKGROUND_CONCURRENCY`, `DOT_DAILY_TOKEN_WARN` and `TEAM_MAX_DEPTH` to the app.
- A model provider is shown as Ready only after a successful test, the built-in `.env` provider included.
- When a Dot is busy, the chat says so, keeps the message and offers to send it again or to stop the other work and send.

Ported from OpenDots, adapted to FullDots and covered by tests:

- Interrupted scheduled runs wait for an explicit retry instead of re-running ([#47](https://github.com/CopilotKit/OpenDots/pull/47)).
- Background runner database errors are contained and retried ([#12](https://github.com/CopilotKit/OpenDots/pull/12)).
- Dot turns know the current time ([#76](https://github.com/CopilotKit/OpenDots/pull/76)).
- Reviewed-page retries are bound to the saved draft ([#48](https://github.com/CopilotKit/OpenDots/pull/48)), and reverted drafts survive save errors ([#44](https://github.com/CopilotKit/OpenDots/pull/44)).
- The composer ignores Enter during IME composition ([#40](https://github.com/CopilotKit/OpenDots/pull/40)), and the home composer sends on Enter ([#95](https://github.com/CopilotKit/OpenDots/pull/95)).
- The connection error clears once polling recovers ([#73](https://github.com/CopilotKit/OpenDots/pull/73)).
- Voice calls survive short connection and status-poll drops, and failed compute turns can be retried ([#26](https://github.com/CopilotKit/OpenDots/pull/26), [#39](https://github.com/CopilotKit/OpenDots/pull/39), [#13](https://github.com/CopilotKit/OpenDots/pull/13)).
- Checklist checkboxes stay inline with their text ([#90](https://github.com/CopilotKit/OpenDots/pull/90)).
- Research keeps balanced brackets in requested URLs ([#99](https://github.com/CopilotKit/OpenDots/pull/99)).
- Unknown conversations, calls, Dots and pages return 404, and malformed JSON returns 400 ([#14](https://github.com/CopilotKit/OpenDots/pull/14), [#98](https://github.com/CopilotKit/OpenDots/pull/98), [#11](https://github.com/CopilotKit/OpenDots/pull/11)).
- Scheduled task activity logs use neutral wording ([#105](https://github.com/CopilotKit/OpenDots/pull/105)).
- `npm run dev` works on Windows ([#20](https://github.com/asasemahmed/FullDots/pull/20), by @brunnojob).

### Removed

- The leftover Automatic Learning settings (`learningContainerId`, `skillDeliveryEnabled`). The database columns stay; older clients that still send the fields are not refused.

## 0.1.0 — first public release (2026-10-09)

FullDots was forked from CopilotKit OpenDots at commit `c2569bb` (2 October 2026). This release covers the 13 commits made on top of that point. Later upstream changes are not merged. See [FullDots and OpenDots](../README.md#fulldots-and-opendots).

### Added

- **Local conversations.** A SQLite agent runner stores threads, messages and runs on your machine ([`src/server/sqlite-runner.ts`](../src/server/sqlite-runner.ts)).
- **Keyless web search** through DuckDuckGo ([`src/server/web-search.ts`](../src/server/web-search.ts)).
- **Model providers.** Settings → Models with 14 presets, keys encrypted with AES-256-GCM, a per-Dot model picker, and per-provider request handling ([`docs/MODELS.md`](MODELS.md)).
- **Connectors over MCP.** Streamable HTTP with SSE fallback, local programs behind `CONNECTORS_ALLOW_STDIO`, browser sign-in with automatic client registration, token presets, per-Dot tool grants that default to read-only, live revocation, and result redaction and size caps ([`docs/CONNECTORS.md`](CONNECTORS.md)).
- **Approvals.** Sensitive actions pause for the owner. Approvals are bound to the exact action and are single-use. Modes are `sensitive`, `writes` and `off`. Paused turns resume after a restart ([`docs/APPROVALS.md`](APPROVALS.md)).
- **Owner handoff** for password, verification-code and captcha steps ([`src/server/handoff-service.ts`](../src/server/handoff-service.ts)).
- **One turn per Dot.** Chat, voice, scheduled tasks and resumes share a lock. Scheduled tasks skip conversations that wait for the owner. A Stop button ends background work ([`src/server/turn-registry.ts`](../src/server/turn-registry.ts)).
- **Live computer view** with take-over controls ([`src/server/computer-stream.ts`](../src/server/computer-stream.ts)).
- **Configurable work limits** for steps, time, shell commands and file size ([`src/server/limits.ts`](../src/server/limits.ts)).
- **Audit trail** of computer and connector actions, and an optional notification webhook ([`src/server/notify.ts`](../src/server/notify.ts)).
- **New interface.** Sidebar with search, date groups and chat actions; tabbed Settings; connector and model galleries with brand logos; an approvals view; a Dot form with sections; and a new Dot character and logo ([`docs/brand/`](brand/README.md)).
- **Tests.** 72 test files and 1186 tests, up from 35 test files at the fork point, including a planted-secret regression test ([`tests/security.test.ts`](../tests/security.test.ts)).
- Public documentation: README, NOTICE, CONTRIBUTING, SECURITY, and guides for models, connectors, approvals and computers.

### Changed

- Conversation storage moved from the hosted CopilotKit Intelligence service to local SQLite. Voice compute, call receipts and scheduled turns run in process.
- The app, server messages and package metadata are named FullDots.
- Computer use was reworked: a live view, a compact activity display in chat, and a smoother agent loop.
- The development server accepts loopback aliases of the app origin.
- Owner actions after a handback work again, and panel errors stay visible.

### Removed

- The hosted CopilotKit Intelligence thread service.
- Parallel search and its API key.
- Slack channels and Automatic Learning, which depend on Intelligence.
- CopilotKit telemetry, and the CopilotKit developer inspector overlay.
- OpenDots demo media. The README no longer uses it.

### Security

- Telemetry is disabled in code before the runtime loads ([`src/server/privacy.ts`](../src/server/privacy.ts)). OpenRouter attribution headers are not sent.
- Model keys and connector tokens are encrypted at rest. Secrets are masked in tool results and never sent to the browser.
- The server refuses a non-loopback `HOST` without an `OWNER_TOKEN` of at least 24 characters.
- Connector discovery, registration and token requests refuse private addresses and do not follow redirects.
- A regression test plants secrets where the server keeps them and checks that none reach a response, webhook, model request, stored conversation, audit record or log line.
