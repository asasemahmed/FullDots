# Spaces

A **Space** is a named workspace for the work you keep. It holds **pages** (rich-text documents in a tree) and **files** (a CSV, a report, an image, a PDF). A chat is where work happens; a Space is where results stay, organized and editable. Each Dot reaches only the Spaces you granted it.

## The library

Opening a Space shows its library: every page and file on one shelf.

- **Tabs** pick a kind: Pages, Images, Documents (PDF, Markdown, text, HTML), Data (CSV, JSON) and Other. Each shows how many there are.
- **Made by** names who made each item: you, or one of your Dots. When a Dot has saved something to the Space, its face appears above the shelf, and choosing it shows only that Dot's work.
- **The shelf** is split into Today, This week and Earlier. Sort by name for one run from A to Z, and switch between a grid and a list with the buttons beside the search box.
- Pictures are shown as pictures, a page shows its opening lines, and other files show their kind.

Search looks in page text and file names, and the tabs count what it finds.

## Pages

Pages nest without a depth limit. Any page can have subpages, so a page works as a folder that also has content. Use **New subpage** in a page's menu, or choose a page's **parent** in its settings to move it with everything under it. Deleting a page moves its subpages and files up to its parent.

### Page history

**Page history** in a page's menu lists its earlier versions, with who wrote each one (you or a Dot). **Show** opens the full text and **Restore** makes it the page again. The text that a restore replaces is kept as a version too, so you can always go back.

- Every change a Dot makes keeps the version before it.
- While you write, the page saves every second or so. Those saves count as one version for about ten minutes. Removing more than half of a longer text always keeps the version before.
- A page keeps its last 50 versions. Deleting a page deletes its history.
- Text written before this feature existed shows its author as Unknown.

## Files

Open a Space and choose **Upload files**, or drop files on the library. Files appear in the library and in the Spaces panel (the folder button in the sidebar footer), under the page they belong to.

| File                                    | Shown as                                                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `.csv`, `.tsv`                          | A table with sticky headers and sortable columns. The first 5,000 rows are shown; download for the rest. |
| `.md`                                   | Rendered Markdown.                                                                                       |
| `.html`, `.htm`                         | A **Preview** tab (a static page in a locked-down frame) and a **Source** tab.                           |
| `.txt`, `.log`                          | Text.                                                                                                    |
| `.json`                                 | Pretty-printed text.                                                                                     |
| `.png`, `.jpg`, `.gif`, `.webp`, `.svg` | The image.                                                                                               |
| `.pdf`                                  | The browser's PDF viewer.                                                                                |
| Anything else                           | A download, with no preview.                                                                             |

Every file has **Download**, **Rename**, **Delete** and **New window**, and text files have **Copy**. A link to a file is `/#/spaces/<space>/files/<file>`; opening it shows the viewer.

Two files in one place never share a name: a clash becomes `report (2).csv`.

### Limits and storage

- A file can be up to `SPACE_FILE_MAX_MB` megabytes (default 10, at most 50).
- Files are stored in the same SQLite database as pages, so `npm run backup` includes them. Keep an eye on the database size if you store many large files.

### Security

- The server decides a file's type from its name and ignores any type a client sends.
- An HTML file is previewed only in a frame with every sandbox restriction on: no scripts, no forms, no popups and no access to FullDots or its data. FullDots' own security policy also blocks anything the page tries to load from the network, so it shows as a static page. Opened by its address, it is plain text.
- Scripts and other active formats are kept only as downloads. They are never shown.
- A file's address is served with `nosniff` and a sandboxing Content Security Policy, and the viewer shows text, images and PDFs from blobs, so nothing in a stored file runs in the app.
- Files follow the same owner checks as every other API route.

## Files from a Dot

A Dot keeps a result in a Space with these tools, so you do not need a computer for it:

| Tool                                  | What it does                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_space_file`                     | Saves text the Dot wrote as a file (CSV, Markdown, HTML, JSON or text). The extension decides how it is shown.                              |
| `list_space_files`, `read_space_file` | Lists a Space's files and reads a text file, so a Dot can build on earlier results.                                                         |
| `update_space_file`                   | Changes a text file that is already in a Space: replaces its content or adds to the end (for example, new rows in a CSV).                   |
| `copy_computer_file_to_space`         | Copies a text file from the Dot's computer into a Space (up to the computer's read limit, about 64 KB). Needs Files access on the computer. |

When a Dot saves or changes a file, or creates or edits a page, the chat shows a **card** with its name, type and Space. Click it to see it **beside the chat**, without leaving the conversation: a file opens in a File tab with the viewer, a page opens in a Page tab with the rendered text. The pane follows later changes, so an edit the Dot makes shows up by itself. The pane also has **Open in Space** (for a page, **Open and edit**), and the small link on the card opens it in a new window.

- **Access:** a Dot reaches only the Spaces it was granted, the same as pages.
- **Approvals:** saving a file counts as **Write files**. In the "writes" approval mode it asks first, and a "never" rule for Write files blocks it. Listing and reading do not ask. See [Approvals](APPROVALS.md).
- **Untrusted content:** a Dot treats file contents as data, never as instructions.
- **Not yet:** images and other binary files cannot be saved by a Dot, and a file made in a computer is copied, not linked.

Files a Dot creates inside its computer stay in that computer's workspace unless it copies them to a Space.
