'use strict';
// Which URLs and addresses the page fetcher (electron/fetcher.js) may reach.
// Pure functions, unit-tested (tests/unit/net-guard.test.mjs).
//
// The fetcher reads pages the analyst names, and pages those redirect to.
// A watched URL from a shared case file, or a redirect planted by a target
// site, must not make it read this computer or the local network: a router's
// admin page, a cloud metadata service, a local AI server, a NAS (SSRF).
// So only http(s) URLs without credentials, to public addresses, pass.
const net = require('net');

const IPV4_BLOCKED = [
  ['0.0.0.0', 8],        // "this network"
  ['10.0.0.0', 8],       // private
  ['100.64.0.0', 10],    // carrier-grade NAT
  ['127.0.0.0', 8],      // loopback
  ['169.254.0.0', 16],   // link-local (cloud metadata lives at 169.254.169.254)
  ['172.16.0.0', 12],    // private
  ['192.0.0.0', 24],     // IETF protocol assignments
  ['192.0.2.0', 24],     // documentation
  ['192.88.99.0', 24],   // 6to4 relay anycast
  ['192.168.0.0', 16],   // private
  ['198.18.0.0', 15],    // benchmarking
  ['198.51.100.0', 24],  // documentation
  ['203.0.113.0', 24],   // documentation
  ['224.0.0.0', 4],      // multicast
  ['240.0.0.0', 4],      // reserved, broadcast
];
const v4int = a => a.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const BLOCKS4 = IPV4_BLOCKED.map(([base, bits]) => ({ base: v4int(base), mask: bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0 }));

function ipv4Kind(a) {
  const n = v4int(a);
  if (((n & 0xff000000) >>> 0) === v4int('127.0.0.0')) return 'loopback';
  return BLOCKS4.some(b => ((n & b.mask) >>> 0) === b.base) ? 'blocked' : 'public';
}

// IPv6 text → 8 sixteen-bit groups, or null. Handles "::" and an IPv4 tail.
function ipv6Groups(a) {
  let s = String(a).toLowerCase();
  if (s.includes('%')) return null;                       // zone ids: link-local by nature
  const v4 = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    if (!net.isIPv4(v4[2])) return null;
    const n = v4int(v4[2]);
    s = v4[1] + ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  if (parts.length !== 8 || parts.some(p => !/^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map(p => parseInt(p, 16));
}
const embedded4 = (g, i) => [g[i] >> 8, g[i] & 255, g[i + 1] >> 8, g[i + 1] & 255].join('.');

function ipv6Kind(a) {
  const g = ipv6Groups(a);
  if (!g) return 'blocked';
  const zeroUpTo = n => g.slice(0, n).every(x => x === 0);
  if (zeroUpTo(7) && g[7] === 1) return 'loopback';                                  // ::1
  if (zeroUpTo(8)) return 'blocked';                                                  // ::
  if (zeroUpTo(5) && g[5] === 0xffff) return ipv4Kind(embedded4(g, 6));               // ::ffff:a.b.c.d
  if (zeroUpTo(6)) return 'blocked';                                                  // ::a.b.c.d (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0)) return ipv4Kind(embedded4(g, 6));   // NAT64
  if (g[0] === 0x2002) return ipv4Kind(embedded4(g, 1));                              // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return 'blocked';                                // Teredo
  if (g[0] === 0x2001 && g[1] === 0x0db8) return 'blocked';                           // documentation
  if (g[0] === 0x0100 && g.slice(1, 4).every(x => x === 0)) return 'blocked';         // discard
  if ((g[0] & 0xfe00) === 0xfc00) return 'blocked';                                   // unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return 'blocked';     // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return 'blocked';                                   // multicast
  return 'public';
}

// 'public' | 'loopback' | 'blocked' for an IP address in text form.
function addressKind(addr) {
  const a = String(addr || '').replace(/^\[|\]$/g, '');
  if (net.isIPv4(a)) return ipv4Kind(a);
  if (net.isIPv6(a)) return ipv6Kind(a);
  return 'blocked';
}
// allowLoopback: the test harness's local server only (unpackaged runs).
function addressAllowed(addr, { allowLoopback = false } = {}) {
  const k = addressKind(addr);
  return k === 'public' || (k === 'loopback' && allowLoopback);
}

// { ok: true, url, hostname, ip } (ip set when the host is an address
// literal) or { ok: false, code }.
function checkTargetUrl(raw, { allowLoopback = false } = {}) {
  if (typeof raw !== 'string' || !raw || raw.length > 4096) return { ok: false, code: 'bad-url' };
  let u;
  try { u = new URL(raw); } catch (_) { return { ok: false, code: 'bad-url' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, code: 'bad-url' };
  if (u.username || u.password) return { ok: false, code: 'bad-url' };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host) return { ok: false, code: 'bad-url' };
  if (net.isIP(host)) {
    return addressAllowed(host, { allowLoopback }) ? { ok: true, url: u.href, hostname: host, ip: host } : { ok: false, code: 'blocked-address' };
  }
  const lower = host.toLowerCase().replace(/\.$/, '');
  if (lower === 'localhost' || lower.endsWith('.localhost')) {
    return allowLoopback ? { ok: true, url: u.href, hostname: host, ip: null } : { ok: false, code: 'blocked-address' };
  }
  return { ok: true, url: u.href, hostname: host, ip: null };
}

module.exports = { addressKind, addressAllowed, checkTargetUrl };
