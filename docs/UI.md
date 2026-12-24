# The FullDots interface

A short map of the parts of the chat that are not plain messages. Colours come from `src/client/tokens.css` and follow the light or dark theme, while each Dot keeps its own penguin and colour everywhere it appears (see [the brand notes](brand/README.md#the-dot) for its states).

## The window

The app is laid out as three surfaces: a frame, the rail of Dots that sits directly on it, and one rounded panel that holds the page. Cards sit on the panel. It is the same in a browser and in [FullDots Desktop](DESKTOP.md); the layout lives in `src/client/shell.css`.

- **The rail.** Your Dots as a slim column of faces, with the other places as icons below. The panel icon at its top opens the full sidebar, and FullDots remembers which you prefer.
- **The strip along the top.** A pill in the middle says where you are. On the right are two icons: pause all Dots, and the computer panel. On the start screen the strip is empty.
- **The start screen.** A new chat is one line of text and the message box. Until a model is connected, the line says so and **Open Settings** goes to Settings → Models.
- **Phones** keep the top bar and the drawer behind the menu button.

## In a chat

- **Group chat.** Several Dots can answer in one chat; each reply carries its Dot's character and colour, and `@Name` addresses one Dot. See [TEAMS.md](TEAMS.md#group-chats).
- **Attached files.** The paperclip in the message box attaches images and text files; you can also paste them or drop them anywhere on the page. They are uploaded when you send, and wait with your draft until then. Pictures show in the chat (choose one to enlarge it) and a text file downloads from there. See [Attached files](#attached-files) for limits and what the model gets.
- **Writing while a Dot works.** You do not have to wait: write your message and send it. It shows above the message box as **Queued** and goes out when the turn ends; several queued messages go together as one. **Send now** ends the running turn and sends that message at once. What the turn already did stays in the conversation, so the Dot knows it and does not start over. **Edit** puts the text back in the message box and **Remove** drops it. A queue waits while an approval waits for you, after a turn that failed, and after you press Stop. It keeps through a reload, and when you open another chat it waits there and is sent when you come back. Files cannot be queued; send them when the reply is finished.
- **What was done.** Under a reply that changed something, FullDots lists what the turn really did: the pages and files it saved, the work it handed on, the commands it ran, and the connector tools and pages it used. The list comes from FullDots' own record of the tool calls, not from the reply, and needs no model call. Something outside FullDots is listed as called, because only the other side knows what it changed. A step that failed is listed too, unless a second try worked, and so is one that waits for [your signature](APPROVALS.md#the-signing-folder). When the reply says something was sent, saved, scheduled or deleted and nothing can have done that, a line says so. That check reads plain English sentences such as "I sent the invoice" and stays silent when it is not sure, so a reply without a warning is not a proof. The list also shows on finished work in the Inbox, and for a turn you stopped. When the turn changed pages or files, **Take it back** puts them back as they were. See [Take it back](SPACES.md#take-it-back). A turn that only read or answered has no list, unless its [second model](MODELS.md#a-second-model-for-outages) answered or [private names](PRIVATE-NAMES.md#see-what-was-sent) were hidden from the model: a line then says so.
- **What I assumed.** When a request leaves something open, the Dot works first and then lists what it had to guess under its reply: at most five guesses, each with its reason, the ones about money, dates and people first. **Right** confirms a guess, and **Always assume this** adds it to the Dot's notes. **Change** asks what it should be and sends that as an ordinary message, which asks the Dot to change only what depends on the guess. Guesses from scheduled work also show on its result in the Inbox. Work without a guess shows no list. The Dot decides what counts as a guess, so a list can miss one. Switch it off for a Dot with **Show what it assumed** in its settings; Slack and Telegram chats do not have it.
- **Your own try first.** In **Settings → General** you can name up to 10 things you want to stay good at, such as pricing or writing offers. When you ask a Dot for one of them, it first asks what you would do, and its turn ends there. Write a rough answer and press **Send my try**: the Dot says what works in it, what to change and why, and then gives the better version. **Just do it** skips that, and so does any other message. It asks at most once for a request, and the Dot decides whether a request is about one of your topics, so it can miss one. It also asks in Slack and Telegram, but never in scheduled work, triggers, group chats or work for a teammate, and a Dot that runs on your own agent does not ask. The field is empty at first, which means off.
- **Park this.** The bookmark icon in the chat header parks a chat you want to come back to. The Dot writes three short lines from what is in the chat: where you stopped, the next small step and what is still open. You can leave at once; they are ready when you return, at the top of the chat. **Edit** changes them, **Continue** sends the next step as a message, and **Done** removes the bookmark. Mission control lists every parked chat and since when. Parking makes one model call, without tools, on the end of the chat, and only when you press the button. If the model cannot be reached or the Dot is paused, you write the lines yourself. The lines are a summary by a model, so look at them before you rely on them.
- **Work band.** Where a Dot handed work to teammates, one lane per teammate shows its state, step, latest lines, time and tokens, live. Lanes fold into result chips when the work comes back; the teammates' results show as cards, and the lead's answer says what it was built from. See [TEAMS.md](TEAMS.md#watching-teammates-work).
- **Owner cards.** Approvals and computer takeovers show as cards where the Dot asked. See [APPROVALS.md](APPROVALS.md).
- **Computer activity.** A turn's computer and connector steps fold into one compact block before the reply; the live screen is in the side panel. See [COMPUTERS.md](COMPUTERS.md).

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

- **Dots, and only Dots.** Under each name: what the Dot is doing right now (**Working**, its computer step such as **Searching the web** or **Opening website**, **Needs you**, **Paused**), or its role while it is idle. An amber count marks a Dot with approvals, hand-offs or questions waiting for you; amber always means "waiting for you", on the Inbox badge too.
- **Each Dot's chats** sit behind the arrow beside it, closed until you open them; the sidebar remembers which you opened. **New chat with …** comes first, then the chats newest first with the time of their last activity, the latest eight and **Show more** for the rest. A teammate's chat also sits under the chat that handed the work over, and a pulse marks chats with work running. A chat's **…** menu renames, deletes or exports it: **Export as Markdown**, **Copy as Markdown** or **Export as JSON**. An export names each tool a Dot used and leaves out what the tool returned.
- **The footer** has Search everywhere (Ctrl+K), Inbox, Mission control, Spaces, Teams, Scheduled and activity, and Memories as icons, then **Settings** and **Apps**. Apps shows the logos of a few apps you can connect (Gmail, Google Calendar, GitHub, Notion) and opens Settings → Connectors. Spaces and Teams open a panel above the footer with their pages, files and teams; Escape closes it.
- **The computer panel** is on the right. It stays closed until you open it with the computer icon in the strip along the top, or until a Dot starts using its computer or you open a file from the chat. Close it with ✕; FullDots remembers your choice. It shows the computer of the Dot you are chatting with. On narrower windows it slides over the chat, and on a phone the sidebar is a drawer behind the menu button.

## What you ask again and again

**Settings → Prompts** can find the requests that keep coming back in your chats, such as "Rewrite this email", so that you can hand them over for good. Choose **Look through my chats**. For up to five requests you see how often you asked, when you last did, and the messages themselves.

- **Save as a prompt** opens the prompt form with the text filled in. **Make it a task** opens the schedule form in the newest of those chats. You read and change both before you save.
- **Not this one** leaves a request out from then on. What is a saved prompt or a repeating task already is not offered either.
- **On this computer, without a model.** FullDots compares words in the first message of your newest 2,000 chats, also those you [imported](SETUP.md#importing-chats-from-chatgpt-or-claude). It looks only when you ask.
- **What counts.** At least three chats, on more than one day, that share the words that matter. Text pasted below the request is left out. Chats that a task began and copies of a chat do not count.
- **Languages.** It knows the filler words of English, German, French, Spanish, Portuguese, Italian, Dutch, Arabic, Chinese and Japanese, and works without spaces between words. In other languages, a common word can put requests together that have little to do with each other.

## Themes

FullDots is dark by default. **Settings → General → Appearance** switches it to Light, or to System to follow the operating system. The choice is saved per browser (`fulldots-theme` in `localStorage`) and is applied before the first paint, so a dark screen never flashes light.

All colour lives in `src/client/tokens.css` as custom properties. `:root` holds the light palette and `[data-theme='dark']` on `<html>` overrides the same names; components only ever read the names. `src/client/theme.ts` resolves and applies the theme, and `tests/theme.test.ts` keeps the two palettes in step and checks text contrast against WCAG AA. Before the app loads, `src/client/public/theme-init.js` applies the saved theme from the `<head>` of `src/client/index.html`. It is a separate file because the server's Content-Security-Policy blocks inline scripts, and the same test checks that it resolves the theme exactly as `theme.ts` does.

## Accessibility

Interactive parts are reachable by keyboard; the work lanes add Enter, S and A on a focused lane. These conventions keep it that way:

- **Dialogs.** Every modal dialog (the Dot form, Settings, triggers, the team builder, notes, the command palette and the add-a-Dot confirm) uses `useModalDialog` from `src/client/useModalDialog.ts`. It moves focus in when the dialog opens (the first field, or the control the dialog names), keeps Tab and Shift+Tab inside it, skipping hidden, disabled and inert controls, closes on Escape and gives focus back to the control that opened it. A control inside that claims Escape (a list closing, say) prevents its default, and the dialog stays open. Give the dialog element `tabIndex={-1}` and spread the hook's `onKeyDown` on it. Pages inside Settings, such as a connector or a provider, are not dialogs: Escape goes back to the list and focus returns to the card. A menu item gives focus back to its menu button before it runs, so a dialog it opens returns focus there.
- **Names.** A button with only an icon has an `aria-label` that says what it does ("Close dialog", "Back to connectors"); the icon is `aria-hidden`. Cards put their status in their name ("GitHub, Not connected. Open details"). `tests/a11y-names.test.tsx` checks the source for unnamed buttons.
- **Status chips.** A status is always written in words, never colour alone. The chip on an open page (a connector, a provider) and the approval badge are `role="status"` regions, so a change such as Connecting… to Connected, or Waiting for you to Approved, is read out once. Gallery cards are not live regions, so a refresh does not read out every card. When answering an approval removes the focused button, focus moves to the card (in a chat) or the next waiting card (on the Approvals page), never straight onto another Approve.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, a rule in `style.css` turns off every CSS animation and transition, and each stylesheet that animates also has its own fallback (`tests/reduced-motion.test.ts`). The Dot character is drawn by `penguin/live.ts`: it draws each state once, at rest, runs no animation loop, and settles at once when the setting changes while the page is open. Scrolling into view is instant instead of smooth.

## Install FullDots as an app

FullDots can be installed as a standalone app on phones and desktops. On a phone, choose **Add to Home Screen** from the browser menu. On a desktop browser, click the **Install** button in the address bar. The app opens in its own window with its own icon. It still needs your server running; there is no offline mode.
