#!/usr/bin/env python3
"""Re-seal Furgaris.html after its script or styles have been edited.

The page's Content-Security-Policy pins the SHA-256 of its one inline
<script> element ('sha256-...' in script-src) and of each of its <style>
elements (style-src, which allows no 'unsafe-inline': audit #17). Any change
to the script or a style block changes its hash, and the browser then
refuses it: a stale script pin makes the app show "Furgaris did not start",
a stale style pin leaves the page unstyled. This tool recomputes the hashes
and writes them into the policy.

    python tools/csp-hash.py Furgaris.html          re-seal in place
    python tools/csp-hash.py --check Furgaris.html  only check; exit 1 if stale

Each hash covers the characters between the opening and closing tag exactly
as the browser hashes them: UTF-8, with Windows (CRLF) and old Mac (CR) line
endings turned into LF first, as the HTML parser does. The file itself is
written back with its line endings unchanged.

The style blocks are the <style> elements in the markup before the script.
style-src may hold only 'self' and these hashes; anything else there
('unsafe-inline' coming back, say) is refused.
"""
import base64
import hashlib
import re
import sys

SCRIPT_OPEN = '<script>'
SCRIPT_CLOSE = '</script>'
PIN = re.compile(r"(script-src\s+'self'\s+)'sha256-([A-Za-z0-9+/=]+)'")
STYLE_SRC = re.compile(r"(style-src\s+'self')([^;]*);")
HASH_TOKEN = re.compile(r"'sha256-([A-Za-z0-9+/=]+)'")


def sha256_b64(body):
    body = body.replace('\r\n', '\n').replace('\r', '\n')
    return base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode('ascii')


def script_start(html):
    # The one real script element is the first <script> tag; later
    # "<script" text lives inside JavaScript strings, never as a tag.
    return html.index(SCRIPT_OPEN)


def script_hash(html):
    start = script_start(html) + len(SCRIPT_OPEN)
    end = html.index(SCRIPT_CLOSE, start)
    return sha256_b64(html[start:end])


def style_hashes(html):
    # Walk the markup before the script: skip HTML comments (they may
    # mention "<style>"), hash the text of each <style> element. Its text is
    # raw: a "<!--" inside it is CSS, not a comment.
    markup = html[:script_start(html)]
    hashes, i = [], 0
    while True:
        c = markup.find('<!--', i)
        s = markup.find('<style', i)
        if s < 0:
            return hashes
        if 0 <= c < s:
            i = markup.index('-->', c) + 3
            continue
        open_end = markup.index('>', s) + 1
        close = markup.index('</style>', open_end)
        hashes.append(sha256_b64(markup[open_end:close]))
        i = close + len('</style>')


def main(argv):
    check_only = '--check' in argv
    paths = [a for a in argv if a != '--check']
    if len(paths) != 1:
        print(__doc__.strip())
        return 2
    path = paths[0]
    with open(path, encoding='utf-8', newline='') as f:
        html = f.read()

    pins = PIN.findall(html)
    if len(pins) != 1:
        print(f'{path}: expected exactly one script-src sha256 pin, found {len(pins)}')
        return 2
    directives = STYLE_SRC.findall(html)
    if len(directives) != 1:
        print(f'{path}: expected exactly one style-src directive, found {len(directives)}')
        return 2
    tokens = directives[0][1]
    if HASH_TOKEN.sub('', tokens).strip():
        print(f"{path}: style-src may hold only 'self' and sha256 hashes; it has: {tokens.strip()}")
        return 2

    current = (pins[0][1], HASH_TOKEN.findall(tokens))
    actual = (script_hash(html), style_hashes(html))
    if current == actual:
        print(f'{path}: seal is valid (script sha256-{actual[0]}, {len(actual[1])} style blocks)')
        return 0
    if check_only:
        print(f'{path}: seal is STALE')
        if current[0] != actual[0]:
            print(f'  script pinned: sha256-{current[0]}\n  script actual: sha256-{actual[0]}')
        if current[1] != actual[1]:
            print(f'  styles pinned: {len(current[1])}, of which still right: {len(set(current[1]) & set(actual[1]))}; actual: {len(actual[1])}')
        return 1

    html = PIN.sub(lambda m: f"{m.group(1)}'sha256-{actual[0]}'", html, count=1)
    html = STYLE_SRC.sub(lambda m: m.group(1) + ''.join(f" 'sha256-{h}'" for h in actual[1]) + ';', html, count=1)
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print(f'{path}: re-sealed\n  script: sha256-{current[0]} -> sha256-{actual[0]}\n  styles: {len(current[1])} pinned -> {len(actual[1])} pinned')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
