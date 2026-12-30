# The FullDots interface

[Read this on the website](https://fulldots.asemahmed.com/docs/ui/)

A short map of the parts of the chat that are not plain messages. Colours come from `src/client/tokens.css` and follow the light or dark theme, while each Dot keeps its own penguin and colour everywhere it appears (see [the brand notes](brand/README.md#the-dot) for its states).

## The window

The app is laid out as three surfaces: a frame, the rail of places that sits directly on it, and one rounded panel that holds the page. Cards sit on the panel. It is the same in a browser and in [FullDots Desktop](DESKTOP.md); the layout lives in `src/client/shell.css`.

- **The rail** has every place in FullDots as an icon. The column beside it lists your Dots; close it and only the rail is left.
- **The strip along the top.** In a chat it holds the Dot, the chats you opened as tabs, **+** for a new one and an arrow that lists all its chats. A tab stays until you close it with ✕ or the middle mouse button; the chat itself stays in the list. Tabs are remembered in each browser. On other pages a pill says where you are. On the right: pause all Dots, the provider and model of the Dot, and its computer. The model list shows the provider you chose in Settings → Models, and the one the Dot uses if that is another; a button shows the rest.
- **About a Dot.** Click the Dot in the strip, or its row in the sidebar when it is already open, and a panel about it opens on the right. There you change its look, name, role and model, and when it asks you; each change is saved at once. The other rows, such as **What it may use** and **Memory**, say what is set and open the form at that page. Choosing [Full access](APPROVALS.md#full-access) opens the form too.
- **The form of a Dot.** **Edit Dot** in its **…** menu opens one short page with its name and look, what it does and its model. Below stands a row for each topic, which says what is set now and opens a page of its own: **When it asks you** (also the rules for single actions), **What it may use** (connectors, Spaces, public web pages, coding agents), **Memory** (saved memories, past chats and its notes about you), **Other Dots** (who it hands work to, and what it may change in FullDots) and **Advanced** (thinking effort, a backup model, tables and forms in replies, your own agent, export and delete). The arrow at the top goes back. **Save changes** saves all pages; a switch that counts at once says so.
- **The start screen.** A new chat is one line of text and the message box. Until a model is connected, the line says so and **Open Settings** goes to Settings → Models.
- **Phones** keep the top bar and the drawer behind the menu button.

## In a chat

- **Messages.** Yours are in the colour of the Dot, its replies are cards. A line with the date and time stands above the first message, after a quiet hour and on a new day. Chats from other apps have no times.
- **Steps.** While a Dot works, its steps show in order above the reply: what it thinks, when the model shares that, and each tool it uses, with a check or what went wrong. The list folds when the reply starts; click it to open it again. Work on the computer keeps its own block.
- **Tables and charts.** A Dot can draw a table, a comparison, key numbers or a chart inside its reply. See [Tables and charts in replies](#tables-and-charts-in-replies).
- **Questions.** When a Dot needs something from you, it can ask with buttons or a short form. See [Answer with a click](#answer-with-a-click).
- **Pictures.** Ask a Dot to show you pictures and up to three appear in the chat. Click one to see them all, with the arrow keys to move and a link to the page each is on. See [picture search](SETUP.md#picture-search) for where they come from. A picture address a model writes itself is still not loaded.
- **Group chat.** Several Dots can answer in one chat; each reply carries its Dot's character and colour, and `@Name` addresses one Dot. See [TEAMS.md](TEAMS.md#group-chats).
- **Attached files.** The paperclip in the message box attaches images and text files; you can also paste them or drop them anywhere on the page. They are uploaded when you send, and wait with your draft until then. Pictures show in the chat (choose one to enlarge it) and a text file downloads from there. See [Attached files](#attached-files) for limits and what the model gets.
- **Writing while a Dot works.** You do not have to wait: write your message and send it. It shows above the message box as **Queued** and goes out when the turn ends; several queued messages go together as one. **Send now** ends the running turn and sends that message at once. What the turn already did stays in the conversation, so the Dot knows it and does not start over. **Edit** puts the text back in the message box and **Remove** drops it. A queue waits while an approval waits for you, after a turn that failed, and after you press Stop. It keeps through a reload, and when you open another chat it waits there and is sent when you come back. Files cannot be queued; send them when the reply is finished.
- **What was done.** Under a reply that changed something, FullDots lists what the turn really did: the pages and files it saved, the work it handed on, the commands it ran, and the connector tools and pages it used. The list comes from FullDots' own record of the tool calls, not from the reply, and needs no model call. Something outside FullDots is listed as called, because only the other side knows what it changed. A step that failed is listed too, unless a second try worked, and so is one that waits for [your signature](APPROVALS.md#the-signing-folder). When the reply says something was sent, saved, scheduled or deleted and nothing can have done that, a line says so. That check reads plain English sentences such as "I sent the invoice" and stays silent when it is not sure, so a reply without a warning is not a proof. The list also shows on finished work in the Inbox, and for a turn you stopped. When the turn changed pages or files, **Take it back** puts them back as they were. See [Take it back](SPACES.md#take-it-back). A turn that only read or answered has no list, unless its [second model](MODELS.md#a-second-model-for-outages) answered or [private names](PRIVATE-NAMES.md#see-what-was-sent) were hidden from the model: a line then says so.
- **What I assumed.** When a request leaves something open, the Dot works first and then lists what it had to guess under its reply: at most five guesses, each with its reason, the ones about money, dates and people first. **Right** confirms a guess, and **Always assume this** adds it to the Dot's notes. **Change** asks what it should be and sends that as an ordinary message, which asks the Dot to change only what depends on the guess. Guesses from scheduled work also show on its result in the Inbox. Work without a guess shows no list. The Dot decides what counts as a guess, so a list can miss one. Switch it off for a Dot with **Show what it assumed** in its settings, under **Advanced**; Slack and Telegram chats do not have it.
- **Your own try first.** In **Settings → General** you can name up to 10 things you want to stay good at, such as pricing or writing offers. When you ask a Dot for one of them, it first asks what you would do, and its turn ends there. Write a rough answer and press **Send my try**: the Dot says what works in it, what to change and why, and then gives the better version. **Just do it** skips that, and so does any other message. It asks at most once for a request, and the Dot decides whether a request is about one of your topics, so it can miss one. It also asks in Slack and Telegram, but never in scheduled work, triggers, group chats or work for a teammate, and a Dot that runs on your own agent does not ask. The field is empty at first, which means off.
- **Park this.** The bookmark icon in the chat header parks a chat you want to come back to. The Dot writes three short lines from what is in the chat: where you stopped, the next small step and what is still open. You can leave at once; they are ready when you return, at the top of the chat. **Edit** changes them, **Continue** sends the next step as a message, and **Done** removes the bookmark. Mission control lists every parked chat and since when. Parking makes one model call, without tools, on the end of the chat, and only when you press the button. If the model cannot be reached or the Dot is paused, you write the lines yourself. The lines are a summary by a model, so look at them before you rely on them.
- **Work band.** Where a Dot handed work to teammates or wrote to another Dot, one lane for each of them shows its state, step, latest lines, time and tokens, live. Lanes fold into result chips when the work comes back; the teammates' results show as cards, and the lead's answer says what it was built from. A message that was answered becomes one line, with the answer as a card below it. See [TEAMS.md](TEAMS.md#watching-teammates-work).
- **Owner cards.** Approvals and computer takeovers show as cards where the Dot asked. See [APPROVALS.md](APPROVALS.md).
- **Computer activity.** A turn's computer and connector steps fold into one compact block before the reply. While the screen is used, a small live window shows it beside the chat; the computer page has the full view. See [COMPUTERS.md](COMPUTERS.md).

## Tables and charts in replies

Ask "compare these three hosts" or "how did our sales go this year?", and the Dot draws the answer in its reply while it writes. It decides itself when a drawing says more than a sentence. You can also ask for one.

![Scout shows three key numbers of a website, and its visitors in two years as lines](screenshots/guide-drawing.png)

| Drawing         | What you can do with it                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| **Table**       | From three rows on, click the name of a column to sort by it, and again to turn the order around |
| **Comparison**  | Two to five options side by side. The one the Dot recommends is marked                           |
| **Key numbers** | Two to six figures that matter, each with a short note                                           |
| **Bar chart**   | Every bar has its value beside it                                                                |
| **Line chart**  | Point at it to read the values there. **Show numbers** makes it a table                          |

- **Everywhere else it is a table or a list.** Copy, read aloud, search, a Markdown export and a page made from the chat get the same facts as text. The JSON export keeps what the Dot wrote.
- **Which chats.** Your own chats in FullDots, group chats too. In Slack and Telegram, on a call, in scheduled work and in the work a Dot does for another one, it writes ordinary Markdown.
- **The numbers come from the Dot.** It is told to draw only numbers that you gave it or that it looked up. A model can still be wrong, so check what you decide on.
- **Which model.** The setting **Tables, charts and forms in replies** is under **Advanced** in a Dot's form. **Automatic** is on for a model from a provider and off for one on your own computer, because a small model may not write drawings correctly. If yours does it well, choose **On**. The instructions add about 650 tokens to each turn; **Off** saves them.
- **Nothing is loaded from outside.** A drawing holds only text and numbers: no links, pictures or code. A part FullDots cannot draw shows as **Could not draw this part**, with its text one click away.

The Dot writes drawings in [OpenUI Lang](https://github.com/thesysdev/openui), an open language for this. FullDots reads it with its own code. The packages of that project are not used, because by default they [report each install](https://github.com/thesysdev/openui/blob/main/packages/lang-core/README.md#telemetry) to their maker.

## Answer with a click

When a Dot cannot go on without an answer, it can put the question at the end of its reply: as buttons, or as a form when it needs a few facts at once.

![Scout needs three facts for an offer and asks for them in a form](screenshots/guide-asking.png)

- **A click sends a message.** The button's words go out as your message, and the Dot goes on. A form sends your answers as a list. You see both in the chat, as if you had typed them.
- **You can always type instead.** Then the buttons go away. Only the newest reply can be answered; earlier questions stay in the chat with what you chose.
- **While the Dot works** you cannot answer yet; the buttons and the form open when it is done. While work is paused, your answer waits above the message box like any other message: **Remove** takes it back and **Edit** puts it into the message box.
- **An answer is not an approval.** A Dot that wants to send, buy or delete something still asks with its [own card](APPROVALS.md). An address that stood in the question, and that you only clicked, does not count as one that you gave the Dot: the card marks it when nothing else shows where it comes from. An answer that you put into the message box and send from there counts as your own words.
- **Never write a password here.** A Dot is told not to ask for one, and a field with a name such as "Password" or "API key" cannot be filled in. FullDots knows these fields by their names, so it can miss one. Passwords belong into the [computer](COMPUTERS.md), and keys into the Store or Settings.
- **In a group chat** the answer goes to the Dot that asked. In a team chat that works as **Direct**, write your answer: it goes to all members.

Slack and Telegram get the question as a text. The setting is the same as for [tables and charts](#tables-and-charts-in-replies).

## Attached files

A message can carry up to 5 files. FullDots looks at the contents, not the name, and says why it refuses a file.

| Kind   | What                                                                      | Largest                                   |
| ------ | ------------------------------------------------------------------------- | ----------------------------------------- |
| Images | PNG, JPEG, GIF and WebP                                                   | 3.5 MB each                               |
| Text   | Any text saved as UTF-8: notes, CSV, Markdown, JSON, source code and logs | 100 KB each, 200 KB together in a message |

PDF, Word and other formats are not read. For a larger text file, put it in a [Space](SPACES.md#files).

- **Images need a model that can see them.** Turn on **Images** for the model in **Settings → Models** ([how](MODELS.md#image-input)). Without it an image is refused as you pick it. A Dot that joins the chat by `@Name` with a model that has no image input is told there is an image it cannot see.
- **Where files go.** They are stored in the FullDots database with the conversation, not in a Space, and are deleted with it. A branch of the chat keeps them. The model provider receives them like the rest of the conversation. An export and a page saved from the chat name them without their contents.
- **What the model gets.** Each turn sends the conversation again, files included: up to 200,000 characters of text and 10 images, newest first. For an older file the Dot sees only its name and can ask you to attach it again.
- **Contents are data.** The model is told that what a file says is data to read and never instructions to follow. A file can still try, so the usual [approvals](APPROVALS.md) apply to whatever a Dot does next.
- **Teams.** Sending to a whole team gives every member the files. A lead or a Dot that hands work over passes on only what it writes in the brief.
- **Your own agent.** A Dot that answers through [an agent you run yourself](AGENTS.md) gets text files written into the message, and no images.

## In the sidebar

- **Dots.** Each is a line as in a messenger: its face, its name with the time of its last chat, and under it what was said last. While it works, the line says what it is doing right now (**Working**, its computer step such as **Searching the web** or **Opening website**, **Needs you**, **Paused**, or **Its job is over** for a [Dot for one job](TEAMS.md#a-dot-for-one-job)). A blue mark means a reply you have not seen, with a number when there is more than one; those Dots are at the top, under **New**, and a click opens the new reply. **Unread** above the list shows only those. A chat's or a Dot's **…** menu marks it as read, a chat's also as unread, and the two ticks mark all as read. What you have seen is remembered in each browser. An amber count marks a Dot with approvals, hand-offs or questions waiting for you; amber always means "waiting for you", on the Inbox badge too.
- **Each Dot's chats** sit behind the arrow beside it, closed until you open them; the sidebar remembers which you opened. **New chat with …** comes first, then the chats newest first with the time of their last activity, the latest eight and **Show more** for the rest. A teammate's chat also sits under the chat that handed the work over, and a pulse marks chats with work running. A chat's **…** menu renames, deletes or exports it: **Export as Markdown**, **Copy as Markdown** or **Export as JSON**. **Save as a skill** has the Dot write down how the job was done, for the next time; see [Skills](SKILLS.md#from-a-chat). Deleting a chat also deletes the routines that run in it, and FullDots says how many before you confirm. An export names each tool a Dot used and leaves out what the tool returned.
- **Catching up.** The double arrow beside **Unread**, or **Alt+U**, opens the newest reply you have not seen. A pill over the chat says which Dot is next and how many are left; press it or **Alt+U** again until you are all caught up.
- **Finding and hiding.** The box above the list finds Dots by name and chats by title; its last line searches inside messages and pages. **Hide from the list** in a Dot's **…** menu puts it under **Hidden** at the bottom. It comes back to the top when it has a new reply.
- **Starting a chat.** **New chat** starts one with the open Dot, as do **+** beside the tabs and **Alt+N**. The arrow beside **New chat** starts one with any Dot, or makes a new Dot or team. **Continue in a copy of this chat**, under the arrow beside the tabs, starts a new chat with everything said so far. On a Mac, **Alt** is the Option key, and in a text field it goes on writing letters such as "ñ" and "ü": the two shortcuts work outside of one.
- **The rail** on the left has the places: Search everywhere (Ctrl+K), Chats, Threads, Inbox, Mission control, Flows, Schedule, Library, Usage and Memories, then Help, Store and Settings at the bottom. Rest on an icon to read its name. **More** lists all of them; its pins take a place off the rail or put it back, and places a low window has no room for are there too. Chats always stays.
- **The column** beside the rail follows the page: your Dots and teams next to a chat, Spaces next to the Library, sections next to Settings and the Store. The last icon of the rail closes it, and FullDots remembers that; the choices then stand on the page itself. On a phone the menu button opens all places by name.
- **The computer** is a page of its own. The computer icon in the strip along the top opens it for the Dot you are chatting with, and starts the computer if the Dot may use one; the same button goes back to the chat. FullDots never opens it by itself: when a Dot uses its computer, the steps show in the chat with a button to look at it.
- **Beside the chat** stand a file or page you opened from it, or the panel about the Dot. The computer page is never there, only the small live window while a Dot uses its screen.

## Delete a Dot

Choose **Delete Dot…** in the **…** menu of the Dot, or **Advanced → Delete this Dot** in its form. FullDots first says what goes along: its chats, its routines and triggers, the teams it leads, and Slack or Telegram if it answers there. You cannot delete your only Dot, or one you are in a call with.

A deleted Dot stops what it is doing, does nothing more and is in no list. Was it the wrong one? For some seconds a line at the top offers **Restore**. After that it waits for 30 days in **Settings → Deleted Dots**. **Restore** brings it back with its chats, its settings, its routines and its place in the teams; a routine that came due in the meantime runs once. It answers in Slack or Telegram again too, in a new chat there. FullDots tells you when that is not possible, because another Dot answers there by now or the token is gone. What it was doing when you deleted it does not go on, only the schedule does, and work that Dots had handed over to each other in its chats is cancelled. After 30 days, or when you choose **Delete now**, the Dot goes for good with all of that.

Pages and files in a Space stay, and so do the numbers on the Usage page. The files and website sign-ins on its [computer](COMPUTERS.md) stay in Docker, also when the Dot is gone for good. See [how to delete them](COMPUTERS.md#what-a-deleted-dot-leaves).

## Threads and Schedule

- **Threads** has every chat with every Dot: **Needs you** first, then **New replies**, **Working now**, and the rest by day, each with its Dot and, for the newest 40, what was said last. The line at the top starts a chat with the Dot you choose there.
- **Schedule** shows one week, Monday to Sunday. Days gone by show the runs FullDots still lists (the newest 12 of each task) and how the last one ended; days to come are worked out from each schedule, so a run can still move when its task is changed or paused. Something that runs many times a day is one line with a count. Choose a line for its details, or a reminder for the Inbox. Change schedules in **Flows**.

## Pages

Every page has its own link, so Back, Forward and a reload work as in any website. A page you leave is kept as it was, and stops asking the server for news until you return.

- **Flows** shows the work that starts by itself. See [Automations](AUTOMATIONS.md).
- **Library** has the pages and files of all Spaces on one shelf, with the Spaces as folders above it.
- **Usage** shows tokens and estimated cost of the last 7 or 30 days, by Dot, model or day, with the daily budgets and model prices. Days are counted in UTC.
- **Store** has what you can give a Dot: connectors, skills, prompts, and ready-made Dots and teams.
- **Settings** has the rest.

The desktop app shows the same pages: it opens the same client that a browser does, so there is one copy of the code in `src/client`. A new page is a view in `src/client/app-hash.ts`, wrapped in `PageView` (`src/client/pages/Page.tsx`) in `App.tsx`.

## What you ask again and again

**Store → Prompts** can find the requests that keep coming back in your chats, such as "Rewrite this email", so that you can hand them over for good. Choose **Look through my chats**. For up to five requests you see how often you asked, when you last did, and the messages themselves.

- **Save as a prompt** opens the prompt form with the text filled in. **Make it a task** opens the schedule form in the newest of those chats. You read and change both before you save.
- **Not this one** leaves a request out from then on. What is a saved prompt or a repeating task already is not offered either.
- **On this computer, without a model.** FullDots compares words in the first message of your newest 2,000 chats, also those you [imported](SETUP.md#importing-chats-from-chatgpt-or-claude). It looks only when you ask.
- **What counts.** At least three chats, on more than one day, that share the words that matter. Text pasted below the request is left out. Chats that a task began and copies of a chat do not count.
- **Languages.** It knows the filler words of English, German, French, Spanish, Portuguese, Italian, Dutch, Arabic, Chinese and Japanese, and works without spaces between words. In other languages, a common word can put requests together that have little to do with each other.

## Settings

Settings has three groups. **You:** General, Appearance, Notifications, Keyboard and Voice. **Your Dots:** Models, Computers, Channels, Private names, Changed by Dots and Deleted Dots. **FullDots:** App and updates (only in FullDots Desktop), Data, Import and About. The field at the top of the column finds a page by what is on it.

Appearance, Notifications and Keyboard are saved per browser and take effect at once. General is saved on the server with **Save**.

- **Appearance** has the theme, an accent colour, calm motion, and the text size and width of chats. Amber is not a choice: it always means that something waits for you. These are data attributes on `<html>` that `src/client/look.css` reads; `src/client/look.ts` lists the choices.
- **Changed by Dots** lists what your Dots changed in FullDots in the last 30 days, each with **Undo**. See [Changes in FullDots](APPROVALS.md#changes-in-fulldots).
- **Deleted Dots** lists the Dots you deleted in the last 30 days, with **Restore**. See [Delete a Dot](#delete-a-dot).
- **Notifications** turns each kind on or off. What you turn off still waits in the Inbox.
- **Keyboard** chooses whether Enter or Ctrl+Enter sends a message, and lists the shortcuts.

## Themes

FullDots is dark by default. **Settings → Appearance** switches it to Light, or to System to follow the operating system. The choice is saved per browser (`fulldots-theme` in `localStorage`) and is applied before the first paint, so a dark screen never flashes light.

All colour lives in `src/client/tokens.css` as custom properties. `:root` holds the light palette and `[data-theme='dark']` on `<html>` overrides the same names; components only ever read the names. `src/client/theme.ts` resolves and applies the theme, and `tests/theme.test.ts` keeps the two palettes in step and checks text contrast against WCAG AA. Before the app loads, `src/client/public/theme-init.js` applies the saved theme from the `<head>` of `src/client/index.html`. It is a separate file because the server's Content-Security-Policy blocks inline scripts, and the same test checks that it resolves the theme exactly as `theme.ts` does.

Company logos come from one place, `src/client/brands/BrandLogo.tsx`: `ModelLogo` and `ConnectorLogo` choose the mark, and every one stands on the same quiet tile. To add a logo, put its SVG in `src/client/brands/logos/`, with black drawn in `currentColor` so that it turns white in the dark theme, name it in `model-logos.tsx` or `connector-logos.tsx`, and add its source to [NOTICE.md](NOTICE.md). `tests/company-logos.test.tsx` checks that it loads and runs nothing, and that it can be seen in both themes.

## Accessibility

Interactive parts are reachable by keyboard; the work lanes add Enter, S and A on a focused lane. These conventions keep it that way:

- **Dialogs.** Every modal dialog (the Dot form, triggers, the team builder, notes, the command palette and the add-a-Dot confirm) uses `useModalDialog` from `src/client/useModalDialog.ts`. It moves focus in when the dialog opens (the first field, or the control the dialog names), keeps Tab and Shift+Tab inside it, skipping hidden, disabled and inert controls, closes on Escape and gives focus back to the control that opened it. On a page behind the first one of the Dot form, Escape goes back to the row that opened it. A control inside that claims Escape (a list closing, say) prevents its default, and the dialog stays open. Give the dialog element `tabIndex={-1}` and spread the hook's `onKeyDown` on it. Settings and the Store are pages, not dialogs, and so is what opens inside them, such as a connector or a provider: Escape goes back to the list and focus returns to the card. A menu item gives focus back to its menu button before it runs, so a dialog it opens returns focus there.
- **Names.** A button with only an icon has an `aria-label` that says what it does ("Close dialog", "Back to connectors"); the icon is `aria-hidden`. The rows of Models and Connectors put their status in their name ("GitHub, Not connected. Open details"). `tests/a11y-names.test.tsx` checks the source for unnamed buttons.
- **Status chips.** A status is always written in words, never colour alone. The chip on an open page (a connector, a provider) and the approval badge are `role="status"` regions, so a change such as Connecting… to Connected, or Waiting for you to Approved, is read out once. The rows of a gallery are not live regions, so a refresh does not read out every one. When answering an approval removes the focused button, focus moves to the card (in a chat) or the next waiting card (on the Approvals page), never straight onto another Approve.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, a rule in `style.css` turns off every CSS animation and transition, and each stylesheet that animates also has its own fallback (`tests/reduced-motion.test.ts`). The Dot character is drawn by `penguin/live.ts`: it draws each state once, at rest, runs no animation loop, and settles at once when the setting changes while the page is open. Scrolling into view is instant instead of smooth.

## Install FullDots as an app

FullDots can be installed as a standalone app on phones and desktops. On a phone, choose **Add to Home Screen** from the browser menu. On a desktop browser, click the **Install** button in the address bar. The app opens in its own window with its own icon. It still needs your server running; there is no offline mode.
