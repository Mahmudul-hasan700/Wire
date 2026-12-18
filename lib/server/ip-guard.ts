import dns from "node:dns/promises";
import net from "node:net";

const blocked = new net.BlockList();
const V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
const V6: [string, number][] = [
  ["::", 128],
  ["::1", 128],
  ["100::", 64],
  ["2001::", 32], // Teredo
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
];
V4.forEach(([a, p]) => blocked.addSubnet(a, p, "ipv4"));
V6.forEach(([a, p]) => blocked.addSubnet(a, p, "ipv6"));

/** Parses an IPv6 literal into 16 bytes (handles "::" and trailing dotted IPv4). */
export function parseIPv6(ip: string): number[] | null {
  let addr = ip.replace(/^\[|\]$/g, "");
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);
  let tail: number[] = [];
  const dotted = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const parts = dotted[1].split(".").map(Number);
    if (parts.some((n) => n > 255)) return null;
    tail = parts;
    addr = addr.slice(0, -dotted[1].length) + "0:0";
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [
    ...head,
    ...Array(halves.length === 2 ? missing : 0).fill("0"),
    ...rest,
  ];
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push(n >> 8, n & 0xff);
  }
  if (tail.length) bytes.splice(12, 4, ...tail);
  return bytes;
}

function embeddedV4(bytes: number[]): string | null {
  const zeros = (from: number, to: number) =>
    bytes.slice(from, to).every((b) => b === 0);
  const v4 = (i: number) => bytes.slice(i, i + 4).join(".");
  // IPv4-mapped ::ffff:a.b.c.d and deprecated IPv4-compatible ::a.b.c.d
  if (zeros(0, 10) && bytes[10] === 0xff && bytes[11] === 0xff) return v4(12);
  if (zeros(0, 12)) return v4(12);
  // NAT64 64:ff9b::/96
  if (
    bytes[0] === 0 &&
    bytes[1] === 0x64 &&
    bytes[2] === 0xff &&
    bytes[3] === 0x9b &&
    zeros(4, 12)
  )
    return v4(12);
  // 6to4 2002::/16
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return v4(2);
  return null;
}

/** True for any address that is not a normal, publicly routable unicast address. */
export function isDisallowedIp(ip: string): boolean {
  const family = net.isIP(ip.replace(/^\[|\]$/g, ""));
  const clean = ip.replace(/^\[|\]$/g, "");
  if (family === 4) return blocked.check(clean, "ipv4");
  if (family === 6) {
    const bytes = parseIPv6(clean);
    if (!bytes) return true;
    const inner = embeddedV4(bytes);
    if (inner && isDisallowedIp(inner)) return true;
    return blocked.check(clean, "ipv6");
  }
  return true;
}

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

const BLOCKED_SUFFIXES = [
  ".local",
  ".localhost",
  ".internal",
  ".lan",
  ".home.arpa",
];

/**
 * Resolves a hostname and rejects it if ANY resulting address is non-public.
 * The caller must connect to the returned addresses (not re-resolve), which
 * closes the DNS-rebinding window between check and use.
 */
export async function resolvePublicAddresses(
  hostname: string,
): Promise<ResolvedAddress[]> {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const literal = net.isIP(host);
  if (literal) {
    if (isDisallowedIp(host)) throw new BlockedHostError(hostname);
    return [{ address: host, family: literal as 4 | 6 }];
  }
  if (host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s)))
    throw new BlockedHostError(hostname);
  const results = await dns.lookup(host, { all: true, verbatim: true });
  if (results.length === 0)
    throw new Error(`Could not resolve host "${hostname}".`);
  if (results.some((r) => isDisallowedIp(r.address)))
    throw new BlockedHostError(hostname);
  return results.map((r) => ({
    address: r.address,
    family: r.family as 4 | 6,
  }));
}

/** Local mode: resolve without any restrictions. */
export async function resolveAnyAddresses(
  hostname: string,
): Promise<ResolvedAddress[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const literal = net.isIP(host);
  if (literal) return [{ address: host, family: literal as 4 | 6 }];
  const results = await dns.lookup(host, { all: true, verbatim: true });
  if (results.length === 0)
    throw new Error(`Could not resolve host "${hostname}".`);
  return results.map((r) => ({
    address: r.address,
    family: r.family as 4 | 6,
  }));
}

export class BlockedHostError extends Error {
  constructor(host: string) {
    super(
      `Requests to "${host}" are blocked: private, loopback and link-local addresses are not allowed. ` +
        `Run Wire in local mode (WIRE_LOCAL_MODE=1) to call services on your own machine.`,
    );
    this.name = "BlockedHostError";
  }
}
