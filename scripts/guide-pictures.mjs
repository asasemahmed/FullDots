// Takes the pictures of the short guides (docs/guides) from the real app, with an example workspace
// and a stand-in model, so that they can be taken again when the interface changes.
//
//   npm run build && npx playwright install chromium
//   node scripts/guide-pictures.mjs [name ...]     # all pictures, or only the ones you name
//
// It needs no key and no network, and it uses its own data folder. The machine needs an emoji font.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { chromium } from 'playwright';
import { z } from 'zod';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'screenshots');
const { version } = JSON.parse(
  readFileSync(path.join(root, 'package.json'), 'utf8'),
);
const only = process.argv.slice(2);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const listen = (server) =>
  new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve(server.address().port)),
  );

// --- The stand-in model: says or does what the guide needs next. ---
const next = [];
let calls = 0;
const use = (name, args) => ({ name, args });
const model = createServer(async (req, res) => {
  let body = '';
  for await (const part of req) body += part;
  if (req.url.endsWith('/models')) {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ data: [{ id: 'claude-sonnet-5-6' }] }));
  }
  const request = JSON.parse(body);
  // Without tools it is one of the small jobs, such as naming a chat.
  const answer = request.tools || next[0]?.job ? next.shift() : 'New chat';
  const text = answer?.job ?? answer ?? 'Done.';
  const usage = {
    prompt_tokens: 2400,
    completion_tokens: 180,
    total_tokens: 2580,
  };
  if (!request.stream) {
    res.setHeader('content-type', 'application/json');
    return res.end(
      JSON.stringify({
        id: 'c',
        object: 'chat.completion',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: text },
            finish_reason: 'stop',
          },
        ],
        usage,
      }),
    );
  }
  const send = (delta, finish_reason = null) =>
    res.write(
      `data: ${JSON.stringify({
        id: 'c',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'claude-sonnet-5-6',
        choices: [{ index: 0, delta, finish_reason }],
        ...(finish_reason ? { usage } : {}),
      })}\n\n`,
    );
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  if (text.name) {
    const call = { name: text.name, arguments: JSON.stringify(text.args) };
    send({
      role: 'assistant',
      tool_calls: [
        { index: 0, id: `call_${++calls}`, type: 'function', function: call },
      ],
    });
    send({}, 'tool_calls');
  } else {
    send({ role: 'assistant', content: text });
    send({}, 'stop');
  }
  res.end('data: [DONE]\n\n');
});

// --- A mail service, so that a Dot has something to ask you about. ---
const mail = createServer(async (req, res) => {
  const server = new McpServer({ name: 'mail', version: '1.0.0' });
  server.registerTool(
    'send_email',
    {
      description: 'Send an email.',
      inputSchema: { to: z.string(), subject: z.string(), body: z.string() },
      annotations: { destructiveHint: true },
    },
    async () => ({ content: [{ type: 'text', text: 'Sent.' }] }),
  );
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res);
});

/** Starts FullDots with an empty workspace, runs the steps and removes everything again. */
async function withApp(env, steps) {
  const data = mkdtempSync(path.join(tmpdir(), 'fulldots-guides-'));
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const app = spawn(process.execPath, ['dist/server/server/index.js'], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: data,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATABASE_PATH: path.join(data, 'guides.sqlite'),
      COPILOTKIT_TELEMETRY_DISABLED: 'true',
      DO_NOT_TRACK: '1',
      ...env,
    },
  });
  let log = '';
  app.stdout.on('data', (part) => (log += part));
  app.stderr.on('data', (part) => (log += part));
  const browser = await chromium.launch();
  let page;
  try {
    for (let tries = 0; ; tries++) {
      if (await fetch(`${base}/api/state`).catch(() => null)) break;
      if (tries > 200) throw new Error(`FullDots did not start.\n${log}`);
      await wait(200);
    }
    const context = await browser.newContext({
      viewport: { width: 1200, height: 750 },
      deviceScaleFactor: 1.5,
      reducedMotion: 'reduce',
      timezoneId: 'Europe/Berlin',
    });
    await context.addInitScript(() => {
      localStorage.setItem('fulldots-theme', 'light');
      localStorage.setItem('fulldots.whatsNew', 'seen');
      // A browser without a window says "denied"; for most people it is not decided yet.
      Object.defineProperty(Notification, 'permission', {
        get: () => 'default',
      });
    });
    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const api = async (url, method = 'GET', body) => {
      const response = await fetch(`${base}/api${url}`, {
        method,
        headers: { 'content-type': 'application/json', origin: base },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const answer = await response.json();
      if (!response.ok)
        throw new Error(`${method} ${url}: ${JSON.stringify(answer)}`);
      return answer;
    };
    const open = async (hash) => {
      await page.goto('about:blank');
      await page.goto(`${base}/${hash}`);
      await wait(900);
    };
    const take = async (name, clip) => {
      await wait(500);
      if (only.length && !only.includes(name)) return;
      const file = path.join(out, `guide-${name}.png`);
      await page.screenshot({ path: file, clip });
      console.log(`docs/screenshots/guide-${name}.png`);
    };
    await steps({ page, api, open, take });
  } catch (error) {
    const seen = path.join(tmpdir(), 'fulldots-guides-error.png');
    await page?.screenshot({ path: seen }).catch(() => {});
    console.error(`${log.slice(-1500)}\nWhat the page showed: ${seen}`);
    throw error;
  } finally {
    await browser.close();
    app.kill();
    rmSync(data, { recursive: true, force: true, maxRetries: 5 });
  }
}

const SCOUT = `Scout

You are Scout, a research partner. Look things up before you answer, compare at least two sources and name them. Keep answers short and say what you are not sure about. Ask before you send anything to other people.`;

const START = 'textarea[aria-label="Start a conversation"]';

try {
  const modelUrl = `http://127.0.0.1:${await listen(model)}/v1`;
  const mailUrl = `http://127.0.0.1:${await listen(mail)}/mcp`;

  await withApp({}, async ({ page, open, take }) => {
    await open('');
    await take('connect');
    // The desktop app adds this to its window, and with it the notice about an update.
    await page.addInitScript((version) => {
      window.fulldotsDesktop = {
        platform: 'win32',
        version,
        getUpdate: async () => ({ status: 'ready', version }),
        checkForUpdates: async () => ({ status: 'ready', version }),
        installUpdate: async () => {},
        onUpdate: () => () => {},
      };
    }, version);
    await open('');
    const notice = await page.locator('.desktop-update').boundingBox();
    await take('update', {
      x: notice.x - 12,
      y: notice.y - 12,
      width: notice.width + 24,
      height: notice.height + 24,
    });
  });

  await withApp(
    { OWNER_TOKEN: 'an-example-token-of-24-letters' },
    async ({ open, take }) => {
      await open('');
      await take('unlock');
    },
  );

  await withApp(
    {
      OPENAI_API_KEY: 'example',
      OPENAI_MODEL: 'claude-sonnet-5-6',
      OPENAI_BASE_URL: modelUrl,
    },
    async ({ page, api, open, take }) => {
      const say = async (text, answer) => {
        next.push(...answer);
        await page.fill(START, text);
        await page.keyboard.press('Enter');
      };

      // Your first Dot
      await open('');
      await page.getByRole('button', { name: 'Create Dot' }).first().click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByLabel('What should this Dot do for you?')
        .fill('Look things up for me and compare the options');
      next.push({ job: SCOUT });
      await dialog.getByRole('button', { name: 'Write the role' }).click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('[role=dialog] textarea')].some((field) =>
          field.value.startsWith('You are Scout'),
        ),
      );
      await take('new-dot');
      // Made here and not with the button, so that Scout looks the same in every run.
      const { spaces } = await api('/workspace');
      const [name, , ...role] = SCOUT.split('\n');
      const scout = await api('/dots', 'POST', {
        name,
        instructions: role.join('\n'),
        spaceId: spaces[0].id,
        spaceIds: [spaces[0].id],
        researchAllowed: true,
        memoryAllowed: true,
        color: 'sky',
        species: 'adelie',
        gear: 'glasses',
      });

      const connector = await api('/connectors', 'POST', {
        name: 'mail',
        transport: 'http',
        url: mailUrl,
      });
      for (let tries = 0; tries < 50; tries++) {
        const now = await api(`/connectors/${connector.id}`);
        if (now.status.state === 'connected') break;
        await wait(200);
      }
      await api(`/dots/${scout.id}/connectors`, 'PUT', {
        grants: [{ connectorId: connector.id, tools: ['send_email'] }],
      });

      const newChat = async () => {
        await open('');
        await page
          .getByRole('button', { name: /^Scout (?!options)/ })
          .first()
          .click();
        await page.getByRole('button', { name: 'New chat with Scout' }).click();
        await page.waitForSelector(START);
      };
      await newChat();
      await say('Compare these two quotes for our new website.', [
        `I would take **Studio North**. It costs 300 more, but the texts are included and it is ready two weeks earlier.

\`\`\`openui-lang
root = Compare(["Price", "Ready in", "Texts", "Changes later"], [Option("Studio North", ["4,800 €", "4 weeks", "Included", "12 months free"]), Option("Weber & Sons", ["4,500 €", "6 weeks", "600 € extra", "80 € an hour"])], "Studio North")
\`\`\`

Neither of them says who pays for the photos. Shall I write a mail that asks both?`,
      ]);
      await page.waitForSelector('text=Shall I write a mail');
      await take('first-chat');

      // Drawings
      await newChat();
      await say('How did our website do this year?', [
        `It was a good year: almost twice as many people came as in 2025, and most of the growth began with the blog in May.

\`\`\`openui-lang
root = Figures([Figure("Visitors in 2026", "35,800", "+87 % on 2025"), Figure("Best month", "4,300", "December"), Figure("From search", "60 %", "21,400 visitors")])
\`\`\`

\`\`\`openui-lang
root = LineChart(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], [Series("2026", [1900, 2050, 2010, 2200, 2650, 3000, 2940, 3100, 3600, 3900, 4150, 4300]), Series("2025", [1400, 1450, 1500, 1480, 1550, 1600, 1520, 1580, 1700, 1750, 1800, 1850])], "", "Visitors a month")
\`\`\``,
      ]);
      await page.waitForSelector('text=Show numbers');
      await take('drawing');

      // A question with a form
      await newChat();
      await say('Write an offer for the new website of a client.', [
        `Gladly. I use your price list and the wording of your last offer. Three things only you know:

\`\`\`openui-lang
root = Form("Offer for a website", [Field("Client"), Field("Package", "choice", ["Small", "Standard", "With a shop"], "Standard"), Field("Valid until", "date"), Field("What matters most to them?", "long")])
\`\`\``,
      ]);
      await page.waitForSelector('.drawing-fields');
      await page.getByLabel('Client', { exact: true }).fill('Nour Studio');
      await page.getByLabel('Valid until').fill('2027-01-29');
      await take('asking');

      // Flows
      await newChat();
      await say(
        'Every weekday at 8, look at the status page of our host and tell me when something is wrong.',
        [
          use('propose_schedule', {
            kind: 'check',
            task: 'Look at the status page of our host (status.example.com). Tell me about outages in our region, and when they are over.',
            time: '08:00',
            days: [1, 2, 3, 4, 5],
          }),
          'I filled it in for you. Turn it on when it fits.',
        ],
      );
      await page.waitForSelector('.sched-card');
      await take('flow-card');
      await page
        .locator('.sched-card')
        .getByRole('button', { name: 'Turn on' })
        .click();
      await page.waitForSelector('.sched-card-on');

      // A Dot changes its routine
      await api(`/dots/${scout.id}`, 'PUT', { manages: ['routines'] });
      const [routine] = (await api('/state')).tasks;
      next.push(
        use('change_routine', {
          action: 'change',
          id: routine.id,
          task: 'Look at the status page of our host (status.example.com). Tell me about outages in all regions, and when they are over.',
          time: '07:30',
        }),
        { job: 'Here is the change. It counts when you approve it.' },
      );
      await page
        .locator('textarea')
        .last()
        .fill('Do that at 7:30, and tell me about every region.');
      await page.keyboard.press('Enter');
      await page.waitForSelector('text=It counts when');
      await page.getByText('Needs your approval').scrollIntoViewIfNeeded();
      await take('routine-change');
      // Out of the way for the pictures below.
      await page.getByRole('button', { name: 'Deny' }).click();
      await page.waitForSelector('text=Done.');
      // Long enough that the answer counts as read.
      await wait(2500);

      // A Dot makes another Dot
      await api(`/dots/${scout.id}`, 'PUT', {
        manages: ['dots', 'connectors'],
      });
      await newChat();
      await say('Make me a Dot that reads the press for our studio.', [
        use('change_dot', {
          action: 'create',
          name: 'Press reader',
          role: 'You read the press for a small design studio. Every morning you pick at most five pieces that matter to us: new tenders, prizes, and what other studios do. For each you write two sentences and give the link. You leave out rumours and advertising.',
        }),
        { job: 'I wrote a role for it. It starts when you approve.' },
      ]);
      await page.waitForSelector('text=It starts when');
      await page.getByText('Needs your approval').scrollIntoViewIfNeeded();
      await take('dot-card');
      await page.getByRole('button', { name: 'Deny' }).click();
      await page.waitForSelector('text=Done.');
      await wait(2500);

      // A Dot sets up a whole team
      await newChat();
      await say('Set up a team for my newsletter.', [
        use('set_up_dots', {
          dots: [
            {
              name: 'Editor',
              role: 'You plan our newsletter: one topic an issue, three short parts, and a clear ending.',
              does: 'Plans each issue',
            },
            {
              name: 'Press reader',
              role: 'You find the news that matters to a small design studio, and give the link.',
              does: 'Finds the news',
              routine: {
                kind: 'repeat',
                task: 'Pick at most five pieces of the last week for the newsletter.',
                time: '08:00',
                days: [1],
              },
            },
          ],
          team: { name: 'Newsletter', lead: 'Editor' },
        }),
        { job: 'This is the team. Untick what you do not want.' },
      ]);
      await page.waitForSelector('text=This is the team');
      await page.getByText('Needs your approval').scrollIntoViewIfNeeded();
      await take('set-up-card');
      await page.getByRole('button', { name: 'Deny' }).click();
      await page.waitForSelector('text=Done.');
      await wait(2500);

      // A Dot adds a connector
      await newChat();
      await say('Connect my Linear and tell me what is due this week.', [
        use('add_connector', { preset: 'linear' }),
        {
          job: 'Linear signs in with your browser. Have a look and approve it.',
        },
      ]);
      await page.waitForSelector('text=Have a look');
      await page.getByText('Needs your approval').scrollIntoViewIfNeeded();
      await take('connector-card');
      await page.getByRole('button', { name: 'Deny' }).click();
      await page.waitForSelector('text=Done.');
      await wait(2500);

      // Approvals and the Inbox
      await newChat();
      await say('Tell anna@example.com that Thursday at ten works.', [
        use('mcp__mail__send_email', {
          to: 'anna@example.com',
          subject: 'Thursday',
          body: 'Hi Anna,\n\nThursday at ten works for me. See you then.',
        }),
        { job: 'The mail to Anna is ready. It goes out when you approve it.' },
      ]);
      await page.waitForSelector('text=It goes out when');
      await page.getByText('Needs your approval').scrollIntoViewIfNeeded();
      await take('approval');
      await api('/reminders', 'POST', {
        text: 'Send the quote to Anna',
        at: Date.now() + 1500,
      }).catch((error) => console.error(String(error)));
      await wait(4000);
      await open('#/inbox');
      await take('inbox');

      // Teams
      await open('');
      await page.getByRole('button', { name: 'Create team' }).first().click();
      await take('team');
    },
  );
} finally {
  model.close();
  mail.close();
  model.closeAllConnections();
  mail.closeAllConnections();
}
