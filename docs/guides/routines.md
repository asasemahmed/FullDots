# Work that runs by itself

A Dot can work at a set time, or when something happens. FullDots calls this a flow.

## Just say it

Write it in a chat: "Every weekday at 8, look at the status page of our host and tell me when something is wrong." The Dot fills in the form and shows a card.

![The card with the task, its time, and the buttons Turn on and Change](../screenshots/guide-flow-card.png)

**Turn on** starts it. **Change** opens the form. Nothing runs before you press the button.

## Set it up yourself

1. Open **Flows** and choose **New flow**.
2. Choose the Dot, then what starts it: **A time**, or **Something that happens**, such as a call from another service.
3. Say what to do. With a time, choose the kind of work:

   | Kind       | What it does                                           | Example                                     |
   | ---------- | ------------------------------------------------------ | ------------------------------------------- |
   | **Once**   | Runs one time                                          | "Tomorrow at 9, collect the news on X"      |
   | **Repeat** | Runs again and again                                   | "Every Friday, write the weekly report"     |
   | **Check**  | Only looks, and tells you only when there is something | "Tell me when the price goes below 300"     |
   | **Goal**   | Runs until the goal is reached                         | "Find five suppliers who deliver to Norway" |

## See what they do

**Flows** shows each one as a line from its start to the Dot and its work. Open one to run it now, change its time, pause it or stop it.

![Flows: each schedule and trigger as a line from its start to the Dot and its work](../screenshots/flows.png)

Results come to your **Inbox**.

## Good to know

- FullDots has to be running. On Windows it stays in the tray when you close the window. On Linux, first turn on **Keep running when the window is closed** in **Settings → App and updates**. On a Mac it stays in the Dock. The same page can open FullDots when you sign in, and keep the computer awake. On a [server](run-on-a-server.md) it always runs.
- When it was off, a missed flow runs once as soon as it can.
- **Hold what goes out** lets a flow prepare mails and changes that wait for your signature.

A flow did not run? See [Problems and fixes](../PROBLEMS.md#a-flow-did-not-run). [Always-on work](../AUTOMATIONS.md) has every detail.

**Next:** [Approvals and the Inbox](approve-and-inbox.md)
