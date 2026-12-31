#!/usr/bin/env node
// The seal of Furgaris.html: its Content-Security-Policy names the SHA-256 of
// the one inline <script> (script-src) and of each <style> element (style-src,
// which allows no 'unsafe-inline': audit #17). After any change to them the
// browser refuses what does not match: with an old script hash the app says
// "Furgaris did not start", with an old style hash the page has no styles.
// tools/build.mjs seals every page it builds. For a page edited by hand:
//
//   npm run seal          (node tools/seal.mjs Furgaris.html)
//   npm run seal:check    (… --check: writes nothing, exit 1 when it is old)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Of the text between the tags as the browser hashes it: UTF-8, and every line
// ending a LF, as the HTML parser makes it.
export const cspHash = text => createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('base64');

const SCRIPT_PIN = /(script-src\s+'self'\s+)'sha256-([A-Za-z0-9+/=]+)'/g;
const STYLE_SRC = /(style-src\s+'self')([^;]*);/g;
const STYLE_PIN = /'sha256-([A-Za-z0-9+/=]+)'/g;

// The hashes the page needs: { script, styles }.
function hashesOf(html) {
  // The first <script> tag is the only one: later ones are inside its code.
  const start = html.indexOf('<script>'), end = html.indexOf('</script>', start);
  if (start < 0 || end < 0) throw new Error('no <script> element');
  // The <style> elements stand before it. A comment there may name "<style>";
  // inside a style, "<!--" is no comment.
  const styles = [...html.slice(0, start).matchAll(/<!--[\s\S]*?-->|<style[^>]*>([\s\S]*?)<\/style>/g)].filter(m => m[1] !== undefined).map(m => cspHash(m[1]));
  return { script: cspHash(html.slice(start + '<script>'.length, end)), styles };
}

// The page with its hashes in the policy, and those it had before. Throws when
// the policy is not the one this expects.
export function sealPage(html) {
  const scripts = [...html.matchAll(SCRIPT_PIN)], styles = [...html.matchAll(STYLE_SRC)];
  if (scripts.length !== 1) throw new Error('expected one script-src with a sha256, found ' + scripts.length);
  if (styles.length !== 1) throw new Error('expected one style-src, found ' + styles.length);
  const other = styles[0][2].replace(STYLE_PIN, '').trim();
  if (other) throw new Error("style-src may hold only 'self' and sha256 hashes; it has: " + other);
  const is = hashesOf(html), was = { script: scripts[0][2], styles: [...styles[0][2].matchAll(STYLE_PIN)].map(m => m[1]) };
  const sealed = html.replace(SCRIPT_PIN, (_, before) => before + "'sha256-" + is.script + "'")
    .replace(STYLE_SRC, (_, before) => before + is.styles.map(h => " 'sha256-" + h + "'").join('') + ';');
  return { html: sealed, is, was, valid: JSON.stringify(is) === JSON.stringify(was) };
}

function main(args) {
  const files = args.filter(a => a !== '--check');
  if (files.length !== 1) { console.error('seal: name one file, e.g. node tools/seal.mjs [--check] Furgaris.html'); return 2; }
  let r;
  try { r = sealPage(readFileSync(files[0], 'utf8')); } catch (e) { console.error('seal: ' + files[0] + ': ' + e.message); return 2; }
  const now = 'script sha256-' + r.is.script + ', ' + r.is.styles.length + ' style blocks';
  if (r.valid) { console.log('seal: ' + files[0] + ' is valid (' + now + ')'); return 0; }
  if (args.includes('--check')) { console.error('seal: ' + files[0] + ' is NOT valid: the page has changed since it was sealed (needs ' + now + ')'); return 1; }
  writeFileSync(files[0], r.html);
  console.log('seal: ' + files[0] + ' sealed again (' + now + ')');
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
