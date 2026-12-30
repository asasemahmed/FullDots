// The logos of the services behind connectors.
import {
  BookOpen,
  FolderOpen,
  Globe,
  HeartPulse,
  Terminal,
} from 'lucide-react';
import { BrandLogo, glyph, logo, type BrandMark } from './brands/BrandLogo';

/** Keyed by preset id, and by the words a custom connector's name or URL often contains. */
const MARKS: Record<string, BrandMark> = {
  github: logo('github'),
  githubcopilot: logo('github'),
  notion: logo('notion'),
  gmail: logo('gmail'),
  'google-drive': logo('google-drive'),
  googledrive: logo('google-drive'),
  'google-calendar': logo('google-calendar'),
  googlecalendar: logo('google-calendar'),
  linear: logo('linear'),
  sentry: logo('sentry'),
  atlassian: logo('atlassian'),
  jira: logo('jira'),
  confluence: logo('confluence'),
  asana: logo('asana'),
  stripe: logo('stripe'),
  figma: logo('figma'),
  cloudflare: logo('cloudflare'),
  huggingface: logo('huggingface'),
  'hugging-face': logo('huggingface'),
  box: logo('box'),
  webflow: logo('webflow'),
  vercel: logo('vercel'),
  supabase: logo('supabase'),
  neon: logo('neon'),
  zapier: logo('zapier'),
  paypal: logo('paypal'),
  intercom: logo('intercom'),
  airtable: logo('airtable'),
  prisma: logo('prisma'),
  netlify: logo('netlify'),
  wix: logo('wix'),
  monday: logo('monday'),
  context7: logo('context7'),
  exa: logo('exa'),
  slack: logo('slack'),
  deepwiki: glyph(BookOpen),
  'health-vietnam': glyph(HeartPulse),
  healthvietnam: glyph(HeartPulse),
  filesystem: glyph(FolderOpen),
  fetch: glyph(Globe),
};

/** A server of your own: the logo of the protocol it speaks, or a terminal for a local program. */
export const CUSTOM_MARK = logo('mcp');
export const PROGRAM_MARK = glyph(Terminal);

/** "Google Drive" and "https://mcp.exa.ai/mcp" as words: "-google-drive-", "-https-mcp-exa-ai-mcp-". */
const words = (text: string) =>
  `-${text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')}-`;

/**
 * The mark for a preset id, else the first known service in the connector's name or URL. Whole words
 * only: "dropbox" is not Box, and "example.com" is not Exa.
 */
export function connectorMark(
  presetId?: string | null,
  name?: string,
  url?: string | null,
  transport?: 'http' | 'stdio',
): BrandMark {
  if (presetId && MARKS[presetId]) return MARKS[presetId];
  const text = words(`${name ?? ''} ${url ?? ''}`);
  for (const [key, mark] of Object.entries(MARKS))
    if (text.includes(`-${key}-`)) return mark;
  return transport === 'stdio' ? PROGRAM_MARK : CUSTOM_MARK;
}

export function ConnectorLogo({
  presetId,
  name,
  url,
  transport,
  size,
}: {
  presetId?: string | null;
  name?: string;
  url?: string | null;
  transport?: 'http' | 'stdio';
  size?: number;
}) {
  return (
    <BrandLogo
      mark={connectorMark(presetId, name, url, transport)}
      size={size}
      className="connector-logo"
    />
  );
}
