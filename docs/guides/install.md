# Install FullDots

[Read this on the website](https://fulldots.asemahmed.com/docs/install/)

The quickest way is the desktop app. It needs no terminal and no Docker, and it takes a few minutes.

## Desktop app

1. Open [fulldots.asemahmed.com/download](https://fulldots.asemahmed.com/download/) and take the file for your computer. The same files are on [GitHub](https://github.com/asasemahmed/FullDots/releases/latest).

   | Computer                         | File                                                           |
   | -------------------------------- | -------------------------------------------------------------- |
   | Windows                          | `Setup.exe`, or the `.msi` if you want an installer with steps |
   | Mac with Apple silicon (M chips) | `arm64.dmg`                                                    |
   | Mac with Intel                   | `x64.dmg`                                                      |
   | Ubuntu, Debian                   | the `.deb`                                                     |

2. Open the file and follow it.
3. **Windows** says "Windows protected your PC". Choose **More info**, then **Run anyway**.
4. **macOS** does not open it the first time. Drag FullDots into **Applications** and open it there. In the notice choose **Done**, then open **System Settings → Privacy & Security** and choose **Open Anyway**.

Both notices come because FullDots is not signed yet. [Problems and fixes](../PROBLEMS.md#install-and-update) says more.

Your chats, pages and files are kept on your computer. [FullDots Desktop](../DESKTOP.md) shows in which folder.

## From source

You need [Node.js 24](https://nodejs.org) and Git.

```sh
git clone https://github.com/asasemahmed/FullDots.git
cd FullDots
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4310 and leave the terminal open. `npm run doctor` says what is missing when it does not start.

## On a server

Your Dots then work day and night, and you reach them from your phone. See [Run FullDots on a server](run-on-a-server.md).

**Next:** [Connect a model](connect-a-model.md)
