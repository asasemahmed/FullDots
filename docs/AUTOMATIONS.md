# Always-on work: goals, triggers and usage

[Read this on the website](https://fulldots.asemahmed.com/docs/automations/)

Dots can work without you in the chat. Scheduled tasks, standing goals and triggers each start a turn in a conversation on the server, even with the browser closed. Every one of those turns follows the usual rules: one turn per Dot at a time, approvals for risky actions, owner handoff for passwords and codes, and the limits in `.env`.

Open **Flows** in the sidebar to see everything that runs in the background. Each schedule and trigger is drawn as one line: what starts it, the Dot that does it, and what it does, with a mark for each of its last runs. **New flow** adds one. Tasks that run once are listed below. What your Dots use and cost is on the **Usage** page.

## Scheduled tasks and goals

Use the clock button in a conversation. You can choose one of four kinds of work:

| Kind   | What it does                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------- |
| Once   | Runs one time, right away.                                                                                              |
| Repeat | Runs again after each run, at the interval you pick, or at a time of day on the days you pick.                          |
| Check  | Runs on a schedule, only looks, and tells you only when there is something. See [Checks](#checks).                      |
| Goal   | Runs on a schedule until the Dot decides the goal is achieved, then stops. Each run is a turn in the same conversation. |

A goal's run starts with "Standing goal, run N" and the objective. The Dot reads what earlier runs did in the conversation, takes the next step, and calls `mark_goal_done` with a short summary once the goal is achieved. Only the goal's own scheduled turn can close it; a chat message cannot. The summary appears in the task list, and the goal is marked **Achieved**.

Repeats, checks and goals take an optional run limit ("Stop after"). When it is reached, nothing more is scheduled.

### Just say it

You can also ask for it in a chat: "Look at our status page every weekday at 8 and tell me when something is wrong." The Dot fills in what it will do and when, and asks for your approval on a card. **Approve** starts it, and nothing is scheduled before that. A Dot can plan repeating work, checks and goals this way, with a limit on the number of runs if you want one, and work for one later time within a week: "Tomorrow at 9, collect the news on X." See [Let a Dot change its routines](#let-a-dot-change-its-routines).

When you have turned off **Routines** for a Dot, it can still propose repeating work and checks. The card under its reply then has **Turn on**, which starts it, and **Change**, which opens the form with everything filled in. For a goal or a limit on the number of runs, use the clock button.

A Dot cannot do this in background work, in a group chat or in Slack and Telegram.

### Let a Dot change its routines

A routine is work that a Dot does by itself at set times: a schedule, a [check](#checks), a goal, or work for one later time within a week. You can ask a Dot in a chat to create, change, pause, resume, run or delete its routines. This is on for every Dot. To keep a Dot from it, open its form and turn off **Routines** under **Other Dots → Managing FullDots**. A Dot that you imported from a file starts with it off.

- **You see every change first.** The card shows the task, the time and the end of the routine as they are and as they would be, and when it runs next, in FullDots' words and not in the Dot's. It asks in every approval mode, and there is no **Allow** for it. Only a Dot with [Full access](APPROVALS.md#full-access) makes and changes its routines without a card, and still asks before it deletes one. See [Changes in FullDots](APPROVALS.md#changes-in-fulldots).
- **FullDots makes the change itself**, exactly as the card says. When something else changed the routine in between, nothing happens and you get a new card.
- **Only in your own chat with the Dot.** Not in background work, so a routine cannot plan more routines, and not for a teammate, in a group chat, in Slack or in Telegram.
- **Only its own.** A Dot reaches the routines of the chats it runs, no triggers and no other Dot's work. It can have made 20 at most at the same time.
- **Ask why it did not run.** The Dot sees the last run of its routines, what went wrong and whether one waits for you.
- **Open** takes you to the routine in **Flows**, where you can try it with **Run now** or correct it. It is beside **Undo** in the panel under the reply and in **Settings → Changed by Dots**.
- **Undo** is under the reply and for 30 days in **Settings → Changed by Dots**. It puts back the text, the time, the limits and whether it was on; a deleted routine comes back without the list of its earlier runs. A run that was started cannot be undone, and what you deleted yourself does not come back.

**Who wrote the text.** When a Dot wrote what a routine does, **Flows** says so, and names the web pages or mails it had read before. FullDots does not count an email address or a link in such a text as yours: a request to send something there is still marked as [not in anything your Dot read](APPROVALS.md#deciding-an-approval). Read the text and choose **I have read it, keep it**, or write it yourself with **Edit text**, and it counts as your own words. What the Dot had read stays with the chat, so what sends something out from there goes on asking you first, as after any [text from outside](APPROVALS.md#text-from-outside).

### At a time of day

Choose **At a time of day** instead of an interval to run a task on a clock, for example on weekdays at 08:00. You pick the time, the days and the time zone; the time zone of your device is chosen already.

- **First run:** an interval starts right away and counts from the end of each run. A time of day waits for its first time. **Run now** (or **Run again**) in the task list starts a run at once and keeps the schedule.
- **No drift:** the next run comes from the schedule, not from when the last run ended. A run that takes 40 minutes still leaves tomorrow's at 08:00. If a run is still going when its next time comes, that time is skipped.
- **Missed runs:** when FullDots was off, paused or the Dot was busy at that time, the task runs once as soon as it can, however many times were missed. After that it is back on its schedule.
- **Daylight saving:** the task keeps its local time. On the day the clocks go forward, a time that does not exist runs as much later as the clocks moved (02:30 runs at 03:30). On the day they go back, a time that comes twice runs the first time only.
- **Pausing:** **Resume schedule** waits for the next time and runs nothing right away.

The task list shows the schedule and the next run, in the time zone of your device. **Edit schedule** switches a task between an interval and a time of day.

### When a run fails

A failed run, for example because the model provider did not answer, does not end the schedule. The task list shows **Failed** with the reason and the next run.

- **At a time of day,** the next run is the next planned time.
- **On an interval,** the next run waits for the interval, and at least 1, 2, 4, 8 … minutes after each further failure. A short outage therefore does not use up the limit below.
- **You hear about it once.** The first failure writes one item in the Inbox and sends one notification. After that it stays quiet until a run has worked.
- **After ten failed runs in a row** the schedule is switched off and you are told. **Retry task** starts it again, and the count starts at zero.
- **Work planned for one time,** such as "Tomorrow at 9, collect the news on X", is not tried again by itself. You find it in the Inbox, and **Retry task** runs it.

Failed runs do not count towards **Stop after**.

### When a run is cut off

A run that is cut off in the middle is marked **Interrupted**, for example because FullDots stopped or restarted, or because you paused the Dot or changed a setting. FullDots never repeats that run by itself, because some of its actions may already have happened. Look at what it did. **Retry after review** starts it again.

- **A schedule goes on** with its next planned run. **A single task,** and work planned for one time, waits until you start it again.
- **When FullDots stopped,** the run of a schedule counts as a failed one: you get one item in the Inbox, and ten in a row switch the schedule off. When you paused the Dot or changed a setting, nothing is counted and there is no message.

### Checks

"Look at our host's status page every ten minutes. Tell me when something is down." A check does the looking and leaves you alone until there is an answer worth your time.

- **It only looks.** The Dot gets the tools that read: web search and pages, its Spaces, past chats and reminders, connector tools that are marked read-only, reading actions of connected apps, and looking around in its browser and files. All the others are not offered to it in that turn, whatever its approval mode and rules say. A connector tool that you set to **Ask** or put under a rule is left out too.
- **News comes to you.** The Dot's reply goes to your [Inbox](APPROVALS.md#the-inbox) as "Scout has something to tell you", and through the [notification webhook](APPROVALS.md#notifications). It compares with the earlier checks in the conversation, so the same news does not come twice.
- **No news stays quiet.** The Dot ends the check with one line, such as "Nothing new. 3 open orders, all paid." You find it in the conversation and in the history of the task, so you can see that it ran.
- **In doubt, you hear about it.** A run stays quiet only when the Dot says that there is nothing to tell. A failed run, a page it could not open or a limit it ran into is reported.
- **It never waits for you.** A check asks no questions and no approval, and it does not ask you to take over the browser. It tells you what it could not look at. Ask the Dot in the conversation if you want it to do something about the news.

A Dot that works through [your own agent](AGENTS.md) cannot do checks, because FullDots does not control the tools of that agent.

### Hold what goes out

Turn on **Hold what goes out** when a task should prepare messages or changes, but not send them without you. The run does not stop at the first one. It works to the end, and everything that would go out waits in your Inbox under **To sign**, where you can read, change, sign or throw away each action. FullDots then does exactly what you signed. A run on the next day knows what still waits and what you threw away. [The signing folder](APPROVALS.md#the-signing-folder) has the details.

### Steps a Dot knows by heart

A repeating task often begins the same way: read these three pages, search for this. Normally each of those steps waits for the model, which has to work out again what it worked out yesterday. FullDots watches the runs of a **Repeat** or **Check** task instead. When three of them began with the same reading steps, it does those steps itself, several at the same time where it can, and the model starts with the results in front of it. The run is faster and uses fewer tokens.

Open the task in **Flows** to see **Knows this by heart**: the steps, and the model calls and time of a run before and now.

- **Only reading.** It learns web searches, public pages, pages and files in Spaces, reading a [skill](SKILLS.md), and connector tools that are marked read-only and that you have not set to **Ask**, **Never** or a rule. It stops at the first step that is anything else. Whatever writes, sends, clicks or buys is decided by the model in every run, and your approvals and rules apply to every step as before.
- **No guessing.** A value may stay the same, move with the date, or come from an earlier result, such as the id of the newest page. When more than one of these fits the runs so far and they no longer give the same value, the model takes over. It also takes over when a step fails, and FullDots then learns the job again.
- **It keeps looking.** After nine runs by heart the model does a whole run on its own, and so does the first run in a new month or year if the runs before did not cover one. Changing the text of the task, or the Dot's instructions, [skills](SKILLS.md), approval mode or rules, starts the learning over.
- **You decide.** **Forget and learn again** clears what was learned for a task, and **Switch off** makes the model do every step of it. After three runs in a row that ended in an error it switches itself off and says so in the activity of the task.

FullDots stores the inputs of these steps, not their results, and removes them with the conversation. A step with something in it that looks like a password or key is never learned. Goals, triggers and one-time tasks do not learn steps yet.

## Parallel background work

Several Dots can work in the background at the same time. `BACKGROUND_CONCURRENCY` sets how many (default 4, at most 8). A Dot never runs two turns at once, so two tasks of the same Dot still wait for each other. Tasks of a conversation that waits for your approval, handoff or answer are skipped until you decide. A card for a [change in FullDots](APPROVALS.md#changes-in-fulldots) holds up nothing.

## Reminders

Ask a Dot to remind you, in FullDots, Slack or Telegram: "remind me on Friday at nine to send the quote", or "in twenty minutes". It answers with the exact day and time. You can also write one yourself: open the Inbox and press **New reminder**.

When the time comes, FullDots says it without asking a model, so a reminder costs nothing and comes even when your provider is down. It is in the [Inbox](APPROVALS.md#the-inbox), as a desktop notification if you turned those on, through the [notification webhook](APPROVALS.md#notifications), and in the Slack or Telegram chat you set it in. Press **Done**, or choose **In an hour**, **Tomorrow at 9** or **Another time**. The line at the top of the Inbox opens the reminders still to come, to change or delete them.

- **A Dot can use them in its work.** For example: "Read my contracts and remind me two weeks before one ends."
- **Your own clock.** Dots know your local time and weekday. The time zone comes from the browser you last opened FullDots in; until then it is the one of the machine FullDots runs on. A reminder keeps its moment when you travel.
- **FullDots was off?** You hear a missed reminder when it starts again, with the time it was for.
- **Pausing Dots** does not stop reminders.
- **Once.** For something that repeats, schedule a task.
- **What a Dot sees.** Only the reminders it set itself. Of the others it learns how many there are.
- **Deleting a conversation** keeps its reminders. FullDots keeps up to 200 that you have not marked as done.

## The morning brief

One card at the top of the [Inbox](APPROVALS.md#the-inbox) that tells you where things stand, at a time you choose. Open the Inbox, press **Morning brief**, pick the time and the days, and press **Turn on**. The first one appears at once, so you see what it looks like. It is off until you do that.

- **What finished** since the last brief you closed, and that you have not read yet, with a click to its conversation.
- **What needs you:** how many approvals, questions and other things wait below.
- **What is planned for today:** scheduled tasks, goals and your reminders, with their times. Checks are left out, because they come to you when they find something. So is the work of a paused Dot.

FullDots puts the brief together from its own records. No model writes it, so it costs nothing and comes even when your provider is down, and no Dot gets to read the chats of another one for it.

You also get it as one or two sentences through the [notification webhook](APPROVALS.md#notifications), and the browser says that it is there if you turned on desktop notifications. On a day with nothing to say it does not come. If you did not press **Got it** on the last one, the next brief takes its place and still holds what you have not read. After more than a week it starts with the last seven days. A brief that was due while FullDots was off comes when it starts again.

## Results and questions in the Inbox

When a background turn finishes (a scheduled task, a [check](#checks) with news, a goal run, a trigger, the turn in which a Dot receives its teammates' results or the last answer of another Dot, the turn after you answered a question, or the one that did what you signed), FullDots writes one **Finished work** item in the [Inbox](APPROVALS.md#the-inbox): a short title such as "Scout finished a scheduled task" and the first 600 characters of the Dot's final reply. If the Dot had to guess something, [its guesses](UI.md#in-a-chat) are listed there too. Nothing else from the turn is copied. Your own chat turns write nothing, and neither does a Dot's turn on work or a message from another Dot (its result goes to the Dot that asked). A turn that ended waiting for you (an approval, a handoff or a question) writes no result: its own Inbox item stands for it.

A Dot working in the background can ask you something with `ask_owner({ question })`. The question lands in the Inbox under **Questions**, the turn ends with a short note, and scheduled work in that conversation waits. Your answer starts one new turn in the same conversation; skipping the question starts one too, telling the Dot there is no answer. A Dot cannot use `ask_owner` in a chat with you: there it simply asks in its reply.

When you want a text and it depends on your answer, the Dot can write a finished version for each of the two or three likely answers before it stops. The question then shows each answer with one sentence on what is different about it, and **Read it** opens the text. **Use** saves that version as a page in the Dot's Space and opens it; the others are not used. **Something else** is always there for an answer the Dot did not think of. Until you choose, nothing is saved, changed or sent: the versions are only part of the question. Writing them costs tokens, so the Dot is told to do it only when the versions really differ, and each is limited to 12,000 characters.

## Mission control

Mission control (the grid icon in the sidebar footer, `#/mission`, or "Open Mission control" in the Ctrl+K palette) shows one card per Dot: its character in its live state (working while it holds a turn, waiting when something needs you, paused, idle), the conversation it works in and its latest computer step, its queued tasks, what waits for you, and today's tokens against its daily budget. Each card has **Open chat**, **Pause** or **Resume**, and **Stop** for a running turn. Chats you [parked](UI.md#in-a-chat) are listed above the Dots, with their next step. The view updates live.

## Triggers

Use the lightning button in a conversation to add a trigger. When a trigger fires, FullDots adds an event task to that conversation. The task starts with your instructions, followed by the event data inside a fence and marked as untrusted. The runner then runs it like any other task.

### Webhook triggers

Another service calls a URL, for example GitHub when an issue opens, Stripe when a payment fails, or your own script. FullDots shows the URL and a new secret once, right after you create the trigger. If you lose the secret, rotate it from the activity view; the old one stops working at once.

| Proof             | How the caller sends it                                                                                          | Use it for                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Bearer token      | `Authorization: Bearer <secret>`                                                                                 | Your scripts, Zapier, Make and most services with custom headers                       |
| Signed body       | A header with an HMAC-SHA256 of the raw body: `X-Hub-Signature-256: sha256=<hex>` by default, as GitHub sends it | GitHub and services that sign their deliveries                                         |
| Secret in the URL | `?token=<secret>` in the URL                                                                                     | Services that can only call a plain URL. Anyone who sees the URL can fire the trigger. |

Rules for every webhook:

- **Bodies:** up to 256 KB, as JSON, form data or plain text. FullDots stops reading a larger one at that size and answers 413.
- **Rate limit:** at most 30 calls a minute per trigger.
- **Redeliveries:** a call that repeats a delivery id (`X-GitHub-Delivery`, `X-Delivery-Id`, `Idempotency-Key` or `X-Request-Id`) runs once. Without an id, the same body within ten minutes counts as a retry.
- **Unknown triggers:** a disabled, deleted or unknown trigger answers 404.
- **Secrets:** bearer and URL secrets are stored only as SHA-256 hashes. A signing secret is sealed with the connector key (AES-256-GCM), because checking a signature needs it in plain text. The API never returns a secret after creation.

The webhook URL uses `APP_ORIGIN`. For a service on the internet to reach it, FullDots must be reachable from the internet, for example through a tunnel or on a server. The webhook route follows the same host rule as the rest of the API: without an `OWNER_TOKEN`, only `localhost`, `127.0.0.1` and the `APP_ORIGIN` host are accepted. It does not need the owner token itself, because each trigger has its own secret.

### Poll triggers

FullDots calls a read-only connector tool on a schedule, from every minute to once a day, and fires when the answer changes. Examples are a list of new issues or the newest messages. The first call only records a baseline. To compare one part of the answer instead of all of it, give a field path such as `issues.0.id`. Only tools that are marked read-only and that the Dot is granted can be polled. If the grant is removed, polling stops and the trigger shows why.

### Only if

A trigger can carry up to five rules under **Only if**. An event starts the Dot only when all of them match. The rules are checked before the Dot starts, so an event that does not match uses no tokens and leaves nothing in the conversation.

| Comparison   | Matches when                                                                         |
| ------------ | ------------------------------------------------------------------------------------ |
| is           | the field has this value                                                             |
| is not       | the field has another value                                                          |
| contains     | the value appears in the field, or anywhere inside it when it is a list or an object |
| is more than | the field is a number above this one                                                 |

For example, only failed payments above 100: `type` **is** `invoice.payment_failed` and `data.amount` **is more than** `100`.

- **Fields** are paths into the JSON of the event, such as `data.object.status` or `labels.0.name`. An empty field stands for the whole event, which is also how to search a plain text body.
- **A missing field** matches nothing, not even **is not**.
- **Capital letters** make no difference.
- **Skipped events** are counted in **Flows**, where the funnel button changes the rules of an existing trigger. A caller gets the answer 200 with `skipped: true`. FullDots keeps nothing else of a skipped event.
- **For a poll trigger,** the rules look at the new answer of the tool, after it has changed.

## Token use, costs and budgets

FullDots records the tokens each Dot uses per UTC day, from the usage the model provider reports for every model call. A turn that you stopped or that failed counts what it had used until then. Turns from a provider that reports no usage are counted as turns but not as tokens, and the activity view says so.

### What it costs

Open **Model prices** on the **Usage** page and enter what your provider charges for the models your Dots used: US dollars per million tokens, for input and output. If the provider has a lower price for cached input, enter that too, because long chats and repeating tasks use a lot of it; without it, cached input counts at the full price. Each Dot then shows an estimate for today and this month, such as "about $0.31 today · about $4.20 month".

- **Your prices only.** FullDots does not look prices up and has no list of its own. Your provider's bill decides.
- **Earlier days count too.** A price that you enter or correct applies to all recorded days, also those before a provider changed it.
- **Unknown is not zero.** When a part has no price or no reported usage, the text says "at least $4.20", or "Cost unknown" when nothing is known. Tokens from before this feature have no model and stay without a cost.
- **Models on your computer** (Ollama, LM Studio) cost nothing, unless you enter a price for them.

### What a run costs, before it starts

Click a task in **Flows** to see what a run of it usually costs and how long it takes, for example "Usually about $0.35 and 5 min, at the high end about $0.60 and 9 min. From its last 14 runs."

- **From its own runs.** The estimate is the middle of the last 20 finished runs of this task, and the high end is what nine of ten stayed within. A task that has not run yet says "No history yet" instead of a guess.
- **Tokens when there is no price.** Enter the price of the model, and the earlier runs get their dollars too.
- **Only the run itself.** What a teammate did for it, and what follows after you approve something, are turns of their own and count for the Dot, not for the run.

Under **End a run at**, set the most a run may use, in dollars or tokens. Before each call of the model, FullDots checks that there is room for it and for a summary. If not, the Dot stops working and tells you what is done and what is left. The history of the task says so, and the schedule goes on. Calls cannot be known exactly in advance, so a run can end a little above the limit, and the first call always happens.

A limit in dollars needs a price for the model. If one is missing later, for example because a [second model](MODELS.md#a-second-model-for-outages) without a price took over, the run goes on and the history says that the limit was not checked.

### Warnings and budgets

- **Warning:** once a Dot passes `DOT_DAILY_TOKEN_WARN` tokens in a day (default 2,000,000), you are warned once that day through `NOTIFY_WEBHOOK_URL`.
- **Daily budget (optional):** set it per Dot in the activity view. When a Dot reaches it, its scheduled tasks, goals and trigger events wait until the next UTC day. Chat with that Dot still works, because you started it.

## Settings

| Variable                 | Default   | Purpose                                                     |
| ------------------------ | --------- | ----------------------------------------------------------- |
| `BACKGROUND_CONCURRENCY` | 4         | Background tasks running at once (1 to 8).                  |
| `DOT_DAILY_TOKEN_WARN`   | 2,000,000 | Tokens per Dot per day before the warning.                  |
| `NOTIFY_WEBHOOK_URL`     | none      | Where warnings, approvals, handoffs and questions are sent. |
| `APP_ORIGIN`             | none      | The address used in webhook URLs.                           |
