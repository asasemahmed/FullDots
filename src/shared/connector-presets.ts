import type {
  ConnectorAuth,
  ConnectorTransport,
  ConnectorValue,
} from './types.js';

export type ConnectorPresetCategory = 'work' | 'dev' | 'data' | 'files' | 'web';

export interface ConnectorPreset {
  id: string;
  name: string;
  transport: ConnectorTransport;
  url?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, ConnectorValue>;
  env?: Record<string, ConnectorValue>;
  /** Process env variables the owner must set before the connector can connect. */
  requiredEnv: { name: string; label: string }[];
  docsUrl: string;
  /** `oauth`: browser authorization (no headers); `token`: headers reference env variables; `none`: no credentials. */
  auth: ConnectorAuth;
  /** One short sentence for the gallery card. */
  description: string;
  category: ConnectorPresetCategory;
  /**
   * The "use a token instead" alternative for an `oauth` preset: the process
   * env variable, the header it is sent in (default `Authorization`) and the
   * scheme that the server puts before a bare token (default `Bearer`).
   */
  tokenEnv?: {
    name: string;
    label: string;
    header?: string;
    scheme?: string;
    /** Where to create the token. Without it the page leads to `docsUrl`. */
    keysUrl?: string;
    /** One sentence on how to make it, or what to tick. */
    hint?: string;
  };
  /** Provider-specific caveat shown next to the authorization button. */
  authNote?: string;
  note?: string;
  /** True for presets that spawn a process on the server host. */
  requiresStdio?: boolean;
}

export const connectorPresets: ConnectorPreset[] = [
  {
    id: 'github',
    name: 'github',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    auth: 'token',
    description: 'Repositories, issues and pull requests',
    category: 'dev',
    headers: { Authorization: { env: 'GITHUB_TOKEN' } },
    requiredEnv: [
      { name: 'GITHUB_TOKEN', label: 'GitHub personal access token' },
    ],
    tokenEnv: {
      name: 'GITHUB_TOKEN',
      label: 'GitHub personal access token',
      keysUrl: 'https://github.com/settings/personal-access-tokens/new',
      hint: 'Choose the repositories, and read access for contents, issues and pull requests.',
    },
    docsUrl: 'https://github.com/github/github-mcp-server',
    note: 'A token that can only read is enough for Dots that only read.',
  },
  {
    id: 'paypal',
    name: 'paypal',
    transport: 'http',
    url: 'https://mcp.paypal.com/http',
    auth: 'token',
    description: 'Invoices, orders and payments',
    category: 'data',
    headers: { Authorization: { env: 'PAYPAL_ACCESS_TOKEN' } },
    requiredEnv: [
      { name: 'PAYPAL_ACCESS_TOKEN', label: 'PayPal access token' },
    ],
    tokenEnv: {
      name: 'PAYPAL_ACCESS_TOKEN',
      label: 'PayPal access token',
      keysUrl:
        'https://github.com/paypal/agent-toolkit/tree/main?tab=readme-ov-file#generating-an-access-token',
      hint: 'You make it from the client ID and secret of an app at PayPal, and it works for about 8 hours.',
    },
    docsUrl: 'https://developer.paypal.com/tools/mcp-server/',
    note: 'Use a client-credentials access token. For the sandbox, change the URL to https://mcp.sandbox.paypal.com/http.',
  },
  {
    id: 'notion',
    name: 'notion',
    transport: 'http',
    url: 'https://mcp.notion.com/mcp',
    auth: 'oauth',
    description: 'Pages, databases and comments',
    category: 'work',
    requiredEnv: [],
    docsUrl: 'https://developers.notion.com/docs/get-started-with-mcp',
  },
  {
    id: 'linear',
    name: 'linear',
    transport: 'http',
    url: 'https://mcp.linear.app/mcp',
    auth: 'oauth',
    description: 'Issues, projects and cycles',
    category: 'work',
    requiredEnv: [],
    tokenEnv: {
      name: 'LINEAR_API_KEY',
      label: 'Linear API key',
      keysUrl: 'https://linear.app/settings/account/security',
      hint: 'The permission Read is enough for Dots that only read.',
    },
    docsUrl: 'https://linear.app/docs/mcp',
    note: 'For a read-only connection, change the URL to https://mcp.linear.app/mcp/readonly.',
  },
  {
    id: 'atlassian',
    name: 'atlassian',
    transport: 'http',
    url: 'https://mcp.atlassian.com/v2/mcp',
    auth: 'oauth',
    description: 'Jira issues and Confluence pages',
    category: 'work',
    requiredEnv: [],
    docsUrl:
      'https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/',
  },
  {
    id: 'asana',
    name: 'asana',
    transport: 'http',
    url: 'https://mcp.asana.com/v2/mcp',
    auth: 'oauth',
    description: 'Tasks, projects and goals',
    category: 'work',
    requiredEnv: [],
    docsUrl:
      'https://developers.asana.com/docs/using-asanas-model-control-protocol-mcp-server',
  },
  {
    id: 'intercom',
    name: 'intercom',
    transport: 'http',
    url: 'https://mcp.intercom.com/mcp',
    auth: 'oauth',
    description: 'Conversations, contacts and help articles',
    category: 'work',
    requiredEnv: [],
    tokenEnv: {
      name: 'INTERCOM_ACCESS_TOKEN',
      label: 'Intercom access token',
      keysUrl: 'https://app.intercom.io/a/apps/_/developer-hub/app-packages',
      hint: 'Create an app there. Its token is under Configure, then Authentication.',
    },
    docsUrl: 'https://developers.intercom.com/docs/guides/mcp',
    authNote:
      'Intercom only allows localhost or 127.0.0.1 as the redirect address. Open FullDots at http://127.0.0.1 or http://localhost to authorize, or ask Intercom support to allow your address. EU workspaces use https://mcp.eu.intercom.com/mcp.',
  },
  {
    id: 'sentry',
    name: 'sentry',
    transport: 'http',
    url: 'https://mcp.sentry.dev/mcp',
    auth: 'oauth',
    description: 'Errors, issues and performance traces',
    category: 'dev',
    requiredEnv: [],
    tokenEnv: {
      name: 'SENTRY_ACCESS_TOKEN',
      label: 'Sentry user auth token',
      keysUrl: 'https://sentry.io/settings/account/api/auth-tokens/',
      hint: 'Sentry asks for read and write access to projects, teams and events, and read access to the organization.',
      scheme: 'Sentry-Bearer',
    },
    docsUrl: 'https://mcp.sentry.dev/',
  },
  {
    id: 'huggingface',
    name: 'huggingface',
    transport: 'http',
    url: 'https://huggingface.co/mcp',
    auth: 'oauth',
    description: 'Models, datasets and Spaces on the Hub',
    category: 'dev',
    requiredEnv: [],
    tokenEnv: {
      name: 'HF_TOKEN',
      label: 'Hugging Face access token',
      keysUrl: 'https://huggingface.co/settings/tokens',
      hint: 'The type Read is enough for Dots that only read.',
    },
    docsUrl: 'https://huggingface.co/docs/hub/en/hf-mcp-server',
    note: 'Some tools work without signing in.',
  },
  {
    id: 'cloudflare',
    name: 'cloudflare',
    transport: 'http',
    url: 'https://mcp.cloudflare.com/mcp',
    auth: 'oauth',
    description: 'Workers, DNS and the Cloudflare API',
    category: 'dev',
    requiredEnv: [],
    tokenEnv: {
      name: 'CLOUDFLARE_API_TOKEN',
      label: 'Cloudflare API token',
      keysUrl: 'https://dash.cloudflare.com/profile/api-tokens',
      hint: 'Choose only the permissions your Dots need.',
    },
    docsUrl:
      'https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/',
  },
  {
    id: 'cloudflare-docs',
    name: 'cloudflare-docs',
    transport: 'http',
    url: 'https://docs.mcp.cloudflare.com/mcp',
    auth: 'none',
    description: 'Search the Cloudflare documentation',
    category: 'web',
    requiredEnv: [],
    docsUrl:
      'https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/',
  },
  {
    id: 'supabase',
    name: 'supabase',
    transport: 'http',
    url: 'https://mcp.supabase.com/mcp',
    auth: 'oauth',
    description: 'Postgres databases, migrations and logs',
    category: 'data',
    requiredEnv: [],
    tokenEnv: {
      name: 'SUPABASE_ACCESS_TOKEN',
      label: 'Supabase personal access token',
      keysUrl: 'https://supabase.com/dashboard/account/tokens',
      hint: 'Choose only the project and the permissions your Dots need.',
    },
    docsUrl: 'https://supabase.com/docs/guides/getting-started/mcp',
    note: 'Append ?read_only=true to the URL to block writes.',
  },
  {
    id: 'neon',
    name: 'neon',
    transport: 'http',
    url: 'https://mcp.neon.tech/mcp',
    auth: 'oauth',
    description: 'Serverless Postgres projects and branches',
    category: 'data',
    requiredEnv: [],
    tokenEnv: {
      name: 'NEON_API_KEY',
      label: 'Neon API key',
      keysUrl: 'https://console.neon.tech',
      hint: 'There, open Account settings, then API keys.',
    },
    docsUrl: 'https://neon.com/docs/ai/neon-mcp-server',
  },
  {
    id: 'stripe',
    name: 'stripe',
    transport: 'http',
    url: 'https://mcp.stripe.com',
    auth: 'oauth',
    description: 'Customers, payments and subscriptions',
    category: 'data',
    requiredEnv: [],
    tokenEnv: {
      name: 'STRIPE_AGENT_API_KEY',
      label: 'Stripe restricted API key',
      keysUrl: 'https://dashboard.stripe.com/apikeys',
      hint: 'Choose only the permissions your Dots need.',
    },
    docsUrl: 'https://docs.stripe.com/mcp',
    note: 'Stripe asks for its own confirmation before write actions.',
  },
  {
    id: 'monday',
    name: 'monday',
    transport: 'http',
    url: 'https://mcp.monday.com/mcp',
    auth: 'oauth',
    description: 'Boards, items and updates',
    category: 'work',
    requiredEnv: [],
    tokenEnv: {
      name: 'MONDAY_API_TOKEN',
      label: 'monday.com personal API token',
      hint: 'In monday.com, click your picture, then Developers, then API token.',
    },
    docsUrl:
      'https://developer.monday.com/api-reference/docs/integrate-with-monday-mcp',
    authNote:
      'Your monday.com account admin may need to approve FullDots and its redirect address before you can connect.',
  },
  {
    id: 'airtable',
    name: 'airtable',
    transport: 'http',
    url: 'https://mcp.airtable.com/mcp',
    auth: 'oauth',
    description: 'Bases, tables and records',
    category: 'data',
    requiredEnv: [],
    docsUrl: 'https://airtable.com/developers/agents/mcp/getting-started',
    note: 'You choose which bases and workspaces to share while you authorize.',
  },
  {
    id: 'prisma',
    name: 'prisma',
    transport: 'http',
    url: 'https://mcp.prisma.io/mcp',
    auth: 'oauth',
    description: 'Prisma Postgres databases, schemas and backups',
    category: 'data',
    requiredEnv: [],
    docsUrl: 'https://www.prisma.io/docs/ai/tools/mcp-server',
  },
  {
    id: 'netlify',
    name: 'netlify',
    transport: 'http',
    url: 'https://mcp.netlify.com/mcp',
    auth: 'oauth',
    description: 'Projects, deploys and environment variables',
    category: 'dev',
    requiredEnv: [],
    docsUrl:
      'https://docs.netlify.com/build/build-with-ai/agent-setup-guides/agent-setup-overview/',
  },
  {
    id: 'webflow',
    name: 'webflow',
    transport: 'http',
    url: 'https://mcp.webflow.com/mcp',
    auth: 'oauth',
    description: 'Sites, pages and CMS collections',
    category: 'web',
    requiredEnv: [],
    docsUrl: 'https://developers.webflow.com/mcp/reference/how-it-works',
    note: 'Each authorization grants access to one Webflow workspace.',
  },
  {
    id: 'wix',
    name: 'wix',
    transport: 'http',
    url: 'https://mcp.wix.com/mcp',
    auth: 'oauth',
    description: 'Wix sites, site data and the Wix APIs',
    category: 'web',
    requiredEnv: [],
    docsUrl:
      'https://dev.wix.com/docs/sdk/articles/use-the-wix-mcp/about-the-wix-mcp',
  },
  {
    id: 'deepwiki',
    name: 'deepwiki',
    transport: 'http',
    url: 'https://mcp.deepwiki.com/mcp',
    auth: 'none',
    description: 'Ask questions about public GitHub repositories',
    category: 'dev',
    requiredEnv: [],
    docsUrl: 'https://docs.devin.ai/work-with-devin/deepwiki-mcp',
    note: 'Public repositories only. Private repositories need a Devin account and the Devin MCP server.',
  },
  {
    id: 'exa',
    name: 'exa',
    transport: 'http',
    url: 'https://mcp.exa.ai/mcp',
    auth: 'none',
    description: 'Search the web and fetch pages',
    category: 'web',
    requiredEnv: [],
    docsUrl: 'https://exa.ai/docs/get-started/exa-mcp',
    note: 'Works without a key at a free rate limit. To sign in with the browser instead, change the URL to https://mcp.exa.ai/mcp?login. An Exa API key goes in an `x-api-key` header.',
  },
  {
    id: 'context7',
    name: 'context7',
    transport: 'http',
    url: 'https://mcp.context7.com/mcp',
    auth: 'none',
    description: 'Current library docs and code examples',
    category: 'dev',
    requiredEnv: [],
    docsUrl: 'https://context7.com/docs/resources/all-clients',
    note: 'Works without an account at a lower rate limit. To sign in with the browser, change the URL to https://mcp.context7.com/mcp/oauth.',
  },
  {
    id: 'health-vietnam',
    name: 'health-vietnam',
    transport: 'http',
    url: 'https://healthvietnam.com/mcp',
    auth: 'none',
    description:
      'Health guides, calculators and a directory of clinics in Vietnam',
    category: 'data',
    requiredEnv: [],
    docsUrl: 'https://github.com/healthvietnam/healthvietnam.com',
    note: 'Run by healthvietnam.com, and not checked by FullDots. It gives general information, no medical advice. What a Dot asks goes to that site, so leave out names and health details of real people.',
  },
  {
    id: 'filesystem',
    name: 'filesystem',
    transport: 'stdio',
    auth: 'none',
    description: 'Read and write files in one directory',
    category: 'files',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem'],
    requiredEnv: [],
    docsUrl:
      'https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem',
    note: 'Add the directory to expose as the last argument. Access is scoped to that directory.',
    requiresStdio: true,
  },
  {
    id: 'fetch',
    name: 'fetch',
    transport: 'stdio',
    auth: 'none',
    description: 'Fetch web pages as text',
    category: 'web',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    requiredEnv: [],
    docsUrl:
      'https://github.com/modelcontextprotocol/servers/tree/main/src/fetch',
    requiresStdio: true,
  },
  {
    id: 'google-drive',
    name: 'google-drive',
    transport: 'stdio',
    auth: 'none',
    description: 'Search and read Google Drive files',
    category: 'files',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-gdrive'],
    env: {
      GDRIVE_CREDENTIALS_PATH: { literal: '~/.gdrive-server-credentials.json' },
    },
    requiredEnv: [],
    docsUrl:
      'https://github.com/modelcontextprotocol/servers-archived/tree/main/src/gdrive',
    note: 'Its makers no longer update this program. Run the server once to complete Google OAuth. The credentials file path is not a secret.',
    requiresStdio: true,
  },
  {
    id: 'gmail',
    name: 'gmail',
    transport: 'stdio',
    auth: 'none',
    description: 'Search and send Gmail messages',
    category: 'work',
    command: 'npx',
    args: ['-y', '@gongrzhe/server-gmail-autoauth-mcp'],
    env: {
      GMAIL_CREDENTIALS_PATH: { literal: '~/.gmail-mcp/credentials.json' },
    },
    requiredEnv: [],
    docsUrl: 'https://github.com/GongRzhe/Gmail-MCP-Server',
    note: 'Run `npx @gongrzhe/server-gmail-autoauth-mcp auth` once to complete Google OAuth.',
    requiresStdio: true,
  },
];

const PRETTY: Record<string, string> = {
  github: 'GitHub',
  paypal: 'PayPal',
  huggingface: 'Hugging Face',
  'google-drive': 'Google Drive',
  'google-calendar': 'Google Calendar',
  gmail: 'Gmail',
  monday: 'monday.com',
  deepwiki: 'DeepWiki',
  'cloudflare-docs': 'Cloudflare Docs',
  filesystem: 'Files',
  fetch: 'Web pages',
};

/** "github" -> "GitHub", "my-tool" -> "My Tool". */
export function prettyName(id: string): string {
  return (
    PRETTY[id] ??
    id
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((word) => word[0]!.toUpperCase() + word.slice(1))
      .join(' ')
  );
}

/** Presets show their friendly name; a connector keeps its own name unless it is the preset's default. */
export const connectorTitle = ({
  name,
  presetId,
}: {
  name: string;
  presetId: string | null;
}) => (name === presetId ? prettyName(name) : name);
