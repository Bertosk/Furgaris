# Furgaris

**Case management for online investigations that runs on your own computer: no account, no server, nothing in the cloud.**

This is case management + OSINT tool I built for investigators, analysts and researchers. Every online investigation starts the same way. A tab for WHOIS. Another for VirusTotal. Then social media, then a reverse image search. Twenty minutes later you have forty tabs, three windows, and notes in a text file you'll never find again.

The tools themselves are fine. What I kept missing was structure, and a way to answer the question that always comes at the end of a case:  *how do you know that?*

Furgaris is the tool I built to fix that.

---

## What it does

**Case management.** Open a case from one of eight investigation workflows, each with its own task list. Add your own tasks, set owners and due dates, keep notes and a timeline, and close cases with a recorded conclusion.

**A dashboard you can read in seconds.** How many cases are open, what's past due, what nobody owns yet, what's waiting for review, and what's gone quiet. Below that, a 12-week view: cases opened against closed, median time to close, the age of open cases, money lost against money prevented, and the caseload of each person on the team.

**Evidence you can defend.** Every file gets a SHA-256 fingerprint of its actual bytes, the same value `sha256sum` or any forensic tool produces. Each item keeps its own chain of custody, and every action goes into a hash-chained audit log, so any later change shows. In the desktop app the audit log is signed, and sealed exports and closed cases get a trusted timestamp (RFC 3161). You can also capture part of your screen straight into a case.

**Connecting cases.** When the same IP address, domain, email or file appears in more than one case, Furgaris shows you. The Indicator Pivot and the Entity Canvas help you see how cases relate. Inside a case, you can also record how its entities relate (a domain resolves to an IP, a person directs a company), each relationship with the source it rests on, and draw the case on the Entity Canvas. Furgaris also suggests where the same person, organisation or phone may have been entered twice; it never merges anything.

**Working with lists.** Import a list of calls, payments, contacts or links (CSV) into a case, see who is connected to whom and through which rows, and add what matters, with the file as its source. In the desktop app, **Batch check** looks up the registration, addresses, mail servers and certificates of up to 100 domains and IP addresses in one go.

**OSINT tools in one place.** A launcher for more than 150 open-source intelligence tools, plus an OPSEC checklist for investigating safely.

**Reports.** Case reports, a sealed export with a SHA-256 fingerprint to record outside your computer, so any later change to the file can be detected, and a structured expert report. Anyone can check a sealed export or an audit log with `Furgaris_Verifier.html`, a single page that works offline.

**Optional AI.** AI features use your own Anthropic API key, which the desktop app keeps out of the page. AI Reports, the note assistant and relationship proposals can also run on a local model (Ollama or LM Studio), so nothing leaves your machine. AI Reports cite the case facts they rely on. Every Claude run shows what it used and its estimated cost, and relationships the AI proposes stay proposals until you confirm them. **Read with AI** copies the text of an evidence image or PDF and lists what can be seen, with Claude or, for images, a local model; nothing can be masked in an image or PDF, so the app shows what will be sent first. Most tools also have an **Ask an AI** box that sends a short summary of their results to a local model, to Claude, or to Proton Lumo (copied and opened in your browser, no account needed). Before anything leaves your computer you choose how much is masked: nothing, private data only (emails, phone numbers, IBANs, tokens, query strings, internal IPs), or every IP, email, phone number, IBAN and token; the real values stay on your computer. A case marked TLP:RED never goes to a cloud AI. An answer can be saved to the case as a note. Anything AI writes is a draft for you to check, never a finding.

## What it isn't

It won’t investigate for you, and it doesn’t replace your judgement. It keeps your work organised and helps you show how you got to a conclusion.

---

## Download and install

**Windows:** download the installer from [Releases](https://github.com/Bertosk/Furgaris/releases).

Each release lists the SHA-256 checksum of every file in `SHA256SUMS.txt`. To check that the file you downloaded hasn't been tampered with, open PowerShell in your Downloads folder and run this, using the name of the file you downloaded:

```powershell
Get-FileHash ".\<installer file name>" -Algorithm SHA256
```

The result must match the checksum in `SHA256SUMS.txt` exactly. If it doesn't, don't run the file. (In 5.22.0 to 5.22.5, `SHA256SUMS.txt` also lists two update files that aren't attached, `RELEASES` and a `.nupkg`; ignore those two lines.) Once installed, **Security → Check for updates** shows whether a newer release exists, with its checksums.

**Upgrading from 5.21 or earlier?** The first start of 5.22 encrypts and converts your case database, and older versions can't open it afterwards. Before you upgrade, save your cases to a file (**Save As…** or **Export JSON**) and keep that copy until you've checked your cases in 5.22.

**Why does it say "browsersentinel"?** Furgaris was called BrowserSentinel until version 5.20. The installer's package name and the data folder (`%AppData%\browsersentinel`) keep that name on purpose, so updates find your existing install and your cases.

**About the Windows warning.** The installer isn't code-signed yet, so Windows may show *"Windows protected your PC"*. That's expected for unsigned software from an individual developer. Click **More info**, then **Run anyway**. If you'd rather not, that's a reasonable choice, and the option below doesn't need an installer.

**No installer?** Open the web copy at https://bertosk.github.io/Furgaris/Furgaris.html, or run `Furgaris.html` from a local web server (section 13 of the user guide shows how). It runs in Chrome, Edge, Brave and Firefox; Firefox can't save straight to a case file, so use **Export JSON** and **Import JSON** there. Safari isn't tested. A web copy has none of the desktop protections: its cases aren't encrypted, it doesn't read web pages, and there is no Security button.

**User guide:** `Furgaris_User_Guide.html`, in English, Catalan and Spanish. Download it and open it in your browser.

**Verifier:** `Furgaris_Verifier.html` checks sealed case exports and audit logs, offline. It's attached to each release. Use the one from 5.23.2 or later: earlier ones could report a genuine export as not valid, and did not notice an evidence file replaced before sealing.

### Try it with demo cases

Download [furgaris-demo-cases.json](https://bertosk.github.io/Furgaris/testing-guide/furgaris-demo-cases.json) (right-click, **Save link as…**), then in Furgaris go to **Cases → Import JSON** and choose the file. Ten fictional cases load, with indicators shared between them, so you can try the dashboard, the links between cases and the AI tools without real data. Delete them afterwards with the bin button on each row.

### Run it from this repository

To watch the desktop code run, clone the repository, then run `npm install` and `npm start`. From 5.22.6 on, a copy started this way keeps its data in `%AppData%\browsersentinel-dev`, apart from an installed Furgaris (`%AppData%\browsersentinel`), so it can't open or change your real cases. An older `main.js` uses the installed copy's folder: don't run one on a computer where Furgaris is installed. Installers can't be built from this repository; use the ones on the [Releases](https://github.com/Bertosk/Furgaris/releases) page.

---

## Your data

- Cases are stored **only on your computer**. In the desktop app they are encrypted, protected by your Windows account and, if you set one, an app passphrase. There is no Furgaris server, and I never see your data.
- Back up with **Save As** or **Export JSON** on the Cases dashboard; the file is encrypted with a passphrase you choose. If you lose your computer without a backup, your cases are gone.
- Data only leaves your machine when **you** act: when you use the AI features with a cloud provider (the app shows what is sent), when you open an external OSINT tool, when a tool checks a web page (directly, or through Tor or a proxy you set in **Security**), when you run a batch check (domain registries, Google DNS and crt.sh see what you ask about), when a sealed export or a closed case gets a timestamp (only a fingerprint is sent), or when you check for updates. Those websites see your searches and your IP address, like any website does.


---

## Tell me what works, and what doesn't

This is why the project is public. I want to know where Furgaris helps you, where it gets in your way, and what's missing.

- **On GitHub:** [open an issue](https://github.com/Bertosk/Furgaris/issues/new/choose) using the **Bug report** or **Usability feedback** template.
- **Not a GitHub user?** Email albertplanas@albertplanas.eu.
- **Want to test it properly?** The [tester's guide](https://bertosk.github.io/Furgaris/testing-guide/) takes you through every part in short sessions.

> **Never post real case data.** Issues on GitHub are public. Don't include names, personal data, real indicators from live investigations, API keys, or screenshots of real cases. Use the demo cases to show a problem.

Found a security vulnerability? Please don't open a public issue. See [SECURITY.md](SECURITY.md).

---

## Licence

Furgaris is **source-available, not open source**. You can read, audit and study all the code that runs: `Furgaris.html` is the whole app in one unminified file, and `main.js` and `electron/` are the desktop side. The development sources, the tests and the build tools are kept private, except `tools/seal.mjs`: `node tools/seal.mjs --check Furgaris.html` checks the file's seal (section 1.4 of the user guide; it needs Node.js).

It is **free** for personal use, self-learning, academic research and teaching, portfolio use, non-profit journalism in the public interest, and published security research.

**Commercial use needs a licence.** That includes use by a company, a public authority or law-enforcement body, or any organisation with paid staff.

Distributing modified versions isn't permitted. Full terms: [LICENSE.md](LICENSE.md). Licensing questions: albertplanas@albertplanas.eu

---

## Support

Furgaris is free for personal and non-commercial use. It’s completely optional, but it helps me keep working on it, you can support its development on [Ko-fi](https://ko-fi.com/albertslovakia). Entirely optional, and hugely appreciated.

---

## Author

Built by **Albert Planas**, an investigations and threat-intelligence practitioner.
[albertplanas.eu](https://www.albertplanas.eu) · [LinkedIn](https://www.linkedin.com/in/albert-p-90449816/)

Provided as is, without warranty. See the licence for details.
