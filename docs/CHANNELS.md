# Talk to your Dots from Slack and Telegram

[Read this on the website](https://fulldots.asemahmed.com/docs/channels/)

Open **Settings → Channels**. Each channel is off until you enable it and save.
Choose the Dot that answers and explicitly list your owner accounts. FullDots
connects directly to Slack or Telegram with your own bot. No hosted CopilotKit
account or public callback URL is needed.

## Slack

1. Create an app at [Slack Apps](https://api.slack.com/apps) for your workspace.
2. Enable **Socket Mode**. Create an app-level token with `connections:write`.
3. Under **OAuth & Permissions**, add bot scopes `chat:write`, `app_mentions:read`
   and `im:history`. These cover replies, mentions and direct messages. FullDots
   does not need profile, email, file-upload or administrator scopes.
4. Enable **Event Subscriptions**, subscribing to `app_mention` and `message.im`.
   Enable **Interactivity** for the approval buttons. Socket Mode carries these
   events without a Request URL. Enable the app's Messages tab so you can send DMs.
5. Install the app into your workspace. Copy the bot token and app-level token
   into Settings → Channels → Slack. Invite the bot to the channels you use.
6. Enter the allowed workspace ID and your Slack member ID. Find your member ID
   under your profile's **More → Copy member ID**. The workspace ID is the team
   segment of Slack's browser URL. List additional owner member IDs only if those
   accounts should have the same authority as you.
7. Choose a Dot, enable Slack and click **Save Slack**. Wait for **Connected**.
   DM the bot or mention it in a channel. Mention it again within the same thread
   to continue that conversation. Replies stay in that thread; flat DMs stay in
   the DM. Other senders and workspaces are ignored.

For a stop command, add `/stop` under the Slack app's Slash Commands and grant
the `commands` scope, then reinstall. It stops the channel's chosen Dot. You can
also stop a turn in FullDots. See [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/).

## Telegram

1. Talk to [@BotFather](https://t.me/BotFather) in Telegram and use `/newbot`.
   Copy its bot token into Settings → Channels → Telegram.
2. Enter your numeric Telegram user ID in **Allowed Owner User IDs**. Use trusted
   Telegram account information to obtain the ID; do not enter a display name or
   username. You may restrict the channel further with an **Allowed Chat ID**.
3. For a private owner DM, you can instead enter its positive chat ID and leave
   the user list empty. FullDots checks that the sender is that same user in a
   private chat. Groups always require an explicit owner user list.
4. Choose a Dot, enable Telegram and click **Save Telegram**. Wait for
   **Connected**, then send the bot a message. In groups, address the bot by its
   username or reply to it. Forum topics stay separate. Use `/stop` to stop the
   chosen Dot's active turn.

FullDots uses long polling. Run only one instance for each bot token and remove
an old webhook before switching an existing bot to FullDots. No webhook server
is started. See the [Telegram Bot API](https://core.telegram.org/bots/api).

## Voice messages

Send your Telegram bot a voice message while you walk, and FullDots sorts it. Your [Inbox](APPROVALS.md#the-inbox) then shows a card for each reminder, note and draft in it, with the sentence it came from. **Nothing is saved or sent until you keep it.** Keep a card as it is, change it first, or discard it. Under the bot's answer, **Keep all** keeps every card that is complete.

- **A reminder** becomes one of your [reminders](AUTOMATIONS.md#reminders). When you named no day, the card asks for it.
- **A note or a draft** becomes a page in the Space of the Dot. A draft is a text for you to copy; FullDots does not send it.
- **A question or a request** with nothing to keep goes to the Dot like any other message, and it answers.
- **Misheard?** Open **Everything you said** on the card, correct the text and press **Sort again**. This works until you keep the first card.

### Set it up

Voice messages are off until you choose what turns speech into text, under **Settings → Voice**. The list shows the providers from **Settings → Models** that can do it.

| Provider          | Model FullDots fills in  | Where the recording goes |
| ----------------- | ------------------------ | ------------------------ |
| OpenAI            | `gpt-transcribe`         | OpenAI                   |
| Groq              | `whisper-large-v3-turbo` | Groq                     |
| Mistral           | `voxtral-mini-latest`    | Mistral                  |
| A custom provider | none, type its name      | your own server          |

To keep recordings on your own computer, run a Whisper server that has OpenAI's `/v1/audio/transcriptions`, and add it under **Settings → Models** as a custom provider:

- [Speaches](https://speaches.ai): base URL `http://localhost:8000/v1`, and as the model one you have downloaded there.
- [whisper.cpp](https://github.com/ggml-org/whisper.cpp): start its server with `--inference-path /v1/audio/transcriptions --convert`, which needs ffmpeg. Base URL `http://localhost:8080/v1`; the model can have any name.

When FullDots runs in Docker, or the Whisper server on another machine at home, `localhost` does not reach it, and a custom provider may use no other private address. Set `MODEL_PROVIDERS_ALLOW_LAN=true` in `.env`, and add the server as **LM Studio** instead, with a base URL such as `http://host.docker.internal:8000/v1`. It only has to speak the same API. See [Local providers](MODELS.md#local-providers).

### Where your voice goes

- **The recording** goes from Telegram to FullDots and from there to the provider you chose. FullDots keeps it in memory for that time only and never writes it to disk. Telegram keeps its own copy in your chat, and a provider follows its own rules.
- **The text** goes to the model of the Dot, in one call without tools, to be sorted. It stays in the conversation, like a message you typed, and on the card until you decided about everything on it.
- **With [private names](PRIVATE-NAMES.md#pictures-and-voice)** on the list, a recording only goes to a speech model on your own computer, unless you allow others.
- **When that provider is gone** or turned off, the bot says so. FullDots never sends a recording to another one instead.
- **Limits.** Up to 15 minutes and 15 MB for each message. The list of [what a Dot spent](AUTOMATIONS.md#what-a-run-costs-before-it-starts) has the sorting, but not what a provider charges for speech.

Slack has no voice messages for bots here; write there instead.

## What a Dot can do from here

A Dot works here with the same settings as in FullDots. Two things to know:

- **FullDots is not changed from here.** A Dot cannot make or change routines, other Dots or connectors when you ask it in Slack or Telegram. It tells you to ask in a chat in FullDots. This also holds for a Dot with [Full access](APPROVALS.md#full-access), which otherwise acts here without asking, as it does in FullDots.
- **Other Dots can help.** A Dot can [write to another Dot](TEAMS.md#dots-that-write-to-each-other) or hand it work, and what comes of it arrives here by itself.

## Approvals, pause and restart

An action that needs approval sends its summary, tool and redacted arguments,
followed by **Approve** and **Deny** buttons. Read the details before choosing.
An action longer than 8,000 characters is not sent and gets no buttons: the
message says how long it is, and you read and decide it in FullDots.
When the action holds an email address or a link the Dot never read, the message
names it, with the closest one it did read.
Only a listed owner can use a button. Buttons are single-use and bound to that
exact action and conversation. A text reply such as “yes” never approves.
Expired, changed or already decided actions cannot be approved again. The same
approval remains available in FullDots. Approval decisions use FullDots' normal
approval service and resume queue.

Button records and conversation mappings are stored in SQLite, so pending
buttons survive a server restart until the approval expires. Changing channel
settings invalidates old buttons and starts fresh channel conversation mappings.
Global pause, Dot pause and stopping a turn use the same controls as app turns.
Messages received while paused do not start work; resume and send a new message.
Stopping or restarting does not undo actions already completed.

Replies are sent after each turn, split to fit the platform. Saved pages and
Space files appear as FullDots links. Set `APP_ORIGIN` to the FullDots address
you can open from your messaging device; links still require owner sign-in.
FullDots retries failed deliveries up to five times without rerunning the Dot.
A failed message holds later replies and approval buttons in that conversation;
check its chat and approvals in FullDots. After a crash, a reply can arrive twice
if the platform accepted it before FullDots recorded delivery. Duplicate inbound
events do not rerun work. Interrupted work is not replayed from channel messages;
review the chat before sending a new request.

## Tokens and privacy

Tokens are encrypted with the existing connector key and are never returned to
the browser. Settings show **Set** or **Not set**. Blank token inputs keep the
saved token; **Clear saved token**, then Save, removes it. Disable the channel
before removing a required token. Back up the database and connector key together.
No new environment settings are required.

Messages, replies and approval details pass through Slack or Telegram and your
configured model provider. A group or Slack channel's other members may read
them even though only your listed owners can issue requests or press buttons.
Use a private conversation for private work. Unauthorized senders are ignored
silently. The log records only an ignored-event count, never their message text.
Provider failures expose only a safe error name and HTTP status when available.
File uploads and edits are not channel task inputs in this release; send a text
request and use FullDots links for saved artifacts. What happens to a recording is
under [Where your voice goes](#where-your-voice-goes).

## Implementation

The MIT channel SDK adapters run directly through their public `start(sink)`
and `post` methods. FullDots owns the runner, SQLite state, locking, deduplication,
delivery retries and durable ActionStore. The SDK's hosted default runner and
in-memory action registry are not used. A test starts the real Slack adapter
against fake transport edges and runs a normal Dot turn without Intelligence.
