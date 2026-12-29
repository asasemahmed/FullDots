// How a server on the internet becomes a connector: one of the services FullDots knows, or an address. A Dot
// and the owner's choice on a card both go through here.
import {
  connectorPresets,
  type ConnectorPreset,
} from '../../shared/connector-presets.js';
import type { ConnectKey, SignIn } from '../../shared/connect.js';
import type {
  Connector,
  ConnectorAuth,
  ConnectorConfig,
} from '../../shared/types.js';

const AUTH: Record<SignIn, ConnectorAuth> = {
  browser: 'oauth',
  key: 'token',
  none: 'none',
};
export const SIGN_IN: Record<ConnectorAuth, SignIn> = {
  oauth: 'browser',
  token: 'key',
  none: 'none',
};

/** Services FullDots knows that need no program on this machine. */
export const services = connectorPresets.filter(
  ({ transport }) => transport === 'http',
);

export const addressOf = (url: string | null | undefined) => {
  try {
    const { origin, pathname, search } = new URL(url ?? '');
    return origin + pathname.replace(/\/+$/, '') + search;
  } catch {
    return '';
  }
};
export const serviceAt = (url: string): ConnectorPreset | undefined =>
  services.find((preset) => addressOf(preset.url) === addressOf(url));
/** What the owner has at an address. Of two, such as for two accounts, one that is turned on. */
export function connectorAt(
  all: readonly Connector[],
  url: string | null | undefined,
): Connector | undefined {
  const there = all.filter(
    (item) => item.url && addressOf(item.url) === addressOf(url),
  );
  return there.find(({ enabled }) => enabled) ?? there[0];
}

/**
 * Each server has a variable of its own, so that a key in `.env` never goes to another one. The host comes
 * last: a header in front of it can only spell a name below the same host.
 */
const variableFor = (url: string, header: string) =>
  [
    'KEY',
    ...(/^authorization$/i.test(header) ? [] : [header]),
    new URL(url).host,
  ]
    .join('.')
    .replace(/-/g, '__')
    .replace(/[^A-Za-z0-9_]/g, '_')
    .toUpperCase();

/** What the owner pastes for this server, if it takes a key. */
function keyOf(
  url: string,
  known: ConnectorPreset | undefined,
  keyHeader = 'Authorization',
): ConnectKey {
  const token = known?.tokenEnv;
  const header = token?.header ?? keyHeader;
  const page = token?.keysUrl ?? known?.docsUrl;
  return {
    header,
    variable: token?.name ?? variableFor(url, header),
    label: token?.label ?? 'Key or token',
    ...(page ? { page } : {}),
    ...(token?.hint ? { hint: token.hint } : {}),
  };
}

/** The settings of a new connector, and the key it takes when `signIn` is 'key'. */
export function hostedConnector({
  name,
  url,
  known,
  signIn = known ? SIGN_IN[known.auth] : 'none',
  keyHeader,
}: {
  name: string;
  url: string;
  known?: ConnectorPreset;
  signIn?: SignIn;
  keyHeader?: string;
}): { config: ConnectorConfig; signIn: SignIn; key: ConnectKey } {
  const key = keyOf(url, known, keyHeader);
  return {
    signIn,
    key,
    config: {
      name,
      transport: 'http',
      url,
      auth: AUTH[signIn],
      ...(signIn === 'key' && {
        headers: { [key.header]: { env: key.variable } },
      }),
      ...(known && { presetId: known.id }),
    },
  };
}

/** A name for a server that the owner only gave the address of: "shop" for https://mcp.shop.example/mcp. */
export function nameAt(url: string, taken: readonly string[]): string {
  const { hostname } = new URL(url);
  const isNumber = /^[\d.]+$|:/.test(hostname);
  const [first = '', second] = hostname.split('.');
  const word =
    second && /^(mcp|api|www|app|server)$/i.test(first) ? second : first;
  const base =
    (isNumber ? '' : word)
      .replace(/[^A-Za-z0-9 _-]/g, '')
      .replace(/^[^A-Za-z0-9]+/, '')
      .slice(0, 34) || 'My server';
  const used = new Set(taken.map((name) => name.toLowerCase()));
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  return name;
}

/** What the owner can paste for a connector. Undefined for a service that only has a sign-in. */
export function connectKey(
  { url, headers, presetId }: Pick<Connector, 'url' | 'headers' | 'presetId'>,
  missing: readonly string[] = [],
): ConnectKey | undefined {
  if (!url) return undefined;
  const known = connectorPresets.find(({ id }) => id === presetId);
  const used = Object.entries(headers ?? {}).flatMap(([header, value]) =>
    'env' in value ? [{ header, variable: value.env }] : [],
  );
  const own =
    used.find(({ variable }) => missing.includes(variable)) ?? used[0];
  if (!own && known && !known.tokenEnv) return undefined;
  return { ...keyOf(url, known), ...own };
}

export const hostOf = (url: string | null | undefined): string => {
  try {
    return new URL(url ?? '').host;
  } catch {
    return '';
  }
};
