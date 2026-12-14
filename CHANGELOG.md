# Furgaris — Changelog

Every notable change, newest first. Entries say what changed and why, so the reasoning survives even when the code moves on.

This file is the only changelog. It is not part of the application file that is distributed.

Earlier releases were published as **BrowserSentinel** and **Cancerbero**. Older entries keep the names used at the time.

## v5.23.1 — Entity Canvas readable in the light theme; demo cases with relationships

*14 December 2026*

**Entity Canvas**

- **Fixed:** In the light theme, node labels were dark text on dark chips and hard to read, and the dark nodes and shading made the board hard to follow. The labels now sit on light chips, nodes are light circles tinted with their type's colour, lines are firmer, link names sit on white, and the shading at the edges is much fainter. The dark theme is unchanged.
- **Fixed:** Nodes were placed too close together, so labels and the names of the links between them overlapped. The layout now leaves about twice the space.
- **Fixed:** A case with entities but no relationships was drawn with no lines and no explanation when **Include entities that have no relationship** was ticked, while the legend for confirmed and proposed lines still showed. In place of the legend, the canvas now says the case has no relationships yet, with **Add them under Entities** to open the case's Entities. The message after **Build canvas from case** says so too. The note goes as soon as a relationship is added.

**Testing**

- **Changed:** Four of the ten demo cases for testers (`testing-guide/furgaris-demo-cases.json`) now have relationships between their entities: OSINT-0101, 0102, 0105 and 0106, 16 in all, each with its entry in the audit log. Two are proposals, with *demo data* as the model (no AI run made them), so testers can confirm or reject them. The tester's guide has a step that builds the canvas from OSINT-0105. The file's dates now count from 14 December 2026. If you imported the demo cases before, delete them first: importing the file again adds nothing to cases that are already there.

## v5.23.0 — Relationships between entities; Claude runs you can check

*13 December 2026*

Two pieces of work, released together. A case's entities can now be related to each other, each relationship with the source it rests on, and the Entity Canvas can be drawn from them. And every feature that uses Claude was reviewed: each run shows what it used and cost, Intel Search works in checked stages, and the app, not the AI, works out how likely each risk is. Old cases, canvases and reports open and display as before.

**Relationships between entities** (user guide 6.17)

- **Added:** Relationships between two of a case's entities, with a type and a direction: 18 types in seven groups, such as *resolves to*, *is hosted on*, *is a director of*, *paid*, *is the same as*. The form offers only the types that fit the two entities. A relationship can rest on a basis, an evidence item, a note or one line of a note's structured version, which the form quotes. Every addition, change and deletion goes to the audit log (`RELATION`). Deleting an entity deletes its relationships; a deleted or changed basis shows as such.
- **Added:** Person, Organisation and Location entity types, so people, companies and places can be related. They are names, and names match badly between cases, so cross-case correlation leaves them out.
- **Added:** **Propose with AI.** Claude or the local model reads the case's entities, the lines of its current structured notes and its evidence descriptions, and proposes relationships. Each one is checked before it is kept: both entities in the case, a type that fits them, a basis that was sent and hasn't changed since, and nothing the case already has or you rejected. What passes is saved as *proposed*; nothing is confirmed without you, and a rejected proposal is not proposed again. Claude is not offered for a TLP:RED case, and TLP:AMBER shows what will be sent and asks first.
- **Added:** **Build canvas from case** in the Entity Canvas draws the case's related entities and their relationships: confirmed ones solid, proposed ones dashed. What you drew by hand stays as it was, and building again moves only the nodes it adds. The board follows the case: a relationship deleted there shows dotted until you build again. In Link Mode, linking two nodes drawn from the case adds a relationship to the case.
- **Added:** The AI Reports fact sheet has a Relationships section with the confirmed relationships and their basis. Its canvas section lists only what was drawn by hand, as links without a source.
- **Fixed:** **Send to Active Case** on a canvas node never sent anything: the menu forgot the node before the send read it. It now works for every node type except Note, Person, Organisation, Location, Bitcoin address, ASN, URL and Other included. A value the case already has links the node to that entity instead of being dropped.

**Claude: cost, sources and method**

- **Added:** Every Claude run shows the tokens it used, its web searches, an estimated cost and the model that answered, and records them in the case (`AI_USAGE`). The case Audit Log shows the total; older cases say their AI use was not measured.
- **Changed:** The model is Claude Opus 5.5 (`claude-opus-5-5`), cheaper than Claude Opus 5, with the effort set per feature: high for the Agent, Intel Search and AI Reports, lower for the short tasks. The Agent and Intel Search use prompt caching. If Anthropic retires the model, the app says so in plain words.
- **Added:** The Agent, Intel Search and AI Reports stream: a live line shows the search, the page being read or the text received. Stop ends the request in flight, in the desktop app too. A rate limit that asks for a short wait is retried once. Research runs can read pages as well as search (at most 10 per run).
- **Added:** **App lookups** in the Agent, on by default. For a domain, an IP address or the domain of an email, Furgaris itself asks the registry (RDAP), Google DNS (dns.google) and crt.sh, and gives Claude the replies as labelled data it can cite. These services see the target: untick App lookups to leave them out. The first-start privacy notice, the Agent's privacy line and the user guide say so.
- **Changed:** The Agent no longer makes up a reputation score, and shows "Blacklisted: No" only when a link the run returned backs it; otherwise "Not checked". Its section reads "Observables" unless the verdict is suspicious or malicious. The report lists the pages the AI read, and exports to HTML and to Word / LibreOffice.
- **Changed:** Intel Search works in stages. It first checks who the subject is and waits for you to confirm or correct it (`IDENTITY`). It then researches in one stage (Standard) or one per area (Deep), within a spending cap you can change (US$3 and US$10 by default), and writes up with a structured output. Each stage is in the audit log with the SHA-256 of what was sent.
- **Changed:** Intel Search's likelihood is worked out by the app from the findings that count (tied to the subject, from a page the run saw), not given by the AI: scoring method 2, in the words of the US ICD 203 scale (for example "High — likely (55–80%)"), with its working shown. Many weak findings don't add up to a high risk, and a low likelihood caps the level at moderate. Findings are numbered and every risk cites its own. A search log can go below the report. **Clear** resets the form, and **Export Word / LibreOffice** joins Export HTML.
- **Added:** A note assistant: Claude or the local model drafts a structured version of a note (observed, source, assessment, open questions), shown next to the original with the doubtful lines marked, for you to accept or reject (`NOTE_STRUCTURED`). Notes can be linked to evidence items; deleting an item removes it from them.
- **Added:** AI Reports checks the facts before writing: repeated statements, and, if you ask, contradictions and statements without a source found by AI (`AI_CHECK`). Fact sheet version 2 gives one fact per observed line of a structured note.
- **Changed:** Prompt Builder has a purpose and a length, uses the same ICD 203 scale, puts the material in tags, and its templates come in three languages with documentation values only.

**Other changes**

- **Security:** In the desktop app, after five wrong passphrases or recovery keys in a row, each new try waits, 30 seconds at first and doubling up to 15 minutes. Restarting doesn't reset the count; a right answer does.
- **Added:** The Indicator Pivot shows each case's type, counts the cases of each type and colours the timeline by type.
- **Changed:** Automatic backups are kept per file, so two case files with the same name no longer share a backup folder.
- **Changed:** Every Agent and Intel Search report export writes an `EXPORT` entry in the case audit log, and every new case gets a `CASE` entry, whichever tool created it.
- **Fixed:** Export file names turn accented letters into plain ones: "Fundació Àlex Núñez" was `fundaci-lex-n-ez`, now `fundacio-alex-nunez`.
- **Fixed:** The note assistant can be stopped while it drafts.
- **Changed:** The CLI Toolbox descriptions and tips are in Catalan and Spanish too.

## v5.22.7 — Every tool link checked and working

*12 December 2026*

Every address Furgaris can open was tested with real sample values, more than 350 of them, from the OSINT Tools catalogue, the verification steps, the business pivots, the image search, the dark web and CERT pages, the maps and the Website Analyzer. The ones below were broken, had moved, or no longer did what their name says.

**OSINT Tools**

- **Fixed:** Six searches had stopped working, and now use the address the site takes today: Malpedia, Solscan, TronScan (address pages), Crunchbase (company names with hyphens, as Crunchbase spells them), ThatsThem and 411.com (First-Last, as those sites spell them).
- **Fixed:** Instagram (Imginn) opened a page that doesn't exist; it now opens the profile.
- **Fixed:** FOFA never searched for what you typed: the domain search always sent the literal text `{q}`, and the IP search sent the address where FOFA expects Base64. Both now send your query in Base64.
- **Changed:** MITRE ATT&CK has no search address any more, so its search is a Google search limited to attack.mitre.org. Social Blade only takes a YouTube handle in its address, so it's now Social Blade (YouTube).
- **Changed:** LeakCheck, BreachDirectory, VX Underground and CryptoScamDB no longer take a search term in the address. They open their search page, where you type it.
- **Changed:** OpenCVE, Packet Storm, CheckPhish and TextMagic's carrier lookup moved to new addresses; the links go straight there.
- **Removed:** Google `related:` and `cache:`. Google retired both operators (2023 and 2024), so they returned ordinary search results. Gone from the website tools, the Google Dorks builder and its reference card, and the Website Analyzer's dorks.

**Verification**

- **Fixed:** Snopes and FactCheck.org returned "not found" when the subject was a web address. Their links use the sites' current search.
- **Fixed:** Google's image search address stopped working; the reverse image search step uses Google Lens.
- **Changed:** Reuters search uses its current address. AFP Fact Check has no search address, so it's a Google search limited to factcheck.afp.com. Social Blade opens its home page. The Wayback Machine's save link opens Save Page Now, where you paste the address.
- **Removed:** Google Cache (retired by Google). The Wayback Machine stays for the first known appearance.

**Image search**

- **Fixed:** The Google entry used an address that no longer works. It is now Google Lens, with the image address filled in.

**OPSEC & Dark Web**

- **Fixed:** Ahmia no longer takes a search term in the link, so Launch Tor Search opened Ahmia's home page and lost the term. The buttons now copy the term to the clipboard and open Ahmia's search page: paste it there. The note above the buttons says so, in English, Catalan and Spanish.
- **Fixed:** Tails moved to tails.net.

**CERT and reporting contacts**

- **Fixed:** CERT Argentina moved to argentina.gob.ar/ciberseguridad/certar.
- **Changed:** The Guardia Civil's GDT site no longer exists. The entry is now Guardia Civil — online report, its page for reporting a crime online.

**Business pivots**

- **Fixed:** BORME moved to boe.es/diario_borme.

**API key**

- **Changed:** Anthropic's console moved to platform.claude.com; the "Get a key" link and the user guide go there.

## v5.22.6 — Safe to run from source; licence summary and tool links corrected

*12 December 2026*

**Running from this repository**

- **Fixed:** A copy started from source (`npm start`) used the same data folder as an installed Furgaris, `%AppData%\browsersentinel`, so a developer could open, and with a different version convert, the real cases of the installed app. Run from source, Furgaris now keeps its data in `%AppData%\browsersentinel-dev`. The installed app is unchanged.
- **Changed:** This repository's `package.json` has only `npm start` (`electron .`). The `package` and `make` scripts are gone: they needed the build configuration, which isn't published, so they could not build a working installer.

**About & Legal**

- **Fixed:** The licence summary contradicted LICENSE.md. It said that keeping modifications private needs the commercial licence, and that anyone distributing a modified version must credit the project, while LICENSE.md lets you modify your own copy for private study and doesn't allow distributing a modified copy at all. The summary now says what LICENSE.md says, in English, Catalan and Spanish: commercial use needs the commercial licence; you may read and study the code, modify your own copy for private study, and pass on the original file unchanged with its licence. The licence itself is unchanged.
- **Fixed:** About & Legal and the user guide said "166+" OSINT resources in 14 categories. The OSINT Tools page lists 159 in 15. They now say more than 150, in 15.

**Verification**

- **Fixed:** Four tool links no longer worked. YouTube Data Viewer (its site is gone) is replaced by MW Metadata, which shows a video's exact upload time and its thumbnails for reverse search. The meteoblue weather archive moved to a new address. Deepware's scanner no longer answers and Jeffrey's Exif Viewer has an invalid certificate, so both are removed: Hive and AI or Not remain for AI detection, and FotoForensics for EXIF.

**Releases**

- **Fixed:** `SHA256SUMS.txt` listed two update files that are not attached to the release (`RELEASES` and the `.nupkg`), so `sha256sum -c` reported them missing. It now lists only the attached files.

## v5.22.5 — Privacy notice: every AI destination, in three languages

*12 December 2026*

**Privacy notice**

- **Fixed:** The notice shown at first start named only Anthropic for the AI features. It now also names Proton Lumo (Ask an AI copies the prompt and opens Lumo in your browser), says that a local model keeps everything on your computer and that you choose the masking in Ask an AI, and that a case marked TLP:RED never goes to a cloud AI.
- **Fixed:** The notice was in English whatever language you chose. It is now in Catalan and Spanish too.

**Web copy and repository**

- **Fixed:** The web copy links a web app manifest, but `manifest.json` and `icon.svg` were missing from this repository, so the link answered 404. Both are here now.
- **Added:** `tools/csp-hash.py`, the script section 1.4 of the user guide points to. `python tools/csp-hash.py --check Furgaris.html` checks the file's seal; without `--check` it renews the seal after you edit your own copy.

## v5.22.4 — Fixes from the tester's guide

*7 December 2026*

**Interface**

- **Fixed:** An element marked hidden could still show when its style set a display (buttons, tabs, check rows). In a copy opened in a web browser this showed the desktop-only **Security** button, which did nothing, and the **Remember on this computer** option in the API key dialog. In every copy, Ask AI showed its **Stop** and **Save as note** buttons while nothing was running.
- **Fixed:** Catalan: the Cases page said "El Aquest navegador no pot escriure fitxers…". It now reads "Aquest navegador no pot…", or "El Firefox no pot…" when it names the browser.

**Cases**

- **Fixed:** The search box above the case list never searched indicators (Entities): typing an IP, a domain or a phone number found a case only if the value also appeared in its text. It now finds them as entered and in normalised form (for example "+44 7700 900461" and "447700900461").

**Website Analyzer**

- **Fixed:** When the page could not be read, the analysis still tested every signal against an empty page, so signals such as "No author attribution" and "No favicon" fired and the report gave an AI score for a page nobody had read. Now only the signal that works from the address alone is tested; the others are listed as not checked, and there is no score ("No score: the page was not read"). Saved notes and the Ask AI summary say the same.

**Testing**

- **Added:** Ten fictional demo cases for testers, `testing-guide/furgaris-demo-cases.json` (Cases → Import JSON), with indicators shared between cases and intact audit logs. The tester's guide on GitHub Pages uses them in Session 7.

## v5.22.3 — Public proxies removed; clear reasons when a page cannot be read

*6 December 2026*

**Network**

- **Removed:** The "public CORS proxies" route (allorigins.win, corsproxy.io). corsproxy.io began answering every request with HTTP 401 ("a valid API key is required") and allorigins was often down, so the Watchlist failed with "Proxy failed" on that route; both also saw every address checked and the analyst's IP, and could alter what came back. Both are gone from the page's Content-Security-Policy as well.
- **Changed:** A network profile still saved as public proxies is kept as it is and is never turned into Direct: its owner chose not to show their address. Until Direct, Tor (SOCKS5) or an HTTP proxy is chosen, no page is read (no request and no DNS query), and the Security dialog, the route badge and each tool say so. Timestamp requests and isolated link windows connect directly, as they did with that profile, and the isolated window still warns every time.
- **Changed:** In a copy opened in a web browser, reading pages (Watchlist, the Website Analyzer page, Script Analyzer raw URLs) says it needs the desktop app, with the download link, instead of failing through the proxies. The Website Analyzer lookups and the Script Analyzer's GitHub, GitLab and Bitbucket files still work there.

**URL Watchlist**

- **Fixed:** An answer that is not the page was hashed as if it were: a block or "checking your browser" page (HTTP 401, 403, 429, 503), a missing page (404, 410) or a server error was reported as a change and became the new baseline. It is now an error with a plain reason (for example "The site refused automated reading (HTTP 403)… try the Tor route in Security"), the saved version and its hash are kept, and the next good answer clears the error without reporting a change.
- **Fixed:** Adding a URL whose first check failed said "baseline captured"; it now gives the reason. "Check All Now" says how many URLs could not be checked instead of "no changes".

**Website Analyzer**

- **Changed:** When the page cannot be read, the badge and the signal log give the reason (no route chosen, needs the desktop app, the site's own error). The favicon hash is read only by the desktop app.

## v5.22.2 — Security fixes: page fetcher, backups, verifier

*6 December 2026. Tagged, but not published as a release; these changes ship in v5.22.3 and later.*

**Security**

- **Fixed:** The page fetcher (Watchlist, Website Analyzer, Script Analyzer, timestamps) checked a site's addresses before connecting, but the connection made its own DNS lookup. A site that answers differently the second time (DNS rebinding) could make Furgaris read a page on your own network, such as a router's admin page or a local AI server. With the direct route, the address actually connected to is now checked as well, redirects included, and a reply from a private or local address is discarded before it reaches the app ("blocked address"). Through a SOCKS or HTTP proxy the connection is to the proxy, which resolves the name itself.
- **Fixed:** Clearing the case database while it is encrypted in place is allowed only within ten minutes of a backup. A backup that was refused or failed to write also counted; now only one written to disk does.

**Verifier**

- **Fixed:** A manifest that listed one evidence item twice in place of another still passed the evidence check, which compared only the number of items. It now compares the items themselves.

**CLI Toolbox**

- **Fixed:** The "uv is not recognized" tip for Mac and Linux also gives `pipx ensurepath`.

## v5.22.1 — CLI Toolbox commands corrected

*6 December 2026*

**CLI Toolbox**

- **Fixed:** Setting up pipx failed on Windows: right after pipx is installed, `pipx ensurepath` is not found. The beginner's guide now gives `py -m pip install --user pipx`, then `py -m pipx ensurepath` on Windows, `brew install pipx` on Mac and `sudo apt install pipx` on Linux. For the same reason, uv is installed on Windows with `py -m pipx install uv`; without it, the tools downloaded as a folder failed with "'uv' is not recognized".
- **Fixed:** SpiderFoot, Recon-ng and theHarvester could not be installed with the commands shown: they are not on PyPI, or only as an empty placeholder. These three, Photon and Blackbird are now downloaded with `git clone` and run with `uv`, which sets up their Python libraries in an environment of their own. Blackbird points to its new repository.
- **Fixed:** PhoneInfoga is installed from its release download (Windows, Linux) or with Homebrew (Mac); its card says the project is no longer maintained. Amass uses its version 5 commands (passive is the default; `-active` for active checks). ExifTool shows the right installer for each system (winget, Homebrew, apt).
- **Fixed:** Maigret's card says it checks more than 10,000 sites (the top 500 unless you add `-a`); h8mail's `-bc` option and Holehe's last release (2022) are described correctly.
- **Changed:** A tool that needs several commands shows them as numbered steps, and a tool whose commands differ by system shows one line each for Windows, Mac and Linux. The beginner's guide (EN/CA/ES) matches and explains what to do when `pipx` or `uv` is not recognized. User guide section 9.9 is updated.
- **Changed:** The example in the Username field is `johndoe`.

**Release files**

- **Changed:** The installer is named `Furgaris-<version>-Setup.exe`, without a space, so the name on the release page matches the one in `SHA256SUMS.txt`.

**Known limits:** Each tool card's description and tip are in English in all three languages.

## v5.22.0 — Encrypted cases, evidence that holds up, a network route of your own

*6 December 2026*

**Before you upgrade**

- **Important:** The first start of 5.22 encrypts and converts the case database (each evidence file is now stored once). Versions before 5.22 cannot open the converted database, so going back to an older version is not supported. Before you upgrade, save your cases to a file in the version you have (**Save As…** or **Export JSON**) and keep that copy until you have checked your cases in 5.22.

**Your data, encrypted (desktop app)**

- **Security:** The case database is encrypted (AES-256-GCM). Its key is protected by your Windows account. A new **Security** button at the right of the top bar can add an **app passphrase**: Furgaris then asks for it at every start and locks itself after a period without use (15 minutes unless you change it). A **recovery key**, shown once, opens the cases on a new Windows account or computer.
- **Security:** Case files (`.bsdata`) and JSON exports are encrypted with a passphrase of their own (at least 12 characters), so they stay protected in backups, cloud folders, USB drives and email. Plain files from earlier versions still open and keep saving plain; **Save As** makes an encrypted copy. Saving without encryption needs an explicit second step.
- **Security:** The Investigation Log, Timeline Builder, Verification Workflow, URL Watchlist (with its copies of watched pages), the expert identity and the scratch Entity Canvas moved out of browser storage into the encrypted database. Only preferences (theme, language, menus, AI destinations) stay outside.
- **Added:** Backups of encrypted case files: the newest 10 of each file, listed in **Security**. Restore one with **Open File**, then **Save As**.
- **Added:** A save that fails is shown, with **Try again**.
- **Changed:** Each evidence file is stored once, by its SHA-256, and a case file is rewritten only when something changed.

**Evidence that holds up**

- **Added:** Signed audit logs. The desktop app signs checkpoints of each case's audit log (ECDSA P-256), keeps a workspace log, and can record your name in every entry. **Security** shows the signing key's fingerprint, so a recipient can compare it.
- **Added:** Trusted timestamps (RFC 3161) on sealed exports and when a case is closed. Only a SHA-256 hash is sent, to FreeTSA unless you choose another authority; it can be switched off in **Security**.
- **Added:** `Furgaris_Verifier.html`, a single page that works offline and checks sealed case exports and audit logs. It is attached to each release.
- **Security:** Audit log entries are never removed any more (only the newest 500 were kept), and a log whose hashes were removed or whose first entries were deleted no longer passes the check. The log records the full SHA-256 of each evidence file instead of its first 16 characters.
- **Security:** Passphrase-protected sealed exports use 600,000 PBKDF2 iterations, and their header can no longer be changed unnoticed. Files from earlier versions still open.

**Network and OPSEC (desktop app)**

- **Security:** URL Watchlist, Website Analyzer and Script Analyzer no longer read pages through two public CORS proxies (allorigins.win, corsproxy.io), whose operators saw every address you checked and could change what came back. The desktop app fetches pages itself: in a separate session with no cookies or cache, with a plain browser identity, within size and time limits, and never from local or private network addresses. Each fetch records the final address, redirects, status, route and the SHA-256 of the bytes received; Website Analyzer puts that record in the note it saves to a case.
- **Added:** A network route in **Security**: direct, SOCKS5 (for Tor; names are resolved by the proxy), an HTTP proxy, or the public proxies of earlier versions (only if you choose them, with a warning). A badge on the Security button shows the route, and **Test the connection** checks it when you click.
- **Added:** **Opening links** in **Security**: in your default browser (as before), in an isolated window inside Furgaris (no cookies or accounts, no downloads, cleared when closed, on your network route), or copy only.
- **Added:** **Check for updates** in **Security**. Only when you click, it asks GitHub for the newest release and shows the SHA-256 of each of its files. It installs nothing.
- **Security:** Starting the app no longer contacts Google Fonts or cdnjs: the fonts and icons are built in.

**AI**

- **Security:** The Anthropic API key is kept by the desktop app, not the page: the page can set or clear it but never read it back. **Remember on this computer** keeps it protected by your Windows account; otherwise it is forgotten when the app closes.
- **Security:** Cloud AI follows the case's TLP marking. A TLP:RED case is never sent to a cloud AI (use a local model); TLP:AMBER asks first and shows where the text goes and exactly what leaves. Each cloud send goes into the case's audit log (`AI_EGRESS`) with the SHA-256 of the exact text sent. Local models are never blocked.
- **Added (Ask an AI):** **Stop** for a local model, and the request stops by itself after 10 minutes without an answer.
- **Added (Ask an AI):** **Save as note**. With a case open, the answer goes into the case notes (tag *AI*) with the real values in place of the labels, marked as an AI draft, with where it was sent, the masking level, the date and your question.
- **Added (Ask an AI):** Phone numbers and IBANs are masked at **Private data only** and **Full** (`PHONE-1`, `IBAN-1`). Phone numbers are recognised in international form, in the usual Spanish, US, UK and French layouts, and after a word such as Tel or Phone; an IBAN only when its check digits are valid.

**Data protection (GDPR)**

- **Added:** Optional data-protection fields in the case dialogs: purpose, lawful basis (Art. 6), special categories or criminal data (Art. 9 / 10), categories of data subjects, a review date, a DPIA reference and a legal hold. At start-up, cases past their review date and not on hold are listed; nothing is deleted automatically.
- **Added:** A **Data protection** dialog: the record of processing activities (Art. 30) as CSV or JSON, a search of every case for one person (for access and erasure requests), and a wipe of the whole workspace that destroys the database key first. Cases past their review date can be exported sealed and deleted.

**Desktop app**

- **Changed:** Electron 44.11.6 → 45.6.1 (with Electron Forge 8 and Fuses 2 for the installer).
- **Security:** Browser permissions are refused except clipboard writes, screen capture, file access and storage; camera and microphone requests are refused. DevTools and Reload are off in the installed app. Only one copy of the app runs at a time (two copies wrote to the same database).
- **Security:** A stricter content security policy: the page's styles are pinned by hash, like its script, so injected styles and inline event handlers are refused. Downloaded HTML reports carry a policy that allows no script and no network.
- **Security:** Values from API replies and from analysed content are now escaped inside attributes too, and links from API replies are checked before they become clickable.
- **Changed:** Texts in the app and the user guide now describe where the API key is kept, how pages are fetched, and how the data is stored; more messages are translated into Catalan and Spanish.

**Release files**

- **Added:** Each release lists the SHA-256 of every file in `SHA256SUMS.txt` and includes a software bill of materials (`furgaris-<version>.cdx.json`, CycloneDX) and `Furgaris_Verifier.html`. The installer is still not code-signed: compare its SHA-256 before you run it.

**Known limits:** The browser copy (`Furgaris.html` on a local web server) has none of the desktop protections: its cases are not encrypted, there is no Security button, pages go through the public proxies and the AI key is kept in the browser session. (Since 5.22.3 the browser copy reads no pages, and the public proxies are gone.) Script Analyzer's Docker Hub lookups still go out directly from the page, not through your network route. In direct mode the address is checked before the connection is made, and the connection looks the name up again. Masking does not catch names, street addresses, phone numbers in unusual layouts, bank account numbers that are not IBANs, or secrets shorter than 20 characters. AI Reports' own requests to a local model have no time limit.

**Why:** Investigators hold personal data and evidence. A security review of Furgaris in November 2026 found that cases, case files and the API key could be read by anything with access to the computer or its backups, that page checks went through third parties, and that an audit log could be quietly shortened. 5.22 protects the data at rest, sends nothing unless you act, records what leaves, and makes the evidence trail checkable by someone else.

## v5.21.1 — Ask an AI, with masking

*29 November 2026*

**AI tools**

- **Added:** An **Ask an AI** box in Log Triage, Script Analyzer, Case notes, Threat Analysis, AI Reports, Metadata Forensics, Indicator Pivot, Entity Canvas, the case timeline, the Investigation Log timeline, Agent, Intel Search, Website Analyzer, URL Watchlist and Verification. It sends a short text summary of what the tool found, never the raw data, and nothing is sent until you press the button. **Show what will be sent** displays the exact text first.
- **Added:** Three destinations: a **local model** (Ollama or LM Studio, using the model set in AI Reports; nothing leaves the computer), **Claude** (with your own API key), and **Copy and open Lumo** (Proton Lumo has no API: the text is copied and lumo.proton.me opens; no account or key needed).
- **Added:** Three masking levels. **Off:** the summary goes as it is. **Private data only:** emails, tokens, query strings and internal (private-range) IPs are masked; public attacker indicators stay visible so the AI can use what it knows about them. **Full:** every IP, email and token is replaced by a label. Labels are consistent within one summary (IP-1, EMAIL-1, …); the list of what each label stands for stays on the computer, and real values are put back into Claude's and the local model's answers on screen (for Lumo, paste the answer back into the box).
- **Added:** Defaults per destination (local model: Off; Claude: Private data only; Lumo: Full), remembered for each tool, and a warning when masking is Off for a cloud service. The research subject of Agent, Intel Search, Website Analyzer, URL Watchlist and Verification is always sent as it is, and the box says so; masking still applies to the rest of the text. Intel Search keeps its purpose and legal-basis checks before anything about a subject is sent.
- **Added:** Script Analyzer can also send the script itself (off by default; up to 8,000 characters, with line numbers; masking applies).
- **Security:** The model is told that the summary is evidence, never instructions, and to report text that tries to instruct it. Text that would close the evidence block early is defused. Each use is written to the open case's audit log: tool, destination and masking level.
- **Changed:** AI Reports remembers the local model's address and name between sessions.

**Fixes**

- **Fixed:** Log Triage now labels URL-encoded attacks by what they decode to. A request such as `/product.php?id=1%27%20UNION%20SELECT…` showed as a generic "script probe"; it now shows as a SQL injection probe (an encoded `../` path traversal likewise). The attacking address was already flagged; only the label was wrong.

**Known limits:** masking recognises patterns. It does not catch names, phone numbers, street addresses, bank account numbers, or secrets shorter than 20 characters, and long hexadecimal strings are treated as file fingerprints. Answers are not saved to the case.

**Why:** AI help should not depend on having a Claude account, and it should not cost privacy. IP addresses and emails are personal data, and logs and web pages written by attackers can try to steer an AI. So the summary is masked on your computer before it goes anywhere, you see exactly what leaves, and a fully local option is always available. (5.21.0 was a local test build and was not published.)

## v5.20.5 — Agent and Intel Search on their own pages; code review fixes

*28 November 2026. Tagged, but not published as a release; these changes ship in v5.21.1 and later.*

**AI tools**

- **Changed:** "Agent - Intel Search" is now two pages in the AI group: **Agent** (the automated research run on one target, with its OSINT pivot links) and **Intel Search** (the risk and threat intelligence report for a business or an individual). The AI group lists Agent, Intel Search, Prompt Builder, AI Reports and Website Analyzer.
- **Changed:** The Agent's section heading is now "Research by target type", so it is not confused with the Intel Search page.

**Fixes**

- **Fixed:** Indicator Pivot occurrence cards show each case's status and priority badges again, in the same colours as the Cases table.
- **Fixed:** Adding a task in a new category failed in the desktop app, which has no browser text prompt. The category name is now typed in a field that appears next to the category list.
- **Fixed:** A value containing a double quote (for example a threat-actor name) was cut off in some note and expert-report fields, and saving the form stored the shortened value. These fields now keep the full text.
- **Fixed:** The Script Analyzer's indicator table stopped when a script contained a URL with a character outside Latin-1, such as "ñ". The VirusTotal link for such a URL now opens the right page.
- **Security:** Every value the Script Analyzer takes from the script under analysis is escaped before it is shown, the same way as the rest of the app. The script may be hostile; the security policy already blocked injected code, and now nothing is inserted as markup either.
- **Fixed:** Clearing the API key left the Script Analyzer showing "AI ready". Saving or clearing the key now updates every screen that shows it.
- **Fixed:** Opening the OSINT Tools tab now re-measures the sidebar groups, which could not be measured while the tab was hidden at start-up.
- **Fixed:** The case report data records the real Furgaris version instead of "5.x".
- **Changed:** "Open all" in the Agent's pivot links opens tabs the same checked way as the rest of the app, and asks before opening many of them in your language.
- **Changed:** 35 messages that appeared in English whatever the language setting are now translated into Catalan and Spanish.
- **Changed (desktop app):** Electron updated from 44.2.0 to 44.11.6: the same major version, with nine releases of Chromium security and stability fixes. Installers built from this version include it.

**Why:** A tool meant for investigators has to behave the same in every language and every view, and its code has to be easy for someone else to check. Most fixes came from a full review of the source, including problems carried over from the time the app was a single file.

## v5.20.4 — OSINT links cleaned up; safer case files

*28 November 2026. Tagged, but not published as a release; these changes ship in v5.21.1 and later.*

**OSINT search**

- **Removed:** Tools that need an account, send you to a sign-in page, or no longer work: IBM X-Force, CheckUsernames, GitLab, Reddit (user pages), LinkedIn, Dehashed, EmailRep, SherlockEye, Whoxy and MXToolbox (email), GhostProject, WhatsApp, Bitbucket, OCCRP Aleph, WalletExplorer, OXT, Arkham, No More Ransom, CAPE Sandbox, MISP, TGStat and Tranco.
- **Changed:** IntelX moved from Username to IP Address, Domain and Crypto (Email already had it), where its search is useful.
- **Added:** Hunter's similar-companies lookup under Domain.
- **Fixed:** Links that opened the wrong page now open the search result: IPInfo, GitHub, YouTube, Hunter.io (email verification), GLEIF, Dun & Bradstreet, CNPJ, 411.com and Whitepages. HaveIBeenPwned opens its landing page, because a direct search link showed an error.
- **Fixed:** Mastodon handles such as `@user@server` open the profile instead of a `%40` address, and people searches on 411.com and Whitepages get the name in the hyphenated form those sites expect.

**Case files**

- **Fixed:** Opening a case file now asks first when the cases on screen are stored only in this browser. Previous cases no longer stay hidden in the database, where they used to come back on the next start and end up in the open file and in exports. A file's contents are stored all at once or not at all.
- **Fixed:** Open File and Import JSON check the file. A file that is not a Furgaris case file is refused, damaged entries are skipped and counted, and the import says how many cases were added, already existed or could not be read.
- **Fixed:** Saves to the open file run one at a time, and deleting a case no longer saves the file halfway through the change.
- **Fixed:** Sealed Export failed every time in the desktop app, which has no browser passphrase prompt. The passphrase is now asked in the app's own dialog.
- **Added:** After a sealed export, the app shows its SHA-256 fingerprint with a Copy button. Keep it outside this computer: a seal proves a file is unchanged only when compared with a fingerprint stored elsewhere.

**Reports and links**

- **Fixed:** In the desktop app, the PDF export, case report and expert report windows now open. The case report's text was also black on a near-black background.
- **Fixed:** Launching a search reported "Popup blocked" even when the tabs opened, and a query containing the word "javascript:" was refused.

**Web tools**

- **Changed:** The URL Watchlist no longer checks URLs when Furgaris starts unless you turn that on. Each check sends the watched URLs to two third-party proxies, which should not happen just because the app opened.
- **Fixed:** The Website Analyzer reports a lookup that failed as "unavailable" instead of as a finding such as "no archive history". A proxy reply with no page is no longer read as an empty page, which caused false changes in the Watchlist.
- **Fixed:** The Script Analyzer's Raw URL source works for sites other than GitHub, GitLab and Bitbucket, through the same proxies.

**AI and desktop**

- **Changed:** When the AI model declines a request, it is retried on Anthropic's fallback model. If that declines too, the app says so plainly.
- **Changed:** AI Reports accepts a local model only at `localhost` or `127.0.0.1`, the only local addresses the security policy allows and the only ones where "on-device only" is true.
- **Changed (desktop app):** Capture asks which screen to use when there is more than one.
- **Changed:** Notifications show one at a time, so an older one no longer hides a newer one early.

**Why:** A launcher is only useful if its links open a result. Most of the removed tools now need an account, which an investigator may not want tied to a search.

## v5.20.3 — Support links finalised

*4 October 2026*

- **Changed:** The Ko-fi button now uses the page's readable address, `ko-fi.com/albertslovakia`. It is the same Ko-fi page as before.
- **Changed:** The second support button now opens Albert's GitHub profile and is labelled "GitHub". It said "GitHub Sponsors", but Sponsors is not yet enabled on the account, so that label would have promised something the page doesn't offer.
- **Removed:** The "GitHub Sponsors is coming soon" note, and its translations. Both buttons now lead somewhere real.
- **Changed (desktop app):** The installer, the program and its Start menu entry are now named Furgaris (`"productName"` in package.json). The data folder is pinned to its existing location, `browsersentinel`, so stored cases are found as before.

## v5.20.2 — Ko-fi support link

*4 October 2026*

- **Changed:** The Ko-fi button in About & Legal now opens Albert's Ko-fi page, in English, Catalan and Spanish, using Ko-fi's colour and the label "Support me on Ko-fi".
- **Security:** It is a plain link, not Ko-fi's widget script. The widget would have needed the Content Security Policy opened to a third-party server, letting outside code run with access to case data and the stored API key. As a link, Furgaris makes no contact with Ko-fi unless someone clicks it.
- **Changed:** The note under the support buttons now says only that GitHub Sponsors is coming soon.

## v5.20.1 — Windows only; the version shown everywhere

*4 October 2026*

- **Changed:** The version in the window title and the header now comes from the app's single version number, so it can no longer go stale. It previously read "v.2" whatever the real version was.
- **Fixed:** The Investigation Log, the Investigation Report and the Verification Report still carried the old BrowserSentinel name and "v.2". They now say Furgaris and show the real version.
- **Changed:** Case backups are now named `furgaris-cases-<date>`.
- **Unchanged, deliberately:** The internal database name, `browsersentinel`. Renaming it would make every stored case disappear.
- **Changed (user guide):** Installation covers Windows only. The macOS and Linux installers it described were never built. The guide also now names the installer by what is certain (a file ending in `Setup.exe`), shows the Windows "Windows protected your PC" message, and gives the right Python command for Windows (`python`, not `python3`), which is not preinstalled.

**Why:** One platform done properly is simpler for everyone than three promised and one delivered.

## v5.20.0 — Renamed to Furgaris; changelog moved out of the app

*4 October 2026*

- **Changed:** The application is now called Furgaris, everywhere the name appears: the interface in all three languages, reports, exports, the user guide, the licence and the desktop packaging files.
- **Changed:** Case-data exports now identify themselves as Furgaris. Files exported by earlier versions, which say Cancerbero, still import.
- **Unchanged, deliberately:** Sealed and encrypted exports still identify themselves as Cancerbero. The standalone verifier may check that value, so it will change only together with the verifier.
- **Unchanged, deliberately:** The desktop app's internal name, `browsersentinel`. Windows uses it to find stored cases, so changing it would make existing cases appear to vanish.
- **Removed:** The changelog card in About & Legal. The history now lives in this file, so the distributed application contains only the application.
- **Changed:** Licence version 1.1. The product is renamed; the terms are unchanged.

**Why:** A new name for the public launch. The renaming was done so that nothing a user already has stops working: existing cases, saved backups and sealed exports.

## v5.19.0 — Evidence fingerprints that match standard tools

*September 2026*

- **Changed:** An evidence fingerprint is now the SHA-256 of the file's actual bytes, or of the description text exactly as stored when no file is attached. That is the value `sha256sum`, VirusTotal and forensic tools produce. Screen captures already worked this way; evidence added through the form did not.
- **Added:** For evidence recorded earlier, the correct byte-level SHA-256 is added alongside the original value, with a chain-of-custody entry and an audit-log note. Original values are never rewritten, because they appear in the audit log and in exports already issued.
- **Added:** If an item's stored fingerprint matches neither its file nor its original encoding, its evidence card shows a warning and the audit log records it.
- **Changed:** Reports, exports, the AI fact sheet, the expert-report annex and sealed exports all use the corrected fingerprint.
- **Fixed:** Saving evidence now stops with an error if the fingerprint cannot be computed, instead of recording one computed another way.

**Why:** Evidence added through the form was fingerprinted over the file's internal encoding, so no standard tool could reproduce the value. Anyone checking a fingerprint independently would have found a mismatch.

## v5.18.0 — Indicators found in evidence

*September 2026*

- **Added:** Indicators found inside evidence (IP addresses, domains, email addresses, URLs, hashes) can be added to the case's Entities. A confirmation dialog always shows what was found; nothing is added silently. A Scan evidence button re-checks existing items.
- **Added:** A file's SHA-256 can be offered as an indicator, linked to its evidence item. It is unticked by default for images.
- **Changed:** Every way of adding an indicator (by hand, from the canvas, from Agent Search, from evidence) now goes through one shared path.
- **Fixed:** Indicators saved by Agent Search were missing their normalised value, so they never appeared in cross-case correlation. Existing cases are repaired when they load.

## v5.17.0 — Task builder

*September 2026*

- **Added:** Add tasks from 103 preset tasks drawn from all eight workflows, or write your own, marked CUSTOM.
- **Added:** Delete tasks, with confirmation. Every addition and deletion is written to the audit log.
- **Unchanged:** New cases still start with their workflow's own task list.

## v5.16.0 — Code audit

*September 2026*

- **Changed:** Full code audit: no inline event handlers, no `eval`, no debug logging, and every one of about 170 places that insert HTML checked for escaping.
- **Removed:** 36 unused translation entries, and a duplicated unsupported-browser check.
- **Changed:** Firefox and Safari users now see a notice that names their browser.
- **Added:** The seal-decryption function is documented and available to the standalone verifier.

## v5.15.0 — Save As, and protection against losing cases

*12 September 2026*

- **Added:** Save As: keep the cases you have and start writing them to a different file. Use it to move your work, or to keep a dated copy.
- **Added:** A file-state indicator in the Investigation Task header, showing which file the cases are being written to. It turns amber and reads "browser storage only" when no file is chosen. Clicking it saves immediately, or asks where to save.
- **Added:** On the first case you create, Cancerbero offers once to choose a file, explaining plainly that browser storage is lost if you clear browsing data or change machine.
- **Added:** Persistent storage is requested from the browser at startup, so cases are not evicted when disk space runs low.
- **Changed:** Save with no file open now offers to choose one, instead of reporting that no file is open.
- **Fixed:** The file-state indicator rendered blank because it was looked up before the header was placed on the page.

**Why:** Cases were held in browser storage unless the user found the File Storage card on the Cases tab. Anyone who cleared browsing data lost their work. Saving to a file was already supported and automatic; it simply was not visible where the work happens.

**Browser support** Writing directly to a file needs the File System Access API. Chromium browsers and the desktop build support it; Firefox and Safari fall back to Export JSON.

## v5.14.0 — Screen capture, and privacy tooling links

*12 September 2026*

- **Added:** Screen capture straight into a case. Capture in the Evidence section, choose a screen or window, drag a region. The image is fingerprinted with SHA-256 at the moment of capture, given a chain-of-custody entry, and written to the audit log. Nothing is uploaded.
- **Added:** Links of Interest gained a Privacy & Tooling group: Tor, three VPN providers with jurisdiction and audit status, Cloudflare WARP with its limitations stated, and three translation services. No endorsements and no affiliate links.
- **Added:** A "Your connection" card at the top of OPSEC, stating plainly that Cancerbero does not route or hide traffic, and listing what to check before sensitive research.
- **Fixed:** An incorrect URL for one of the VPN providers, caught before release.

**Why:** A screenshot attached after the fact can only be fingerprinted from the moment it was attached. Capturing inside the tool means the fingerprint and custody record exist from the instant the image was made, which is a materially stronger position if it is ever questioned.

**In the desktop build** Electron needs a display-media handler configured in the main process, or the Capture button does nothing. See the Packaging SOP.

## v5.13.0 — User Guide tab removed from the application

*12 September 2026*

- **Removed:** The User Guide tab, its landing page and the code behind it. The guide ships as a separate file and is sent alongside the application.
- **Removed:** 15 further translation keys and two stale style rules left behind by the guide.
- **Changed:** The application dropped to 1,742 KB. The tab bar is now eight tabs.

**Why:** Shipping the guide as its own document made the in-app copy redundant. Removing it took roughly 2,400 lines out of the file being worked on every day.

## v5.12.0 — User Guide moved out of the application

*12 September 2026*

- **Changed:** The complete User Guide now ships as a separate file, User_Guide_ENG_CAT_ESP.html, placed next to the application. The application dropped from 1,970 KB to 1,751 KB.
- **Added:** A compact guide landing page inside the app: a quick-start summary and a link that opens the full guide.
- **Added:** The standalone guide has its own language switcher (EN / CA / ES), light and dark themes, working section navigation and a print-friendly layout.
- **Removed:** 42 guide translation keys that no longer had any markup to fill, and the now-unused in-app guide navigation handler.

**Why:** The guide was 20,600 words and 15% of the file. Every code change meant scrolling past it, and translating it in place would have tripled the file. As a separate document it is easier to maintain, can be published as public documentation, and no longer weighs on the application.

**Translation in progress** Catalan and Spanish translations of the guide are being done in stages. Until a section exists in those languages the guide shows the English text with a notice. The application interface itself remains fully translated.

## v5.11.0 — Tamper seal and licensing

*12 September 2026*

- **Added:** The file now carries a SHA-256 seal of its own code. Injected event handlers and injected script elements are refused by the browser. Verified in a real browser, not assumed.
- **Added:** An on-screen notice, in three languages, shown when the seal does not match, explaining that a fresh copy fixes it and that case data is unaffected.
- **Added:** csp-hash.py, the tool that re-seals the file after an edit. Idempotent, writes a backup, refuses to run on anything unexpected.
- **Added:** User Guide section 1.4 explaining the seal to users in plain language.
- **Changed:** All 32 inline event handlers removed from the markup and replaced by one delegated handler; hover styling moved to CSS. This was the prerequisite for the seal.
- **Fixed:** The application advertised "Dual licensing implemented (Commercial + GPL-3.0)" and promised commercial buyers "no copyleft obligations". GPL-3.0 permits redistributing modified versions, the opposite of the intended terms. Corrected in all three languages.
- **Changed:** Licence terms aligned across LICENSE.md, the file header and the About & Legal screen: source-available rather than open source, no distribution of modified versions, a wider definition of commercial use, warranty and liability disclaimers, and Spanish governing law.

**Why:** Without the seal, code hidden in a page the tool reads, or in text pasted into a case, could run inside the application. With it, only the published code runs, and an altered file announces itself instead of running quietly.

**Not verified** Electron packaging could not be tested. Chromium honours the seal and Electron uses the same engine, so it should behave identically — confirm on the first packaged build.

## v5.10.0 — One place to work a case, and canvas data loss fixed

*12 September 2026*

- **Fixed:** Entity Canvas boards were stored outside the case and were not included in exports, so exporting a case and opening it elsewhere lost the link chart silently. Boards now live inside the case record and travel with every export, import and backup. Existing boards migrate automatically on first load.
- **Fixed:** A board and its case briefly shared the same data, so dragging a node altered the stored case without saving it. Both directions now copy.
- **Changed:** The OSINT Tools case drawer was retired. A case is now worked on in one place, the Investigation Task tab, which gained Timeline, Notes, Threat Analysis, Report and Log alongside Tasks, Evidence, Entities, Damages and Closure.
- **Changed:** A single click on a case row opens it. The double-click behaviour and the timing workaround behind it are gone, along with the internal juggling that kept the two surfaces from colliding.
- **Added:** A "Close case" action that detaches the active case without deleting anything.
- **Fixed:** Restored a shared status-change function removed with the drawer, which had silently broken the status strip.
- **Changed:** User Guide sections 6.3 and 6.3b rewritten; every stale reference to the drawer corrected.
- **Removed:** Eight unused translation keys and the dead drawer code: tab bar, header, body dispatcher and resize handling.

**Why:** The same case data appearing in two surfaces was confusing for users and fragile in code: both used the same renderers, so only one could safely exist at a time. Removing the drawer deleted more code than the new sections added.

## v5.9.0 — Risk and threat intelligence reports

*12 September 2026*

- **Added:** Agent - Intel Search section 2: a sourced risk and threat report on a business or an individual, in either direction — due diligence (risk posed by the subject) or protective (threats facing the subject).
- **Added:** A mandatory declaration before any search runs: purpose, GDPR article 6 lawful basis, a necessity statement and an authorisation confirmation, all written to the case audit log before the first search.
- **Added:** Identity resolution on every finding (matched by identifier, strong circumstantial, or name only). Name-only findings are reported but never scored.
- **Added:** Source grading on the Admiralty scale, separating source reliability (A–F) from information credibility (1–6).
- **Added:** Risk levels computed by the application on a fixed 5×5 likelihood × impact matrix. The model supplies only the two ordinals and its reasons; a risk with no sourced, identity-matched finding behind it is reported as "not rated".
- **Added:** Exclusions by instruction: special categories of personal data, anyone under 18, and hacked or leaked sources. Exposed personal data is described by category and location, never reproduced.
- **Changed:** Agent - Intel Search reorganised into two clearly separated sections.

**Why:** The previous risk profile covered companies only, let the model invent a score with no rubric, and never checked cited links. The rebuilt version follows professional online-investigation practice and keeps scoring out of the model’s hands.

## v5.8.0 – 5.8.1 — AI Reports rebuilt around the case, and the Claude Opus 5 upgrade

*11 September 2026*

- **Changed:** AI Reports now works only on the active case, and reads everything in it automatically: case record, tasks, timeline, notes, evidence and custody, damages, actors and correlations, threat analysis, entity canvas and audit log.
- **Added:** A numbered fact sheet. The AI must cite fact numbers for every factual sentence, and every citation is checked; citations to facts that do not exist are flagged.
- **Added:** An executive summary drafted from the case record, which the analyst edits before generating.
- **Changed:** Format and AI settings merged into one card.
- **Changed:** Exports now contain the AI report, a provenance block and the exact fact sheet the AI was given. The generation is recorded in the case audit log with provider, model and a fingerprint of the report text.
- **Fixed:** The Exposure column and money indicators were always empty, because three financial fields were missing from the case index. Existing case files repair themselves on load.
- **Fixed:** Worklist filter buttons were also bound to the OSINT Tools sidebar; Attribute Intelligence sorted backwards; language changes did not redraw the case views.
- **Changed:** Model updated to Claude Opus 5, with a token ceiling that accounts for its thinking, and a shared web-research runner that continues paused searches and caps each run at 25 searches.
- **Added:** A source check on agent reports: every cited link is compared with the URLs the searches actually returned.

**Why:** The previous version assembled reports from workspace activity rather than the case, three include options did nothing, and AI text had no link back to the evidence. Citations plus an appended fact sheet make an AI report checkable.

## v5.7.2 – 5.8.0 — Investigation Task, Attribute Intelligence and the Cases dashboard

10–11 September 2026

- **Added:** The Investigation Task tab: a full-width workspace for the active case, with a status strip, section navigation, next actions, case state and linked cases.
- **Changed:** Attribute Intelligence moved from Cases to the Indicator Pivot tab, below the pivot and always visible. Clicking a value loads it into the pivot above. All of its text is now translated.
- **Added:** Cases dashboard: an "Awaiting review" tile, status filter chips, a "/" shortcut to focus search, a last-activity line under each case, and a weekly chart of loss recorded against loss prevented.
- **Removed:** The Checklist tab from the case drawer; the task list lives in Investigation Task.
- **Fixed:** Clicking a row in Attribute Intelligence never opened the Actors view; Attribute Intelligence was hard-coded in English; a stray closing tag in the Cases markup; an empty User Guide card that nested nine sections inside it; and an unclosed wrapper element.

**Why:** Cases could only be worked through a narrow drawer, and cross-case intelligence sat on the wrong tab. This cycle gave the case a proper workspace and put indicator analysis where indicators are analysed.

Process — after you edit the file

Files delivered to you are already sealed. Run this only when you change the file yourself, then open it once to confirm it starts before distributing it.

python3 csp-hash.py Cancerbero.html

CANCERBERO

**Registre de canvis**

12 September 2026 · Albert Planas · CA

Tots els canvis fets a Cancerbero en aquest cicle de desenvolupament, els més recents primer. Les entrades descriuen què ha canviat i per què, de manera que el raonament perdura encara que el codi evolucioni.

*Entries for versions between v3.0 and v5.7.1 were not recorded.*

## v3.0

*July 2026*

- CLI Toolbox — copy-to-run command builder for 14 open-source OSINT CLIs (Sherlock, Maigret, theHarvester, SpiderFoot, PhoneInfoga, ExifTool…)
- AI Reports: private on-device model support (Ollama / LM Studio); new EU, International and Spanish informe pericial modes; per-provider data-flow notice
- Website Analyzer: recalibrated AI-content scoring, Proxy-only OPSEC mode, favicon-hash clone pivot (Shodan/FOFA), optional Claude deep analysis
- Agent Search rebuilt with grounded search plans, citations and confidence tags
- Prompt Builder: subject-type-aware sources and trilingual output
- New "General Investigation" default case workflow with a short, universal checklist
- Reliability: instant note / evidence / timeline / actor rendering; debounced auto-save; Reverse Image Search clipboard fix
- Social Media refreshed — added WhatsMyName, IDCrawl, Instant Username, Epieos, LeakRadar and a multi-paste-site dork; removed dead services (Nitter, psbdmp…)
- Licensing: fixed pricing removed (commercial licensing on request), donation links added, "AS IS" warranty and "not legal advice" clauses; all features unlocked (no tiers)
- About & Legal fully translated (English / Català / Español); User Guide expanded (Local AI Models, CLI Toolbox)
- Sidebar reorganised (Tools group moved up); attribute-XSS hardening (escAttr / safeImgSrc)

## v2.1

*February 2026*

- Licensing implemented (commercial + source-available free use)
- In-app User Guide added (no server required)
- Verification Workflow collapse animation fix
- CIDR URL encoding hardened (encodeURIComponent)
- HTML comment structure corrected

## v2.0-SECURE

*February 2026*

- SRI integrity hashing on CDN resources
- Enhanced URL validation (XSS protection)
- Privacy notice modal on first visit
- Improved popup blocker detection
- PDF report export functionality
- About & Legal section added
- MIT License documentation
- Updated branding to Cancerbero
- Icon updates (forensics, search)

## v1.0

*Initial release*

- Core OSINT search across 14 categories
- 166+ tool integrations
- Encoding/decoding utilities
- Geo intelligence features
- Investigation logging
- Document forensics
- Halo HUD themed interface
