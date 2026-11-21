// Whether an IP address is on the public internet, for the server-side request forgery guard on
// Client ID Metadata Document fetches (`src/auth/devServer.ts`). This server runs inside a
// corporate network, so a client-supplied URL must never reach loopback, private, link-local,
// carrier-grade NAT, unique-local or other special-purpose addresses. Anything that doesn't parse
// as an address is not public.
import { isIP } from 'node:net'

/** IPv4 ranges that are not public: [first address, prefix length]. */
const V4_NOT_PUBLIC: [string, number][] = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (cloud metadata services live here)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, and broadcast
]

const v4Number = (a: string) => a.split('.').reduce((n, octet) => n * 256 + Number(octet), 0)

function publicV4(a: string): boolean {
  const n = v4Number(a)
  return !V4_NOT_PUBLIC.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(v4Number(base) / 2 ** (32 - bits)))
}

/** The eight 16-bit groups of a valid IPv6 address, with any dotted IPv4 tail turned into two groups. */
function v6Groups(a: string): number[] {
  let s = a.toLowerCase()
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s)
  if (tail) {
    const [b0, b1, b2, b3] = tail.slice(1).map(Number)
    s = `${s.slice(0, tail.index)}${(b0 * 256 + b1).toString(16)}:${(b2 * 256 + b3).toString(16)}`
  }
  const [head, rest] = s.split('::')
  const h = head ? head.split(':') : []
  const r = rest === undefined ? [] : rest ? rest.split(':') : []
  const fill = rest === undefined ? [] : Array<string>(8 - h.length - r.length).fill('0')
  return [...h, ...fill, ...r].map((g) => parseInt(g, 16))
}

function publicV6(a: string): boolean {
  const g = v6Groups(a)
  const embeddedV4 = () => `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0)
  // IPv4-mapped (::ffff:0:0/96) and the well-known NAT64 prefix (64:ff9b::/96) reach the IPv4 address inside.
  if (zeros(0, 5) && g[5] === 0xffff) return publicV4(embeddedV4())
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return publicV4(embeddedV4())
  // Only global unicast (2000::/3) is public. That leaves out ::/96 (unspecified, loopback,
  // IPv4-compatible), link-local fe80::/10, unique-local fc00::/7, multicast ff00::/8 and the rest.
  if ((g[0] & 0xe000) !== 0x2000) return false
  if (g[0] === 0x2001 && g[1] < 0x200) return false // 2001::/23 protocol assignments, Teredo among them
  if (g[0] === 0x2001 && g[1] === 0xdb8) return false // documentation
  if (g[0] === 0x2002) return false // 6to4, which carries an IPv4 address
  if (g[0] === 0x3fff && g[1] < 0x1000) return false // documentation (3fff::/20)
  return true
}

/** True only for an IPv4 or IPv6 address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const a = address.replace(/^\[|\]$/g, '').replace(/%.*$/, '') // URL brackets, IPv6 zone
  const family = isIP(a)
  return family === 4 ? publicV4(a) : family === 6 ? publicV6(a) : false
}
