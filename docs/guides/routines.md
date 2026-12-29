# Work that runs by itself

[Read this on the website](https://fulldots.asemahmed.com/docs/routines/)

A Dot can work at a set time, or when something happens. FullDots calls this a flow.

## Just say it

Write it in a chat: "Every weekday at 8, look at the status page of our host and tell me when something is wrong." The Dot shows a card with the task and its time. **Approve** starts it. Nothing runs before you press the button.

![The card with the task and its time, and the buttons Approve and Deny](../screenshots/guide-flow-card.png)

## Let the Dot change it later

A Dot can look after its own routines: "Do that at 7:30 from now on", "Pause it while I am away", "Delete the old one". It can also do something once at a later time within a week: "Tomorrow at 9, collect the news on X".

1. Ask for the change in a chat with this Dot.
2. The card shows what is there now and what it would become. **Approve** makes exactly that change.

![The card for a change: the task and the time, before and after](../screenshots/guide-routine-change.png)

You do not like it after all? **Undo** is under the reply, and for 30 days in **Settings → Changed by Dots**. That also brings a deleted routine back. **Open** beside it shows the routine in **Flows**.

If a Dot should not do this, open its menu, choose **Edit Dot** and turn off **Routines** under **Other Dots → Managing FullDots**.

## Set it up yourself

1. Open **Flows** and choose **New flow**.
2. Choose the Dot, then what starts it: **A time**, or **Something that happens**, such as a call from another service.
3. Say what to do. With a time, choose the kind of work:

   | Kind       | What it does                                           | Example                                     |
   | ---------- | ------------------------------------------------------ | ------------------------------------------- |
   | **Once**   | Runs one time, right away                              | "Collect the news on X"                     |
   | **Repeat** | Runs again and again                                   | "Every Friday, write the weekly report"     |
   | **Check**  | Only looks, and tells you only when there is something | "Tell me when the price goes below 300"     |
   | **Goal**   | Runs until the goal is reached                         | "Find five suppliers who deliver to Norway" |

## See what they do

**Flows** shows each one as a line from its start to the Dot and its work. Open one to run it now, change its text or its time, pause it, stop it or delete it.

![Flows: each schedule and trigger as a line from its start to the Dot and its work](../screenshots/flows.png)

Results come to your **Inbox**.

## Good to know

- FullDots has to be running. On Windows it stays in the tray when you close the window. On Linux, first turn on **Keep running when the window is closed** in **Settings → App and updates**. On a Mac it stays in the Dock. The same page can open FullDots when you sign in, and keep the computer awake. On a [server](run-on-a-server.md) it always runs.
- When it was off, a missed flow runs once as soon as it can.
- **Hold what goes out** lets a flow prepare mails and changes that wait for your signature.

A flow did not run? See [Problems and fixes](../PROBLEMS.md#a-flow-did-not-run). [Always-on work](../AUTOMATIONS.md) has every detail.

**Next:** [Approvals and the Inbox](approve-and-inbox.md)
