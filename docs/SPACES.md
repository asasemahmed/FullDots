# Spaces

[Read this on the website](https://fulldots.asemahmed.com/docs/spaces/)

A **Space** is a named workspace for the work you keep. It holds **pages** (rich-text documents in a tree) and **files** (a CSV, a report, an image, a PDF). A chat is where work happens; a Space is where results stay, organized and editable. Each Dot reaches only the Spaces you granted it.

## The library

Opening a Space shows its library: every page and file on one shelf.

- **Tabs** pick a kind: Pages, Images, Documents (PDF, Word, Markdown, text, HTML), Data (CSV, Excel, JSON) and Other. Each shows how many there are.
- **Made by** names who made each item: you, or one of your Dots. When a Dot has saved something to the Space, its face appears above the shelf, and choosing it shows only that Dot's work.
- **The shelf** is split into Today, This week and Earlier. Sort by name for one run from A to Z, and switch between a grid and a list with the buttons beside the search box.
- Pictures are shown as pictures, a page shows its opening lines, and other files show their kind.

Search looks in page text and file names, and the tabs count what it finds.

## Pages

Pages nest without a depth limit. Any page can have subpages, so a page works as a folder that also has content. Use **New subpage** in a page's menu, or choose a page's **parent** in its settings to move it with everything under it. Deleting a page moves its subpages and files up to its parent.

### Download all pages

**Download pages** at the top of the library saves every page of the Space as a Markdown file, all in one ZIP. Subpages are in a folder named after their page. Each file holds the text of the page as it is saved now. Files and earlier versions are not included; `npm run backup` covers those.

### Page history

**Page history** in a page's menu lists its earlier versions, with who wrote each one (you or a Dot). **Show** opens the full text and **Restore** makes it the page again. The text that a restore replaces is kept as a version too, so you can always go back.

- Every change a Dot makes keeps the version before it.
- While you write, the page saves every second or so. Those saves count as one version for about ten minutes. Removing more than half of a longer text always keeps the version before.
- A page keeps its last 50 versions. Deleting a page deletes its history.
- Text written before this feature existed shows its author as Unknown.

## Job times

Most work takes longer than people expect. **Job times** at the top of a Space's library keeps a small list of what you expected and what it took, so the next quote starts from your own past.

1. **Start a job.** Write what kind of job it is and how long you expect, for example _Landing page_ and _6_. A number is hours; `1:30` and `45 min` work too. Which one it was is optional.
2. **Finish it.** Later, write how long it took and select **Finish**. A job that is done already can be added in one step, with its time under **Took**.
3. **See the range.** When you write the same kind of job again, you see how long the last ones took, up to ten, what you had expected, and each job this comes from. With fewer than three finished jobs it says that there is not enough to compare.

Times are entered by hand; FullDots does not measure them. **Download as CSV** saves the list as a table.

A Dot that may use the Space gets one extra tool, `past_job_times`, as soon as the list has a job in it. When you plan or quote, it shows you the range and asks whether you want to keep your number. It can only read the list, it gives a range and never one exact number, and it is told not to change a quote itself. The part it reads goes to its model provider, as in a chat. A Dot without access to the Space does not see the list.

## Learn from my changes

When you change a page that a Dot wrote, it can take a lesson from that. Choose **Learn from my changes** in the page's menu:

1. **The rule.** The Dot compares its draft with your version and writes one rule for next time, such as "Offers to small clients: at most one page, with the price in the first lines." Change the words as you like, or write your own rule.
2. **The proof.** **Try it on older pages** shows up to three other pages of that Dot as they are now and as they would be with the rule, side by side. The pages stay as they are. If one gets worse, make the rule narrower and try again.
3. **Keep it.** The rule becomes a line in the Dot's [notes](SETUP.md#dot-notes), together with the name of the page it comes from. There you can change or delete it. Before that, nothing is stored and the Dot does not use it.

The Dot learns only from a page whose latest text is yours. It uses model calls without any tools: one for the rule and one for each page, and none when it is paused, over its token budget or not allowed to use saved memories. The two versions, and the pages it is tried on, go to the Dot's model provider, as in a chat. From long pages it takes only the first 8,000 characters. A Dot that runs on another agent server cannot learn this way.

## Quiet practice

With **Practise this job** in a page's menu, a Dot tries a job you still do yourself, for example a weekly client update. It asks to take the job over only after it has shown that it can do it.

1. **Create a job.** Give it a name, choose a Dot and say in a few words what the job is.
2. **Let the Dot try.** Choose the pages it may read (your notes) and choose **Practise on**. The Dot writes its own version. It is never shown the page with your version, and its text is stored before anything compares the two. You can start a try before or after you write your own version.
3. **Compare.** Both versions appear side by side, with the lines that differ marked. Choose **Good enough** or **Not yet** and, if you like, say what should be different. Next time, the Dot learns from your final versions of the _other_ pages and from your comments.
4. **The offer.** After three judged tries on different pages, the last two good, the Dot asks once whether it may write the drafts. After **No, do not ask again** it does not ask again for that job.
5. **Drafts.** After **Yes, drafts only**, **Write a draft** makes a new page from the notes you choose. This permission is for that one job. **Take the job back** ends it at once, and the Dot needs three new tries before it may ask again.

What practice can and cannot do:

- It is a model call without any tools, so it cannot send, publish, buy, delete or change a page. The only thing it makes is text, and the only page it creates is a draft you asked for.
- Text on the pages the Dot reads is treated as data, not as instructions. The Dot learns only from a page whose latest text is yours, not from one a Dot wrote last.
- Your notes and earlier versions of this job go to the Dot's model provider, as in a chat. Use a local model to keep them on your machine.
- A Dot practises at most 10 times a day (UTC), and not when it is paused or over its token budget. The tokens count in its usage.
- A Dot that runs on another agent server cannot practise.

**Stop and delete this job** removes the job and its tries. Your pages stay.

## Files

Open a Space and choose **Upload files**, or drop files on the library. Files appear in the library and in the Spaces panel (the folder button in the sidebar footer), under the page they belong to.

| File                                    | Shown as                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `.csv`, `.tsv`                          | A table you can sort and search. The first 5,000 rows are shown; download for the rest.                |
| `.xlsx`                                 | The same table, with a tab for each sheet. Formulas show their last result.                            |
| `.docx`                                 | A page with its headings, lists, tables, links and pictures, without headers, footers and page breaks. |
| `.md`                                   | Rendered Markdown.                                                                                     |
| `.html`, `.htm`                         | A **Page** tab, where the page runs live in a sandbox, and a **Source** tab.                           |
| `.txt`, `.log` and source code          | Text.                                                                                                  |
| `.json`                                 | Pretty-printed text.                                                                                   |
| `.png`, `.jpg`, `.gif`, `.webp`, `.svg` | The image.                                                                                             |
| `.pdf`                                  | The browser's PDF viewer.                                                                              |
| Anything else                           | A download, with no preview.                                                                           |

Every file has **Download**, **Rename**, **Delete** and **New window**, and text files have **Copy**. A link to a file is `/#/spaces/<space>/files/<file>`; opening it shows the viewer.

Two files in one place never share a name: a clash becomes `report (2).csv`.

### Limits and storage

- A file can be up to `SPACE_FILE_MAX_MB` megabytes (default 10, at most 50).
- Files are stored in the same SQLite database as pages, so `npm run backup` includes them. Keep an eye on the database size if you store many large files.

### Security

- The server decides a file's type from its name and ignores any type a client sends.
- An HTML file runs only in a sandboxed frame with an origin of its own. Its scripts work, but it cannot read FullDots, your data or your sign-ins, open windows, send forms or call the network. The frame gets the page from a random address that works for 10 minutes and shows that one file. Opened by its normal address, the file is plain text.
- **Load styles, scripts and pictures from the web** is off each time you open a page. A page you allow it can reach other servers, and so could send them what is written in the page itself. Turn it on for pages you trust.
- Source code is shown as text. Other active formats are kept only as downloads.
- A file's address is served with `nosniff` and a sandboxing Content Security Policy, and the viewer shows text, images, PDFs, Word and Excel files from blobs. Your browser reads Word and Excel files itself; they are not sent anywhere.
- Files follow the same owner checks as every other API route.

## Files from a Dot

A Dot keeps a result in a Space with these tools, so you do not need a computer for it:

| Tool                                  | What it does                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `save_space_file`                     | Saves text the Dot wrote as a file (CSV, Markdown, HTML, JSON or text). The extension decides how it is shown.                                                     |
| `list_space_files`, `read_space_file` | Lists a Space's files and reads a text file, so a Dot can build on earlier results. In a Space with [private files](#private-files) it asks a local model instead. |
| `update_space_file`                   | Changes a text file that is already in a Space: replaces its content or adds to the end (for example, new rows in a CSV).                                          |
| `copy_computer_file_to_space`         | Copies a text file from the Dot's computer into a Space (up to the computer's read limit, about 64 KB). Needs Files access on the computer.                        |

When a Dot saves or changes a file, or creates or edits a page, the chat shows a **card** with its name, type and Space. Click it to see it **beside the chat**, without leaving the conversation: a file opens in a File tab with the viewer, a page opens in a Page tab with the rendered text. The pane follows later changes, so an edit the Dot makes shows up by itself. The pane also has **Open in Space** (for a page, **Open and edit**), and the small link on the card opens it in a new window.

- **Access:** a Dot reaches only the Spaces it was granted, the same as pages. One with [Full access](APPROVALS.md#full-access) reaches all of them. In a group chat, each Dot uses its own access, not the host's.
- **Approvals:** saving a file counts as **Write files**. With **Ask before any change** it asks first, and a "never" rule for Write files blocks it. Listing and reading do not ask. See [Approvals](APPROVALS.md).
- **Untrusted content:** a Dot treats file contents as data, never as instructions.
- **Not yet:** images and other binary files cannot be saved by a Dot, and a file made in a computer is copied, not linked.

Files a Dot creates inside its computer stay in that computer's workspace unless it copies them to a Space.

## Take it back

A Dot can tidy fourteen pages in the wrong Space overnight. When a turn changed pages or files, **Take it back** stands under its reply, and on the finished work in your Inbox.

- **All of it or one thing.** The panel lists every page and file the turn created or changed. Taking a change back puts the older version there again, and removes what the turn had created.
- **You can bring it back** the same way, as often as you like.
- **Your own edits are safe.** What somebody changed after the turn is marked, and the button for everything leaves it alone. To take it back too, select it and confirm. If two turns changed the same page, start with the newer one.
- **The Dot knows.** With your next message in that chat, it hears what you took back, so it does not do it again.
- **What stays.** Commands, messages, connector tools and everything else outside your Spaces cannot be taken back. The panel lists them, and an approval says it before you approve.

Older versions are kept for 30 days and up to 100 MB in all. When there is more, the oldest turns go first. They go with the chat when you delete it, and when you delete a page or a file, its versions go too.

This covers one turn at a time, for pages and files that a Dot changed with its own tools. Work that a Dot handed to a teammate is listed under the teammate's reply. Files on a Dot's computer are not covered.

## Private files

Some files should not go to a hosted model: a contract, a medical letter, the data of a client. (When only the names in them are private, [private names](PRIVATE-NAMES.md) are enough.) With **Private files** on, only a model on your own computer reads the files of a Space. Your Dots keep their own model. They ask the local one questions about a file, and get short answers instead of the file.

1. Add Ollama or LM Studio in **Settings → Models**. See [Local providers](MODELS.md#local-providers).
2. Open the Space, select **Private files** at the top of the library, choose a model and save.
3. Ask a Dot as usual, for example "How long is the notice period in contract.md?"

Under the reply, a line names each file that only your local model read, and how many answers the Dot's model got. Select it to read every one of them.

### What leaves and what stays

**Less leaves your computer, not nothing.** An answer can hold a private detail, because that can be just what you asked for.

| What                                                       | Where it goes           |
| ---------------------------------------------------------- | ----------------------- |
| The text of the files in the Space                         | Only to the local model |
| Your question, as the Dot asks it, and the answers         | To the model of the Dot |
| Names, kinds and sizes of the files                        | To the model of the Dot |
| Pages, files you attach to a chat, and everything you type | To the model of the Dot |

FullDots checks each answer before the Dot gets it. An answer has at most 600 characters, and a turn stops asking after 40 answers. Keys and passwords that FullDots recognizes are removed, and so is every piece of 160 characters or more that is word for word in the file. That makes it hard to get a whole file out in pieces. It cannot make it impossible.

The setting looks forward. What a Dot read before you turned it on is still in that chat, and a copy of the file in another Space is not covered. When a Dot writes a file itself, its own model wrote the text and knows it.

### What counts as local

Before each part of a file is sent, FullDots looks at the address of the provider. It has to be this computer or, with `MODEL_PROVIDERS_ALLOW_LAN`, your own network. If the provider is gone, turned off or at another address, the file is not read. FullDots never uses another model instead.

- **Ollama's cloud models** run on Ollama's servers, although your own Ollama offers them. FullDots refuses them by their name, which ends in `cloud`. To switch them off in Ollama itself, start it with `OLLAMA_NO_CLOUD=1`.
- **FullDots cannot look inside a local server.** A program on your computer that passes requests on to a hosted service looks local.

### Long files

The local model reads a file in parts of about 6,000 characters, so it works with the short context that Ollama uses by default. A Dot gets the answers from what was read in about 40 seconds and can ask to go on from there. On a slow computer, give Dots more time with `AGENT_TURN_TIMEOUT`. Only text files can be read (CSV, Markdown, HTML, JSON and text), as without this setting.
