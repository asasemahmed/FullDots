// Whether an address that somebody else gave, such as an entry of the MCP registry, can be a server on the internet.
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** True for loopback, private, link-local, shared (CGNAT) and unspecified addresses, and names that stay inside a network. */
export function isPrivateHost(hostname: string): boolean {
  // A name can end with a dot and still be the same name.
  const host = hostname.replace(/^\[|\]$|\.+$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (/\.(local|internal)$/.test(host)) return true;
  if (host.includes(':')) {
    // IPv6: unspecified, loopback, unique-local (fc00::/7), link-local (fe80::/10),
    // and every IPv4-mapped form (::ffff:...), which can hide a private IPv4 address.
    return (
      host === '::' ||
      host === '::1' ||
      host.startsWith('::') ||
      /^f[cd]/.test(host) ||
      /^fe[89ab]/.test(host)
    );
  }
  const v4 = IPV4.exec(host);
  if (!v4) return !host.includes('.'); // a single-label name only resolves on a local network
  const a = Number(v4[1]);
  const b = Number(v4[2]);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Why a hosted address cannot be added, or undefined when it can.
 * Checks the address as written; it does not look up where a name points.
 */
export function hostedAddressProblem(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'it is not a valid address';
  }
  if (parsed.protocol !== 'https:')
    return 'only https addresses can be added from here';
  if (isPrivateHost(parsed.hostname))
    return 'it points at this machine or a private network';
  return undefined;
}
