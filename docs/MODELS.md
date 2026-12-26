# Model providers

A model provider is a service that runs the language models your Dots use. FullDots talks to every provider through the same OpenAI-compatible chat API, and through [OpenAI's Responses API](#openais-responses-api) for models that need it. You can add several providers, and each Dot can use a different one.

Providers are managed in **Settings → Models**. You can also keep using the variables in `.env`; see [Default (from .env)](#the-built-in-provider-default-from-env).

## The first start

Without a model, the chat page is where you connect one:

- **Continue with ChatGPT** uses your own Plus or Pro plan. See [Sign in with ChatGPT](#sign-in-with-chatgpt).
- **Continue with OpenRouter** signs in to OpenRouter, which makes a key for FullDots. You do not see or copy it. It is a normal OpenRouter key, so you can set a limit on it or delete it there.
- **Continue with OpenCode Go** uses your Go plan. See [OpenCode](#opencode).
- **Use OpenCode Free** is there when the OpenCode program is installed on the computer FullDots runs on. It needs no account and no key. See [OpenCode's free models](#opencodes-free-models).
- **Ollama or LM Studio** shows when it is running on this computer, or on the computer where the FullDots server runs.
- **Paste an API key.** The start of the key shows which provider it belongs to, where that is clear. FullDots tests it before it is kept.

Then choose a model, or keep the suggested one, and start. **Settings → Models** offers the same sign-in, and everything else on this page.

## Image input

Open a provider and turn on **Images** beside a model that accepts image input. For a model missing from the list, enter its ID, choose **Image input** and save the setting. It is saved separately for each provider and model, including the built-in provider. It does not change the provider's key.

This setting starts off for every model. FullDots never infers support from a model name or a provider's list. Until image input is enabled for the model a Dot actually uses, including its resolved default, the Dot's full-desktop actions are refused and you cannot [attach an image](UI.md#attached-files) to a message for it. Turning the setting off also stops desktop screenshots of a running turn from being sent; attached images are left out from the next turn on.

For [Full desktop](COMPUTERS.md#full-desktop), only the latest screenshot is added to the current model request. It is omitted while you hold or request control and discarded if control changes during capture. Screenshots do not become stored tool-result text or carry into another turn. The model provider receives the screenshot, just as it receives the conversation. Browser computers keep using page text and element references without image input.

## Add a provider

1. Open **Settings** and choose **Models**.
2. Choose **Add provider**, then pick a preset. Choose **Custom (OpenAI-compatible)** for any other server that speaks the OpenAI chat API.
3. Choose how the key is supplied:
   - **Paste a key.** The key is encrypted on this computer and never shown again.
   - **Use a variable from .env.** Type the variable name, for example `GROQ_API_KEY`. Only the name is saved. Set the variable in `.env` and restart the server.
   - **No key.** Only for local providers and custom servers that need no key.
4. Save. FullDots tests the connection at once and lists the provider's models.
5. Choose **Set as default** on a model if you want it used by default, or leave the default as it is.

The test is a model-list request. It shows a result such as `Connected · 42 models · 310 ms`, or the reason it failed.

## Manage providers

- **Test connection** runs the test again.
- **Refresh** reloads the model list. Lists are cached for 10 minutes.
- **Enabled** turns a provider off without deleting it. A disabled provider serves no Dot and no default. A Dot that uses it shows the disabled message in its conversation.
- **New API key** replaces a stored key. After saving, the key field shows only the last four characters.
- **Delete provider** erases the saved key from this computer. It is refused while a Dot or the default model uses the provider. The message names the Dots. Switch those Dots to another provider, or set another default, and then delete.

The built-in provider from `.env` is read-only in the UI. Edit `.env` and restart the server to change it.

## Default model

The default model is used by any Dot that has no provider and model of its own. Research briefs also use it.

FullDots picks the default in this order:

1. The model set as default in **Settings → Models**, when its provider exists.
2. Otherwise, `OPENAI_MODEL` from `.env`, on the built-in provider.

## Choose a model for a Dot

Open a Dot's settings and use the model field. It offers these choices:

- **Default**, which uses the default provider and model. The field shows the current default.
- **A model from a provider.** Models are grouped by provider. Only enabled providers appear.
- **Use a custom model id**, for a model that is not in the list. Type the exact id the provider expects. Use letters, digits, and `. : / @ + - _` only. Spaces are not allowed.

A Dot that names a provider must also have a model. If the Dot names a provider that no longer exists, the Dot uses the default provider and model instead, and the server log records a warning.

### Thinking effort

Many models think before they answer. **Thinking effort** in a Dot's settings says how much: **Low** answers sooner and costs less, **High** takes longer and suits hard problems. **Model default**, which every Dot starts with, sends nothing.

- **Where it works.** OpenAI, Google Gemini, OpenRouter, OpenCode, Groq, Mistral, xAI, Together AI, Fireworks AI, Cerebras, Ollama and custom providers get the level in the form they expect. For Anthropic, DeepSeek and LM Studio the field is off: the first ignores the setting in its compatibility layer, FullDots turns the thinking of the second off, and the third does not describe such a setting.
- **When a model does not take it.** Not every model of a provider thinks, and some know fewer levels. The Dot then shows an error that names the model and what the provider said. Choose another level or **Model default**.
- **Room for the answer.** Thinking counts as output, in its price and in the limit `AGENT_MAX_TOKENS`. If answers end too early with **High**, raise that limit.
- **The second model** below always decides itself, because the level was chosen for the first one.

### A second model for outages

Under **When it does not answer, use**, choose another model for the Dot, best from another provider. It is off until you do, and FullDots never picks one by itself, because the second provider then gets the conversation, including the instructions of the Dot and what its tools returned.

The second model takes over when the first one:

- answers with HTTP 408, 425, 429 or a server error (500 and higher, except 501). FullDots tries the first model once more before it switches, for 429, 500, 502, 503 and 504.
- cannot be reached.
- does not begin its answer within two minutes.

A wrong key, an unknown model or a request the provider refuses still shows as an error, because waiting does not solve it. An answer that breaks off in the middle is not repeated either.

Only the one request to the model is sent again. Steps the Dot already took, such as a page it saved or an e-mail it sent, are part of that request and do not run a second time. The second model finishes the turn, and the next turn begins with the first model again. A line under the reply and in the history of a task says which model answered and why. The tokens count for the model that used them, and if both models fail, the error names both.

A second model without **Images** turned on gets a short note in place of each image.

## The built-in provider: Default (from .env)

If `OPENAI_API_KEY` is set, FullDots shows a built-in provider named **Default (from .env)**. It works like this:

- `OPENAI_API_KEY` is its key.
- `OPENAI_BASE_URL` is its base URL. It defaults to `https://api.openai.com/v1`.
- `OPENAI_MODEL` is its model when no default is set in **Settings → Models**.

These variables keep working unchanged. A Dot with no provider behaves as it did before. The provider is read-only in the UI, so change it in `.env` and restart.

## Providers

Presets list the base URL and the key for each provider. The base URL is the address FullDots calls, and the key is what you need to supply.

| Provider                   | Base URL                                                  | Key                  | Notes                                                                                                                                                                                                       |
| -------------------------- | --------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                     | `https://api.openai.com/v1`                               | Required             | Sends `max_completion_tokens`. Reasoning models reject `max_tokens`.                                                                                                                                        |
| ChatGPT                    | `https://api.openai.com/v1`                               | Sign in              | Your ChatGPT Plus or Pro plan. See [Sign in with ChatGPT](#sign-in-with-chatgpt).                                                                                                                           |
| Anthropic                  | `https://api.anthropic.com/v1`                            | Required             | Claude through Anthropic's OpenAI compatibility layer. Anthropic describes this layer as mainly for testing. Temperature is capped at 1. Add a workspace ID only if your key belongs to several workspaces. |
| Google Gemini              | `https://generativelanguage.googleapis.com/v1beta/openai` | Required             | Uses Google's OpenAI-compatible endpoint, which Google still marks as beta.                                                                                                                                 |
| OpenRouter                 | `https://openrouter.ai/api/v1`                            | Required             | Many models from many labs with one key. Model ids contain a slash, such as `vendor/model-name`. FullDots sends no attribution headers.                                                                     |
| OpenCode Go                | `https://opencode.ai/inference/go/openai/v1`              | Required, or sign in | Your Go subscription. See [OpenCode](#opencode).                                                                                                                                                            |
| OpenCode Free              | `https://opencode.ai/inference/openai/v1`                 | None                 | Free models, through the OpenCode program on this computer. See [OpenCode's free models](#opencodes-free-models).                                                                                           |
| OpenCode Zen               | `https://opencode.ai/inference/openai/v1`                 | Required, or sign in | The same models and more, paid by use. See [OpenCode](#opencode).                                                                                                                                           |
| Groq                       | `https://api.groq.com/openai/v1`                          | Required             | Fast hosted open-weight models, such as `llama-3.3-70b-versatile`. Sends `max_completion_tokens`.                                                                                                           |
| Mistral                    | `https://api.mistral.ai/v1`                               | Required             | Mistral and Codestral models. Models that think work too; FullDots shows the thinking apart from the reply and does not send it back.                                                                       |
| DeepSeek                   | `https://api.deepseek.com`                                | Required             | No `/v1` in the base URL. FullDots turns DeepSeek's thinking mode off in each request, because with tools it needs all earlier thinking back.                                                               |
| xAI                        | `https://api.x.ai/v1`                                     | Required             | Grok models.                                                                                                                                                                                                |
| Together AI                | `https://api.together.ai/v1`                              | Required             | Model ids contain a slash. The list shows chat models only, so image and embedding models are hidden.                                                                                                       |
| Fireworks AI               | `https://api.fireworks.ai/inference/v1`                   | Required             | Ids look like `accounts/fireworks/models/<name>`. The model list may be unavailable. If it is, type the id with **Use a custom model id**.                                                                  |
| Cerebras                   | `https://api.cerebras.ai/v1`                              | Required             | Sends `max_completion_tokens`.                                                                                                                                                                              |
| Ollama                     | `http://localhost:11434/v1`                               | Not needed           | Runs on this computer. Lists the models you have pulled. FullDots removes `tool_choice`, which Ollama rejects.                                                                                              |
| LM Studio                  | `http://localhost:1234/v1`                                | Not needed           | Runs on this computer. Model ids are the identifiers LM Studio shows.                                                                                                                                       |
| Custom (OpenAI-compatible) | You enter it                                              | Optional             | Any server with an OpenAI-compatible chat API. Sends `max_tokens`. Needs `https://` unless the address is localhost.                                                                                        |

Some details apply to all providers:

- **Output limit.** FullDots sends the output limit under the name each provider accepts. OpenAI, OpenRouter, Groq, and Cerebras get `max_completion_tokens`. The others get `max_tokens`. You do not set this.
- **A second API for some models.** See [OpenAI's Responses API](#openais-responses-api). You do not set this either.
- **Key prefixes.** Each preset shows the usual key prefix, such as `sk-` for OpenAI or `gsk_` for Groq. This is only a hint. A key that does not match still saves.
- **Perplexity** is not listed. Its Sonar chat completions API ended support on September 27, 2026. To use Perplexity models, add OpenRouter and pick a `perplexity/` model.

### Sign in with ChatGPT

OpenAI offers [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) to open-source apps that run on your own computer. The Dots then work on your ChatGPT plan, with its limits, and there is no API bill.

- **Where it works.** Only where you open FullDots at `localhost` or `127.0.0.1`, which includes FullDots Desktop. For FullDots on a server, use an API key: OpenAI does not allow it there.
- **What FullDots gets.** Your account's name and e-mail address, and leave to use the plan. It cannot see your ChatGPT chats.
- **What is kept.** The sign-in, encrypted like a key. FullDots renews it by itself. After 30 days without use, sign in again.
- **To end it,** delete the provider. FullDots also ends the sign-in at OpenAI.
- **When the plan is used up,** the Dot says so. [Your usage](https://chatgpt.com/settings/usage) shows it, and a [second model](#a-second-model-for-outages) can take over.
- **What does not work with it.** Voice messages and calls: they need an API key.

### OpenCode

[OpenCode](https://opencode.ai) sells access to models in two ways, and FullDots has a provider for each. One account and one key work for both.

- **OpenCode Go** is a [subscription](https://opencode.ai/docs/go/) with a monthly allowance.
- **OpenCode Zen** is [paid by use](https://opencode.ai/docs/zen/) from the credit in your account.

**To connect,** choose **Continue with OpenCode Go** on the first page, or either one in **Settings → Models**. OpenCode's page opens and shows a code. Compare it with the code in FullDots, confirm, and pick a workspace. This also works for FullDots on a server. Or paste an [API key](https://opencode.ai/auth); "Models only" is enough for it.

- **What is kept.** The sign-in, encrypted like a key. FullDots renews it by itself. **To end it,** delete the provider or give it an API key: FullDots then also ends it at OpenCode.
- **How much of the plan is left.** The page of the provider shows what is used of the 5-hour, weekly and monthly limits, and when each starts again. At a limit the Dot says so, and a [second model](#a-second-model-for-outages) can take over. Money in your account is used after that only if you turn on **Use balance** at OpenCode.
- **What OpenCode sees.** It asks every app for its name and for an id for each conversation, and Go refuses requests without them. FullDots sends `fulldots` and a hash made for this, which stays the same within one chat. Go is meant for coding agents and apps that work like them, and OpenCode watches for misuse, so do not use it for bulk jobs.
- **Models that are not in the list.** The free models have [a provider of their own](#opencodes-free-models). Models that train on what you send are left out too; to use one, allow it in OpenCode's privacy settings and type its id. Some models, such as DeepSeek, need the region **Global** there.

### OpenCode's free models

OpenCode has a few models that cost nothing and need no account. It answers them only inside its own program, and refuses every other app. So FullDots does not call them: it runs the OpenCode program you have installed, and speaks to it the way a code editor does, over the [Agent Client Protocol](https://opencode.ai/docs/cli/acp/).

**To use them,** [install OpenCode](https://opencode.ai/docs/) (version 2 or newer) on the computer FullDots runs on. Then choose **Use OpenCode Free** on the first page, or **OpenCode Free** in **Settings → Models**.

- **Most of them learn from what you send.** The companies behind most free models may keep your messages and train on them, and some forbid personal data. Use them to try things out, not for private work. [OpenCode says what each model keeps](https://opencode.ai/docs/zen/#privacy). FullDots suggests the free DeepSeek model first, because OpenCode says its provider keeps nothing.
- **There is a limit.** OpenCode sets it, and it can be reached after a few chats. The Dot then says when to try again. A [second model](#a-second-model-for-outages) can take over.
- **Everything of a Dot works,** also its tools, approvals, limits and [private names](PRIVATE-NAMES.md). OpenCode's own tools are switched off: it cannot read your files or run commands. A reply takes a few seconds longer, because the program starts anew for each one.
- **Your own OpenCode is left alone.** FullDots gives the program a home of its own in the `opencode` folder next to its database. It does not see your OpenCode chats, settings or sign-ins, nor the keys of FullDots. Each conversation is deleted there when the reply is done.
- **When it is not found,** set `OPENCODE_PATH` in `.env` to the full path of the program, and restart.
- **In Docker** the program is not part of the image. Use OpenCode Go or another provider there.

### OpenAI's Responses API

OpenAI's newer models, such as GPT-6 Astra, take tools only through the Responses API, and a Dot always has tools. When a model refuses the chat API and names the Responses API as the way, FullDots asks it there with the same key at the same base URL, in the same turn. It remembers this until the server restarts, so the refused request happens once for each model. For OpenAI there is no list of model names, so this also works for later models and for a custom provider that passes requests on to OpenAI.

- **Nothing is stored for later use.** The Responses API keeps every response by default. FullDots sends `store: false` with each request.
- **What the model thought** before it called a tool comes back encrypted. FullDots returns it with the result of the tool, so that the model does not have to think again, and forgets it when the turn ends. It cannot read it and never saves it.

## Local providers

Ollama and LM Studio run on this computer. FullDots reaches them on `localhost` only, unless you allow your own network:

1. Add `MODEL_PROVIDERS_ALLOW_LAN=true` to `.env`, and restart the server.
2. Enter the other machine's address as the base URL, with `http://` and the port.
3. Make sure the program on that machine accepts connections from your network.

Only private addresses, such as `192.168.x.x`, and local host names, such as `ollama.local`, are accepted. Public IP addresses are refused.

Other providers must use `https://`. Private addresses are refused for them.

## Security

- **Encryption.** Stored keys are encrypted with AES-256-GCM before they go into the workspace database.
- **Encryption key.** The key comes from `CONNECTOR_SECRET_KEY` in `.env`. If that is not set, FullDots uses `data/connector.key`, which it creates beside the database on first start. A database backup holds only encrypted keys. To read them after a restore, you need the same encryption key, so keep it safe too.
- **Never sent to the browser.** The page shows only the last four characters of a stored key.
- **Never in logs or errors.** Known keys are removed from error text and from anything saved, such as a provider's last error.
- **Variables stay in .env.** With **Use a variable from .env**, the key stays in `.env`. FullDots reads it when it calls the provider.
- **No attribution headers.** FullDots sends no identifying headers, such as OpenRouter's `HTTP-Referer` or `X-Title`. The one exception is OpenCode, which [requires the name of the app](#opencode).
- **Fixed destination.** Requests go only to the base URL you set. Redirects are not followed.
- **Private names.** Put names and numbers that no provider should read on a list, and hosted models get stand-ins instead. See [Private names](PRIVATE-NAMES.md).

## Troubleshooting

These are the messages you may see in Settings or in a Dot's conversation, and what to do about each one.

| Message                                                                                                                   | What to do                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `No model is configured. Add a provider in Settings → Models or set OPENAI_API_KEY.`                                      | Add a provider in **Settings → Models**. Or set `OPENAI_API_KEY` and `OPENAI_MODEL` in `.env`, then restart.              |
| `No model is configured. Set OPENAI_MODEL or choose a default model in Settings → Models.`                                | Set `OPENAI_MODEL` in `.env`, or choose a default model in **Settings → Models**.                                         |
| `No model is selected for “NAME”. Pick a model for this Dot or set a default in Settings → Models.`                       | Open the Dot's settings and pick a model. Or set a default for that provider.                                             |
| `The provider “NAME” is disabled. Enable it in Settings → Models or pick another model for this Dot.`                     | Turn the provider on in **Settings → Models**, or pick a model from another provider for the Dot.                         |
| `The provider “NAME” has no API key.`                                                                                     | Paste a key, or set the `.env` variable the provider names and restart the server.                                        |
| `The stored API key could not be decrypted. Enter it again.`                                                              | The encryption key has changed or is missing, or the saved value is damaged. Enter the key again.                         |
| `Could not connect to HOST. Is NAME running?`                                                                             | Start the local program, such as Ollama or LM Studio. Check the port in the base URL.                                     |
| `The provider did not answer within 15 seconds.`                                                                          | The provider is slow or unreachable. Check your connection and test again.                                                |
| `HTTP 401` or `HTTP 403`                                                                                                  | The key was rejected. Check the key, or the workspace ID for Anthropic.                                                   |
| `HTTP 404`                                                                                                                | The base URL is probably wrong. Check the path, such as the `/v1` at the end.                                             |
| `HTTP 429`                                                                                                                | The provider is rate-limiting you or your quota is used up. Wait, or check the provider's usage page.                     |
| `The provider returned a model list in an unknown format.`                                                                | The list cannot be read. Type the model id with **Use a custom model id**. Chat may still work.                           |
| `The provider returned a response that is not JSON.`                                                                      | The base URL points to something other than an API, such as a web page. Check the address.                                |
| `Wait a moment before testing this provider again.`                                                                       | Tests are limited to one every two seconds for each provider.                                                             |
| `The base URL must start with https:// (or http:// for localhost).`                                                       | Use `https://`. Only localhost may use `http://`.                                                                         |
| `The base URL must not point to a private network address.`                                                               | Use a public host name. Private addresses are allowed only for local providers, with `MODEL_PROVIDERS_ALLOW_LAN=true`.    |
| `NAME runs on this computer; use localhost. Set MODEL_PROVIDERS_ALLOW_LAN=true to allow another machine on your network.` | Use `localhost`, or allow your network as described in [Local providers](#local-providers).                               |
| `Refused request to ORIGIN: NAME is limited to localhost (set MODEL_PROVIDERS_ALLOW_LAN=true to allow your network)`      | A local provider points at another machine while the setting is off. Use `localhost`, or turn the setting on and restart. |
| `A provider with that name already exists.`                                                                               | Give the provider a different name. Names are not case-sensitive.                                                         |
| `NAME is still in use by DOTS, default model. Switch them to another provider first.`                                     | Move those Dots, or the default model, to another provider. Then delete.                                                  |
| `The default provider comes from the server environment (.env). Edit it there.`                                           | Edit `OPENAI_*` in `.env` and restart the server.                                                                         |
| `The API key must be at least 8 characters.` or `The API key must not contain spaces.`                                    | Paste the whole key, without spaces.                                                                                      |
| `Use an environment variable name such as GROQ_API_KEY (capital letters, digits and underscores).`                        | Use capital letters, digits, and underscores only.                                                                        |
| `That model id has unsupported characters.`                                                                               | Use letters, digits, and `. : / @ + - _` only.                                                                            |
| `The model provider request failed. Check the server configuration and try again.`                                        | The server hit an unexpected error. Check the server output, then try again.                                              |

A Dot can also show a warning in the server log: `The provider this Dot names no longer exists; it falls back to the default.` The Dot uses the default provider until you pick a provider for it again. `Its fallback model cannot be used.` and `The provider of its fallback model no longer exists.` mean that the Dot works without a [second model](#a-second-model-for-outages) until you choose another one.
