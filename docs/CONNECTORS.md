# Connectors

[Read this on the website](https://fulldots.asemahmed.com/docs/connectors/)

A connector gives a Dot tools that live outside FullDots, such as issues in GitHub or pages in Notion. FullDots loads each connector's tool list and offers those tools only to the Dots you grant them to. Approvals for connector actions are described in [Approvals](APPROVALS.md).

A connector can sign in with the browser (OAuth) or use a token that you paste. Some connectors need no sign-in. See [Browser sign-in](#browser-sign-in), [Paste a key](#paste-a-key) and [Presets](#presets).

## What a connector is

A connector is a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server. FullDots supports two transports:

- **Streamable HTTP** (`http`): a server at an `http://` or `https://` URL. Most hosted services use this.
- **stdio** (`stdio`): a program that FullDots starts on the same machine. FullDots talks to it through standard input and output. This is off until you set `CONNECTORS_ALLOW_STDIO=true`. See [Local programs](#local-programs-stdio-and-host-trust).

A Dot sees each connector tool as `mcp__<connector>__<tool>`. The name uses only letters, digits, `_` and `-`, and is at most 64 characters. If two connectors would produce the same name, the second one shows an error and its tools are not offered.

## Add a connector

1. Open **Store** and choose **Connectors**.
2. Under **Add a connector**, pick a preset (see [Presets](#presets)). Or choose **Custom connector** and fill in the form: a name, a transport, and either a URL (Streamable HTTP) or a command, arguments and working directory (stdio).
3. For each header or environment row, choose **Key** to paste a secret, **Variable** to name one in `.env`, or **Value** for text that is not secret. See [Keys and variables](#environment-references-and-secrets).
4. Save. Names can be up to 40 characters: letters, digits, spaces, `_` and `-`, starting with a letter or digit. Each name is unique.

A connector shows one of these states:

| State         | Meaning                                                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connecting`  | FullDots is connecting. Its tools are not offered to Dots yet.                                                                                                   |
| `connected`   | Its tools are loaded and can be granted.                                                                                                                         |
| `needs_auth`  | Not connected. A browser sign-in connector has no tokens yet, or the service revoked access. Its tools are not offered. See [Browser sign-in](#browser-sign-in). |
| `missing_env` | It needs a key: paste it, or set the variable that is named.                                                                                                     |
| `error`       | Connecting or validation failed. A short message says why, with secrets removed.                                                                                 |
| `disabled`    | The connector is turned off. Its tools are not offered.                                                                                                          |

Use **Test** to check a connector and **Reload** to reconnect and reload its tool list.

Connectors start in the background when the server starts. If a connector is still connecting when a turn starts, that turn gets no tools from it. A dropped connection is retried after 1, 2, 5, 15 and then 60 seconds. When the server refuses the key or asks for a sign-in, FullDots waits an hour before it tries again, so that the service does not block you. **Save and test**, **Test** and **Reload** try at once. Each tool call times out after 30 seconds by default (`callTimeoutMs`, between 1 second and 10 minutes).

## Presets

Presets fill in the URL or command, the headers and the environment variables. Vendor URLs and package names can change, so check the docs link in Settings before you rely on a preset.

The **How it signs in** column says how the preset connects:

- **Browser sign-in**: choose **Connect with browser**. See [Browser sign-in](#browser-sign-in).
- **Token**: paste a token from the service. It can also be in `.env`. See [Paste a key](#paste-a-key).
- **No sign-in**: the endpoint needs no credentials.
- **Local program**: FullDots starts a program on this machine. This needs `CONNECTORS_ALLOW_STDIO=true`.

The **Token alternative** column names the variable for a token that you keep in `.env`. For a browser sign-in preset, it is the option under **Use a token instead**. For a token preset, it is the variable the connector reads.

## Which Dots may use it

The page of a connected connector lists your Dots. Turn one on, and it can read with the connector. Tools that change something are chosen in the form of the Dot: open **What it may use**, then **Choose tools** at the connector. A Dot with [Full access](APPROVALS.md#full-access) uses every connector that is on, with all its tools. If a server asks for a sign-in that you did not set up, its page says so and offers **Sign in with the browser** or **Use a token**. For a server FullDots does not know, you can change between the two on its page.

A Dot is told which of its connectors work and why another one does not, for example because nobody signed in. It tells you so when your work needs that connector.

## Let a Dot add a connector

Ask a Dot in a chat to connect a service: "Connect my Linear and tell me what is due this week." A card opens in the chat, you connect with one click, and the Dot goes on with your work. Every Dot can do this from the start. To keep a Dot from it, open its form and turn off **Connectors** under **Other Dots → Managing FullDots**.

1. The Dot looks for the service among your connectors and the [presets](#presets), and in the public registry if you turned on [Discover](#discover-servers). It does not ask the registry about a service that FullDots knows by its name.
2. You get a card with the service and its address. For a server FullDots does not know, it shows every detail. FullDots connects to the address only after you agree.
3. The button on the card does the rest in the same click:
   - **Sign in to Linear** opens the sign-in page of the service in a new window.
   - For a service with a key or token, paste it into the field on the card and choose **Connect**. If you do not have one yet, choose **Add it, paste the key later**.
   - A service without a sign-in connects at once.
4. Once it is connected, the Dot goes on in the same chat by itself. It waits for seven days. If you stop the Dot when the service is connected and it has not gone on yet, it keeps the connector and waits for your next message. If something went wrong, the card says what, and you can try again there.

**The key goes from the card to FullDots.** It is saved encrypted and sent only to the address on the card. It is not part of the chat, and neither the Dot nor the model sees it. Do not type a key into the message field: everything there goes to the model.

![Scout asks to add the connector Linear, with its address and how it signs in](screenshots/guide-connector-card.png)

### Choose on the card

When you do not name a service ("I want to connect something"), or the Dot does not find it, the card lets you choose:

- **A service from the Store.** Search, or pick one of the tiles. A service that needs a [local program](#local-programs-stdio-and-host-trust) is not there, and the card leads you to the Store.
- **Your own server.** Paste the address of any MCP server. If it asks for a sign-in or a key, the card offers what it needs. You may also give an address in your own network here, which a Dot cannot do by itself.

Your click is the approval, so there is no second card. If you chose the wrong one, **Choose another** takes it away again.

### A connector you already have

If the service is among your connectors and the Dot may not use it yet, or it is signed out, the Dot asks for that one instead of adding a second. The card then says "wants to use your connector". **Undo** takes that permission away again, and your connector stays. The Dot learns the name and host of your connectors, and never the full address, because some addresses hold a key.

### What to know

- **You approve every connector**, in every approval mode and also with [Full access](APPROVALS.md#full-access). If the chat had read text from outside, such as an entry of the registry, the card names it. An address that nobody showed the Dot is marked too. See [Changes in FullDots](APPROVALS.md#changes-in-fulldots).
- **Check the address of a server FullDots does not know.** Everything the Dot asks that server goes there, and its answers are text from outside.
- **Only that Dot gets it, and only what reads.** The server itself says which of its tools only read. If it does not say so for any tool, a button in the chat opens the place where you choose. You choose any other tool, and any other Dot, yourself. A Dot with Full access gets all the tools, and so does every other Dot that has it. See [Grants for each Dot](#grants-for-each-dot).
- **Gmail and Google Drive** need a [local program](#local-programs-stdio-and-host-trust) and some setup by hand, so only you can add them. The Dot says so. If [Connected apps](#connected-apps-composio) is set up, it names that way first.
- **Only servers on the internet**, over `https`. This is for what a Dot adds by itself. It cannot add a local program, an address in your own network, or a second connector for the same address. FullDots checks the address as it is written, and does not look up where a public name points. Dots can add five connectors a day, all of them together.
- **Undo** is under the reply and for 30 days in **Settings → Changed by Dots**. It deletes the connector with its sign-in or key, for every Dot that uses it. A connector that you chose on the card yourself is yours: you delete it in the Store.

## Discover servers

**Discover** is the second tab on **Store → Connectors**. It searches the public [MCP registry](https://registry.modelcontextprotocol.io) for servers you might connect to, and lists each result with its name, description, version and a link to its repository.

- **Off by default.** Set `CONNECTORS_REGISTRY_SEARCH=true` in `.env` and restart FullDots to turn it on. While it is off, the tab explains how and shows no search box. The route answers `403` with a message that says how to turn it on.
- **Your search text leaves this machine.** Each search sends the text you type to `registry.modelcontextprotocol.io`. The request carries only that text and the paging values the registry needs. It has no cookies, no account and no connector values. Leave the setting off if you do not want the text to leave the machine.
- **The registry matches server names, not descriptions.** A search for "weather" finds `io.github.example/weather`, but not a server whose only mention of weather is in its description.
- **Add opens a form to review. Nothing else happens.** A result with a hosted endpoint, or a local npm or PyPI package, has an **Add** button. It opens the connector form already filled in. Nothing is saved, connected or run until you press **Save** in that form. Saving uses the same route as a connector you make by hand, so sign-in, encryption and tool grants work the same way.
- **Hosted servers.** The form gets the name (the server's title, else the last part of its registry name), the address, and a Streamable HTTP connector. Only `https` addresses can be added from here. An address is refused when it has credentials in it, or when it points at this machine or a private network: `localhost`, a loopback, private, link-local or shared (CGNAT) IP address, a single-word name, or a name ending in `.local` or `.internal`. The check reads the address as written. It does not look up where a public name points, so a public name that resolves to a private address is not caught. The form still lets you change the address by hand after you press Add, so read it before you press Save. An address with a placeholder in braces, such as `{region}`, needs a value, so add that one by hand with **Custom connector**.
- **Local programs.** The Add button needs `CONNECTORS_ALLOW_STDIO=true`. While it is off, the button is disabled and says why, with a link to [Local programs](#local-programs-stdio-and-host-trust). With it on, the form shows the exact command, pinned to the version the registry gives: `npx -y <package>@<version>` for npm, and `uvx <package>==<version>` for PyPI. It never uses `latest`. The form also lists each environment variable the package declares. Paste a key, name a variable in the server's `.env`, or type a value that is not secret. Save stays blocked until every key and variable is filled in. The line "This program will run on this machine when a Dot uses the connector" is shown above Save.
- **Not supported yet.** Packages from other registries (for example OCI images or NuGet), packages that run their own web server, and packages whose version is not a plain number such as `1.2.3`. A version of `latest` or a range such as `^1.2` is never pinned, so those packages are added by hand. The form does not fill in the package's own required arguments, such as a folder for a filesystem server. Add those under **Arguments** before you save.
- **The badges say how a server runs.** **Remote** is a hosted endpoint. **Local program** is a program FullDots would start on this machine.
- **Results are cached for 24 hours** on the server, per search and page, so repeat searches do not query the registry again. The cache holds up to 200 searches and is cleared when FullDots restarts.
- **Limits.** The registry is contacted with a 10-second timeout. An answer over 1 MB, a redirect, or an answer FullDots cannot read is refused, and the tab shows a short message.

| Service           | How it signs in | Endpoint                                         | Token alternative       |
| ----------------- | --------------- | ------------------------------------------------ | ----------------------- |
| `github`          | Token           | `https://api.githubcopilot.com/mcp/`             | `GITHUB_TOKEN`          |
| `paypal`          | Token           | `https://mcp.paypal.com/http`                    | `PAYPAL_ACCESS_TOKEN`   |
| `notion`          | Browser sign-in | `https://mcp.notion.com/mcp`                     | —                       |
| `linear`          | Browser sign-in | `https://mcp.linear.app/mcp`                     | `LINEAR_API_KEY`        |
| `atlassian`       | Browser sign-in | `https://mcp.atlassian.com/v2/mcp`               | —                       |
| `asana`           | Browser sign-in | `https://mcp.asana.com/v2/mcp`                   | —                       |
| `intercom`        | Browser sign-in | `https://mcp.intercom.com/mcp`                   | `INTERCOM_ACCESS_TOKEN` |
| `sentry`          | Browser sign-in | `https://mcp.sentry.dev/mcp`                     | `SENTRY_ACCESS_TOKEN`   |
| `huggingface`     | Browser sign-in | `https://huggingface.co/mcp`                     | `HF_TOKEN`              |
| `cloudflare`      | Browser sign-in | `https://mcp.cloudflare.com/mcp`                 | `CLOUDFLARE_API_TOKEN`  |
| `cloudflare-docs` | No sign-in      | `https://docs.mcp.cloudflare.com/mcp`            | —                       |
| `supabase`        | Browser sign-in | `https://mcp.supabase.com/mcp`                   | `SUPABASE_ACCESS_TOKEN` |
| `neon`            | Browser sign-in | `https://mcp.neon.tech/mcp`                      | `NEON_API_KEY`          |
| `stripe`          | Browser sign-in | `https://mcp.stripe.com`                         | `STRIPE_AGENT_API_KEY`  |
| `monday`          | Browser sign-in | `https://mcp.monday.com/mcp`                     | `MONDAY_API_TOKEN`      |
| `airtable`        | Browser sign-in | `https://mcp.airtable.com/mcp`                   | —                       |
| `prisma`          | Browser sign-in | `https://mcp.prisma.io/mcp`                      | —                       |
| `netlify`         | Browser sign-in | `https://mcp.netlify.com/mcp`                    | —                       |
| `webflow`         | Browser sign-in | `https://mcp.webflow.com/mcp`                    | —                       |
| `wix`             | Browser sign-in | `https://mcp.wix.com/mcp`                        | —                       |
| `deepwiki`        | No sign-in      | `https://mcp.deepwiki.com/mcp`                   | —                       |
| `exa`             | No sign-in      | `https://mcp.exa.ai/mcp`                         | —                       |
| `context7`        | No sign-in      | `https://mcp.context7.com/mcp`                   | —                       |
| `health-vietnam`  | No sign-in      | `https://healthvietnam.com/mcp`                  | —                       |
| `filesystem`      | Local program   | `npx -y @modelcontextprotocol/server-filesystem` | —                       |
| `fetch`           | Local program   | `uvx mcp-server-fetch`                           | —                       |
| `google-drive`    | Local program   | `npx -y @modelcontextprotocol/server-gdrive`     | —                       |
| `gmail`           | Local program   | `npx -y @gongrzhe/server-gmail-autoauth-mcp`     | —                       |

Notes on specific presets:

- `sentry`: paste the token as it is. FullDots puts `Sentry-Bearer` in front of it, also when it comes from `.env`.
- `stripe`: use a restricted API key. Stripe asks for its own confirmation before write actions.
- `monday`: your monday.com account admin may need to approve FullDots and its redirect address before you can connect.
- `deepwiki`: public GitHub repositories only. Private repositories need a Devin account and the Devin MCP server.
- `exa` and `context7`: both work without an account at a lower rate limit. To sign in with the browser, change the URL to `https://mcp.exa.ai/mcp?login` or `https://mcp.context7.com/mcp/oauth` and choose **Connect with browser**. An Exa API key goes in an `x-api-key` header.
- `health-vietnam`: run by healthvietnam.com, and not checked by FullDots. It gives general information, no medical advice. What a Dot asks goes to that site, so leave out names and health details of real people.
- `filesystem`: add the directory to expose as the last argument. Access is limited to that directory.
- `google-drive` and `gmail`: run the program once to finish Google sign-in. See each preset's docs link.
- The stdio presets need `CONNECTORS_ALLOW_STDIO=true`. Without it, saving a stdio connector is refused.

## Browser sign-in

To connect a service with your browser:

1. Open **Store → Connectors** and pick the service.
2. Choose **Connect with browser**.
3. Sign in on the service's page in the pop-up. The pop-up closes when sign-in finishes, and the connector shows **Connected**.

Changing a connector from a pasted key to the browser sign-in deletes that key. FullDots asks you first.

If the browser blocks the pop-up, choose **Open the sign-in page** in the connector sheet. Use that link to open the sign-in page in a new tab.

FullDots registers itself with the service automatically (dynamic client registration). You do not create an OAuth app or enter a client ID. If a service does not allow that, the page says so, and offers a token where one can work.

The service names the addresses of its sign-in itself. A server on the internet cannot name an address on the computer that runs FullDots: such a request is refused. Only a server that runs on that computer can. Headers that you add to a connector, such as an extra key, go to the address of the connector only, not to a sign-in at another address.

### Redirect address

The service sends you back to `<APP_ORIGIN>/api/connectors/oauth/callback`.

- Open FullDots at exactly `APP_ORIGIN`. If you open it at another address, the sign-in pop-up may not report back to the main window.
- If `APP_ORIGIN` is not set, FullDots uses `http://<HOST>:<PORT>`. In development it uses `http://127.0.0.1:5173`. Set `APP_ORIGIN` in `.env` when you open FullDots at a different address.
- Services accept only `http://localhost`, `http://127.0.0.1` or `https://` addresses. A LAN address such as `http://192.168…` will not work. For remote access, put FullDots behind an HTTPS reverse proxy and set `APP_ORIGIN` to that HTTPS address.
- Intercom accepts only `localhost` and `127.0.0.1`. Set `APP_ORIGIN` to one of them, and open FullDots at that address.

### What FullDots stores

After sign-in, FullDots stores:

- the access token and the refresh token,
- the client registration that the service issued to FullDots.

These values are encrypted with AES-256-GCM in the local SQLite database. The key comes from `CONNECTOR_SECRET_KEY` (64 hex characters, or base64 of 32 bytes). If that variable is not set, FullDots creates a key once at `data/connector.key`, next to the database.

- Keep the key with the database. If the key is lost, the stored tokens cannot be read. The connector then shows **Not connected**, and you sign in again.
- Changing `CONNECTOR_SECRET_KEY` has the same effect. Restart the server after you change it.
- On Windows, FullDots does not restrict the key file's permissions. Protect the `data` folder yourself.

Tokens are never shown in the app, never sent to the browser and never logged. They are masked in tool results.

### Refresh, disconnect and delete

- Tokens refresh automatically when the connection needs them.
- If a service revokes access, the connector shows **Not connected**. A Dot that uses the connector is told that you sign in again on its page in **Store → Connectors**.
- **Disconnect** removes the stored tokens. FullDots also asks the service to revoke them, when the service supports that. Dots keep their grants, but they get no tools from the connector until you connect again.
- **Delete** removes the connector, its stored tokens and its registration.

### Not supported yet

- **GitHub**: use a token.
- **Google Workspace**: needs your own Google Cloud OAuth client. Use the `google-drive` or `gmail` local program presets for now.
- **Figma** and **Vercel**: these services accept only approved clients.

## Paste a key

Many services give you a token or an API key instead of a sign-in page. For most services that FullDots knows, the page links to the place where you make the key and says what to choose there. Paste it on the page of the connector and choose **Save and test**. Nothing has to be added to `.env`, and FullDots does not have to restart.

- **Encrypted.** The key is stored like the tokens of a [browser sign-in](#what-fulldots-stores), with AES-256-GCM. The page never shows it again, only the last four characters of a key that has 16 or more. To replace it, paste another one.
- **For one connector at one address.** Another connector with the same variable name does not get it. When you change the connector to another host, port or program, the key does not go along, and FullDots asks for it again. If the server redirects to another address, FullDots stops there and says so. This is also true for a key from `.env`.
- **Never for a Dot.** No Dot, chat, approval or log gets the key. If a server repeats it in a result, FullDots removes it.
- **If the encryption key is lost**, FullDots cannot read the pasted key any more and asks you to paste it again.
- **It comes before `.env`.** While a key is pasted, the variable of the same name is not read for this connector. To go back to the variable, choose **Use a variable from .env instead** and save. That deletes the pasted key.

A key has 8 to 4,000 characters: letters, digits, spaces and the usual symbols, on one line. Through the API it goes beside the connector: `"keys": { "GITHUB_TOKEN": "…" }` in `POST /api/connectors` or `PATCH /api/connectors/:id`, where `null` deletes it. The name has to be one that a header or variable of the connector refers to.

## Environment references and secrets

- A secret can also stay in `.env` on the server, for example `GITHUB_TOKEN=`. Restart the server after you change it. FullDots does not copy such values into the database, into saved settings, API responses or the app.
- A connector refers to a variable by name, for example `{ env: "GITHUB_TOKEN" }`. Its page shows the name and whether the variable is set. It never shows the value.
- Variable names use uppercase letters, digits and `_`, and start with a letter or `_`.
- A header or environment name that looks like a secret needs a key or a variable. A name is treated as secret when it contains `authorization`, `key`, `token`, `secret`, `password` or `cookie`, in any letter case. A literal value for such a name is refused.
- A literal value that looks like a credential draws a warning. It is a string of 24 or more letters and digits (with a few symbols) and no spaces. Paste it as a key instead.
- Names that are not secret, such as `Notion-Version`, can take a literal value.
- For the `Authorization` header: if the value has no auth scheme, FullDots puts `Bearer ` in front of it, or what the preset of the service asks for. So a pasted key or `GITHUB_TOKEN` can be the bare token. If the value already starts with a scheme such as `Bearer `, it is sent unchanged.
- Known secret values of 8 characters or more are removed from tool results and error messages before the Dot sees them.

## Local programs (stdio) and host trust

> **Warning.** A stdio connector runs a program on the machine that runs FullDots. FullDots does not sandbox that program. It runs with the same user rights as the server and can read and write anything that user can reach. Turn on `CONNECTORS_ALLOW_STDIO` only for programs you trust, on a machine you control.

- `CONNECTORS_ALLOW_STDIO` is `false` by default. While it is off, no stdio program starts, and a stdio connector shows an error.
- The program gets a minimal environment. It gets the connector's own environment values, plus `PATH`, `HOME`, `USERPROFILE`, `SYSTEMROOT`, `TEMP` and `TMP`. Other server variables are not passed, including the model key and the other connectors' tokens.
- The filesystem preset limits itself to the directory you name. Other programs have no such limit unless their own options set one.

## Grants for each Dot

A connector does nothing for a Dot until you grant it. Open the form of the Dot and turn the connector on under **What it may use**. **Choose tools** beside it lists its tools, with one checkbox for each.

- **Read-only tools are ticked by default.** A tool counts as read-only only when the connector marks it that way (the MCP `readOnlyHint` annotation). A tool with no mark counts as one that can change data.
- **Tools that can change data are not ticked.** They stand under **Changes data** and **Deletes**, each with a warning. Ticking one stores an explicit list of tools in place of "all read-only tools". After that, newly added read-only tools are not granted automatically.
- **Overrides** store one setting per tool: `allow`, `ask` or `deny`. `allow` skips the approval prompt for that tool, including destructive tools. `ask` always asks, in every approval mode. `deny` blocks the tool for that Dot in every mode. See [Approval modes](APPROVALS.md#approval-modes). The Dot form does not edit overrides in this version. They are set through the grants API, `PUT /api/dots/:id/connectors`.
- **[Full access](APPROVALS.md#full-access)** gives a Dot all tools of every connector that is on, except those you set to `deny`. What you ticked stays saved, and counts again when you switch Full access off.

## Revoking access

- Removing a tool from a Dot's grants, disabling a connector and deleting a connector all take effect at once.
- Each connector call checks the grant again just before it runs. A revoked tool returns "This connector tool was revoked by the owner." to the Dot, and nothing runs.
- A turn that is already running ends when its grant or its connector changes.

## Results and limits

- Text parts of a result are joined with line breaks. Images, audio and embedded resources are replaced with a short placeholder, such as `[image omitted]`.
- A result longer than `CONNECTOR_RESULT_MAX_CHARS` (default 20000) is cut. The end of the text says how many characters were removed.
- Results are marked untrusted (`untrusted: true`). The tool description tells the Dot that results are data. A page, issue or message can still contain text that tries to give instructions. The Dot is told to treat that text as data, but a model can still be misled. Grant only the tools a Dot needs.
- A failed call returns an error result to the Dot. It does not fail the whole turn.
- When a server answers with an error page, you and the Dot get one short sentence, such as "The server has a problem right now (502)."

## Audit log

Each connector call adds one row to the action audit log (the `action_audit` table in the SQLite database). The row records the Dot, the conversation, the tool name, the actor and the outcome. It does not record the arguments or the results.

## Connected apps (Composio)

Connected apps let a Dot use accounts you have already signed into, such as Gmail, Google Calendar or GitHub, through [Composio](https://composio.dev). This is separate from the connectors above. A connector is an MCP server you add yourself. A connected app is a toolkit in a Composio project.

Composio is a hosted service. When a Dot uses one of these tools, the arguments and the results pass through Composio. FullDots does not keep a copy of the provider token. The session id stays on the server.

### Turn it on

1. Create a Composio project and copy its API key.
2. Set `COMPOSIO_API_KEY` in `.env` and restart FullDots. Until that key is set, the switches below stay hidden and no Composio client is created.
3. In **Settings → General**, turn on **Connected apps**. This is off until you turn it on.
4. Open the form of the Dot and turn on **Connected apps** under **What it may use** too. Both switches have to be on. A Dot with [Full access](APPROVALS.md#full-access) needs only the first one.
5. Optionally fill **Toolkit allow-list**, below that switch, with comma-separated slugs, for example `gmail, google_calendar`. A blank list allows every toolkit in the Composio project.

`OWNER_ID` is the id Composio uses for your accounts. Leave it as it is after you connect an app. Changing it makes those connections look like a different person.

The first time a tool needs a sign-in, the chat shows a **Connect this app** card. If the app uses Composio's own consent screen, the card has a link: open it, sign in, then tell the Dot the app is connected. If the app asks for a key or token you already have, the card is a short form instead. The action does not run until you finish that step.

When Connected apps is on, **Settings → General** lists the apps connected for you and can disconnect one. Disconnecting removes it from Composio. A key you typed still works at the app until you rotate it there.

### Approvals

Every connected-app call goes through the same approval gate as other tools. A tool whose name contains a read word (`GET`, `LIST`, `SEARCH`, `FETCH`, `READ` or `FIND`) is treated as a read and follows the Dot's approval mode the way a built-in read does: it is not held. Anything else, including a name FullDots does not recognise, is sensitive. In `sensitive` and `writes` the Dot stops and the card shows the app, the action and the arguments, with anything that looks like a secret masked. In `off` the Dot asks only when the name of the action says that it pays or deletes. See [Approvals](APPROVALS.md).

Pausing the workspace or the Dot, stopping the turn, or changing either switch or the allow-list cancels a call that is already running.

### A key you already have

Most apps in Composio's catalogue do not use the consent screen. They ask for a secret you already hold: an API key, a token, or a short set of fields such as a subdomain plus a key. The card shows the fields Composio lists for that app, with each field's label, a short explanation, and whether it is a secret. A secret is a password box.

The browser sends those values to the FullDots server, which sends them straight to Composio to create the connected account. FullDots does not store them, does not write them into the chat, and does not give them to the model. The card then says the app is connected, or it says Composio refused and names only the error type and the HTTP status. Tell the Dot the app is connected and it can retry, the same way it does after a Connect link.

Composio keeps the key. FullDots keeps the toolkit name and whether the connection succeeded.

Composio accepts a key without asking the app whether the key works. A key the app would reject can still show as connected. A follow-up check that tries one read-only action and removes the connection if the app refuses is not done yet.

### What passes through Composio

The values you type, the tool arguments, and the tool results are sent to Composio. FullDots does not keep a copy of the key or of the provider token. The session id stays on the server.

### What is not supported yet

Apps that need an OAuth application registered by the operator, about 56 of the 1,540 apps this catalogue was checked against, are not offered. FullDots does not show a form or a Connect link for those.
