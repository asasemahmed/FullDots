# Update and back up

[Read this on the website](https://fulldots.asemahmed.com/docs/update-and-back-up/)

How to get the newest version, and how to keep your chats, pages and keys safe.

## Update

### Desktop app

**Windows** updates itself. A notice shows the download. When it is ready, choose **Restart**.

![The notice that an update is ready, with the button Restart](../screenshots/guide-update.png)

**macOS and Linux** show the same notice with **Download**. Install the new file over the old one. Your data stays.

**Check now** in **Settings → App and updates** looks for a new version right away. **Settings → About** shows the one you have.

The notice does not go away, or you still see the old version? See [Problems and fixes](../PROBLEMS.md#install-and-update).

### On a server or from source

Make a backup first. Then:

| You use            | Do this                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------- |
| Docker on a server | [Fetch the new release and start it](../DEPLOY-VPS.md#9-updating)                         |
| Dokploy            | Bring your copy on GitHub up to date. [Dokploy builds it](../DEPLOY-DOKPLOY.md#updating). |
| Source             | `git pull`, `npm ci`, `npm run build`, then `npm start`                                   |

[The changelog](../CHANGELOG.md) says what is new, and names what you have to do yourself. Most versions need nothing.

## Back up

Two files belong together: `opendots.sqlite` holds your chats, pages, settings and flows, and `connector.key` opens your saved keys and sign-ins. **A backup without the key file cannot use the saved keys.** If you set `CONNECTOR_SECRET_KEY` in `.env`, there is no such file: keep that value with the backup.

| You use            | Do this                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop app        | Open the folder with **Settings → Data → Open**. Quit FullDots from the tray menu (**FullDots → Quit** on macOS), because closing the window is not enough. Then copy the folder. |
| Source             | `npm run backup`. FullDots can go on running.                                                                                                                                     |
| Docker on a server | [One command, and one line for every night](../DEPLOY-VPS.md#8-backups)                                                                                                           |
| Dokploy            | [Backups in Dokploy](../DEPLOY-DOKPLOY.md#6-backups)                                                                                                                              |

Keep a copy on another machine. A backup holds all your chats, so keep it private.

## Bring a backup back

- **Desktop app:** quit FullDots from the tray menu (**FullDots → Quit** on macOS), rename the folder `data` to `data-old`, and copy the `data` folder of the backup to its place.
- **Source:** stop FullDots, then run `npm run restore -- backups/fulldots-<time>.sqlite`. It checks the backup and keeps your current data beside it.
- **Docker:** see [Manual restore](../DEPLOY-VPS.md#manual-restore).

Try it once before you need it.
