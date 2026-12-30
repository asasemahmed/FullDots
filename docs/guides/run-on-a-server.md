# Run FullDots on a server

[Read this on the website](https://fulldots.asemahmed.com/docs/run-on-a-server/)

On a server your Dots work day and night, and you can open FullDots on every device.

## What you need

- A Linux server with 2 CPUs and 4 GB of memory. With [Dot computers](../COMPUTERS.md), take 8 GB or more.
- A domain, such as `dots.example.com`, that points to the server.
- About an hour the first time.

## Pick a way

| You want                                      | Follow                                    |
| --------------------------------------------- | ----------------------------------------- |
| A web page to manage your server and its apps | [Deploy on Dokploy](../DEPLOY-DOKPLOY.md) |
| Only Docker and a terminal                    | [Deploy on a Linux VPS](../DEPLOY-VPS.md) |
| FullDots in a container on your own computer  | [Containers](../SETUP.md#containers)      |

## Three settings that matter

| Setting       | What it is                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `OWNER_TOKEN` | Your password for FullDots. At least 24 random characters, for example from `openssl rand -hex 24`. |
| `APP_ORIGIN`  | The address in your browser, exactly, such as `https://dots.example.com`                            |
| HTTPS         | Always. Without it, others can read your token on the way.                                          |

The first page then asks for the token.

![The lock screen asks for the owner access token](../screenshots/guide-unlock.png)

FullDots has one owner. Do not give the token to others: whoever has it can use all your Dots and their tools.

## After that

1. [Connect a model](connect-a-model.md).
2. Set up a daily [backup](update-and-back-up.md).
3. If searches fail, turn on [private search](../SETUP.md#private-search-with-searxng). Search engines often block rented servers.

Something does not work? See [Problems and fixes](../PROBLEMS.md#on-a-server).

**Next:** [Update and back up](update-and-back-up.md)
