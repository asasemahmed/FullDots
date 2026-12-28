# Private names

[Read this on the website](https://fulldots.asemahmed.com/docs/private-names/)

If you work with client data, you may not want real names, account numbers or addresses to reach the company behind your model. Put them on a list, and a hosted model never gets them. It gets a stand-in for each one, and the real name is back before you or a tool sees the text.

| Who                                | Sees                                        |
| ---------------------------------- | ------------------------------------------- |
| You, in the chat and in Spaces     | Write to Dr. Haddad about invoice 4471      |
| The hosted model                   | Write to PersonK4T about invoice NumberM2X  |
| A tool, and the card that asks you | `{ "to": "Dr. Haddad", "invoice": "4471" }` |

## Make the list

Open **Settings → Private names**, write a name, number or address, say what it is, and press **Add**. The kind becomes the word in the stand-in, so the model still knows whether it deals with a person or an address.

- **Try it** on the same page shows what a hosted model would get for any text. Nothing is sent for that.
- A name keeps its stand-in, in all chats and for all Dots.
- The list is encrypted in the database, like your keys, and holds up to 300 names. No Dot has a tool to read or change it.
- Names count from the next message on. Everything FullDots stores has the real names, so you can add or delete one at any time and old chats stay readable.

## What is found

- **Small and capital letters** do not matter: "dr. haddad" is found too.
- **A name with five characters or more** is also found inside longer words, such as "Haddads" or "haddad.pdf". A shorter one is only found as a whole word, so "Ali" does not change "quality".
- **Only what is written like the entry.** "Haddad" alone is not found when the list says "Dr. Haddad", and an IBAN with spaces is not the same as one without. Add the short form or each way you write it. For a person, the last name alone is often the best entry.

The names are hidden in everything a hosted model gets: your messages, the older ones in the chat, instructions, memories, pages, files, results of tools, and also in what summaries and the [second model](MODELS.md#a-second-model-for-outages) get. A model on your own computer or network gets the real names. Ollama's cloud models do not count as your own computer.

## See what was sent

When a message, or something a Dot read for it, holds a private name, a line under the reply says how many stand-ins the model got. Select it to read those places as they were sent.

## Pictures and voice

FullDots cannot find a name in a picture or a recording. While there are names on the list:

- **Pictures** are left out for hosted models, with a note in their place, and the line under the reply says so. That includes what a Dot sees on the [screen of its computer](COMPUTERS.md). It can still read web pages as text.
- **Voice messages** are only turned into text by a [speech model on your own computer](CHANNELS.md#where-your-voice-goes).
- **Calls** are off.

**Send pictures and voice messages all the same** allows the first two again. Calls stay off.

## What this is not

**This is not anonymisation.** "The dentist on Main Street who sued us in May" can give a person away without a name. For a text that must not leave at all, use a model on your own computer, or [private files](SPACES.md#private-files).

These get the real names, because they could not do their work without them:

- **Tools.** A web search, an email or a form gets the real name, after the usual [approval](APPROVALS.md), and the card shows it.
- **Coding agents** such as Claude Code and Codex on a Dot's computer, which use a model of their own.
- **A Dot that works through [your own agent](AGENTS.md).** What that agent sends to a model is up to it.

Two more limits:

- The names of connectors and of their tools are part of the form of a request and are not changed.
- A model can write a stand-in in a way FullDots does not recognize, or guess at a name. Then you see the stand-in or the guess. Read a letter before you send it.

If FullDots cannot read the list any more, for example because `CONNECTOR_SECRET_KEY` has changed, hosted models get nothing at all until you delete those entries.

API: `GET /api/private-names`, `POST /api/private-names` (`{ kind, text }`), `DELETE /api/private-names/:id`, `PUT /api/private-names/settings` (`{ sendMedia }`).
