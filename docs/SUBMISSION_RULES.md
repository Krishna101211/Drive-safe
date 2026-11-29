# Round 2 submission: rules and our checklist

Portal: https://hackos.scaler.com/wispr/ · **Deadline: 30 Nov 2026, 11:59 pm** (our own target: submit by 3 pm, see [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)).
**One submission only.** One team member submits for the whole team.

> Copied from the organisers' Round 2 FAQ, build requirements and submit form (29 Nov 2026), then checked against our repo.

---

## 1. The brief

- The **main task must be done by speaking**: something people in India do today by typing, tapping or filling forms, made to work by voice.
- Pick **one theme**: Public infrastructure and civic services · Healthcare access · Inclusive education · **Livelihoods and small business** · Everyday access for all.
- There is no common problem statement. The idea can extend Round 1 or be new. Round 1 only unlocks Round 2 and does not count towards the score.
- A **working prototype**, not a full product. Users must give input **by voice**.
- Any language or tech stack, **as long as it runs with Docker Compose**.
- Round 3 (the finale) keeps developing the **same idea**.

**Our choice:**
- **Theme:** Livelihoods and small business. Our users are delivery riders and cab drivers, whose income depends on driving safely.
- **Build type:** "An extension of my Round 1 idea".
- **Project name:** DriveSafe.

---

## 2. What we submit (3 required + 1 optional)

| # | Item | Rules | Rejected if |
|---|---|---|---|
| 1 | **Code on GitHub** | Public repo URL | Repo private, app doesn't start |
| 2 | **YouTube demo** | Public or **unlisted**, **≤ 3 minutes**, shows the product working | Private, longer than 3 min, Vimeo or Google Drive link |
| 3 | **Pitch deck** | **PDF**, ≤ **30 pages**, ≤ **10 MB**. **Only the text is read, not the images** | Not a PDF, too big |
| 4 | Live link (optional) | Public URL, same prototype as the repo, reachable during evaluation, no login. Small bonus. Never a reason to fail | — |

### How submitting works
- Drafts can be edited until someone clicks **Submit**. A draft never submitted is **submitted automatically at the deadline**.
- After Submit, links and the deck are **checked within about a minute**.
  - **If a check fails** (repo not public, video private or too long…), the submission goes back to draft. The submitter gets an email and can fix it and submit again before the deadline.
  - **Once verified, it can't be changed.**
- Form fields:
  - extension of Round 1 or new idea;
  - project name;
  - theme;
  - state;
  - the 4 links/files;
  - 4 tick boxes: repo public and starts without keys · video public/unlisted · deck is a PDF · rules read.

---

## 3. Code rules (they start our app from this code)

| Rule | Our status | To do |
|---|---|---|
| Repo is **public** | ❌ Created as **private** | Make it public before submitting (repo Settings → Danger zone → Change visibility) |
| Stays public until **Round 3 ends** if shortlisted, otherwise until **Round 2 results** | — | Don't make it private again |
| `docker-compose.yml` in the repo, app starts with **one command** | ✅ `docker compose up --build` (app + Postgres) | — |
| A port is open in compose and shows **our app**, not a default server page | ✅ `3000:3000`: FastAPI serves the website | Check it on a fresh clone |
| Starts and shows the main screen **without any keys** and **without a `.env` file** | ✅ All variables have defaults in compose (`${VAR:-…}`); keys default to empty → "key not set". Checked 29 Nov on a fresh clone without Docker (same build steps): main page 200, `/api/v1/speak` → "key not set", requests understood by rules | Run the real `docker compose up --build` once on a machine with Docker |
| `.env.example` lists **every** variable with placeholders | ✅ Present | Re-check against compose before submitting |
| **No real keys committed** | ✅ `git grep -n "sk_"` prints nothing | Run again before the final push |
| **Own code, written during the hackathon, about 300+ lines**; not a starter template | ✅ Thousands of lines: backend, web, Android, 219 tests | — |
| They clone the **default branch** (`main`) | ✅ `main` is the default branch and holds everything: backend, website, Android app, APK, docs | Keep pushing to `main` only |

**Organisers' tip:** have a friend download the code from GitHub and start it. If it works for them, it works for the judges.

### Fresh-clone test (do this last, on a clean folder)
```bash
git clone https://github.com/Krishna101211/Drive-safe.git ds-check && cd ds-check
# no .env file on purpose
docker compose up --build
# open http://localhost:3000 → the DriveSafe main screen, "key not set" where keys are needed
```

---

## 4. Demo video rules

- YouTube, **public or unlisted**, **3:00 or less** (aim for 2:45).
- Show the product **working**, with a live voice interaction.
- Our planned order (recorded on the OnePlus Nord):
  1. Problem in one line (10 s)
  2. First start: "Allow all" + spoken setup
  3. Navigation: "मुझे बाइक से हिंजवडी जाना है" → हाँ → Google Maps
  4. Change destination over Maps with the floating island
  5. Call: "Rahul ko call karo" → हाँ → call placed
  6. SMS: "मम्मी को बोलो खाना रख देना" → हाँ → SMS sent
  7. Ride: "Uber se Shivajinagar chalo" → Uber with the drop filled in
  8. Safety: "ना" cancels; nothing happens without हाँ
- Before recording:
  - make sure the Sarvam budget is not used up: raise `LIMIT_SARVAM_*` in `.env`, or set `deviceVoiceFallback: true` in `src/config/voice.ts`;
  - redo setup with the city Pune.
- Don't show phone numbers or contact details of real people on screen.

---

## 5. Pitch deck rules

**PDF, ≤ 30 pages, ≤ 10 MB. Judges read the words only, so every key point must be written as text** (a chart or screenshot needs a text sentence saying what it shows).

| Must cover | What we write |
|---|---|
| **Problem and solution** | Who has the problem (delivery riders, cab drivers) and how DriveSafe solves it by voice in Hindi, English and Hinglish, with nothing done without हाँ |
| **Who it is for, and how many** (addressable market) | Our users, and how many there could be. **Only sourced numbers**, with the source named in the text |
| **What it depends on** (third-party dependencies) | Sarvam (speech-to-text, voice), Groq (speech-to-text, LLM), Google Maps, Android dialer/SMS, Uber deep link. **For each: the cost or availability risk and our fallback** (e.g. Sarvam → Groq → the phone's own engine; daily budgets; rules work without the LLM) |
| **Launch plan** (go-to-market) | How we reach the first users and grow (e.g. rider communities, fleet and delivery partners, Play Store) |

Also worth adding in text: what is built and works today, safety and privacy, measured results (only numbers we really measured), the team, and links to the repo and video.

---

## 6. Final checklist (in this order)

- [x] README up to date: laptop + phone setup, test counts, background listening via the floating island
- [x] Everything on `main` (default branch) and pushed
- [ ] `git grep -n "sk_"` prints nothing; no `.env` in the repo
- [ ] Repo made **public**
- [ ] Fresh-clone `docker compose up --build` shows the main screen at http://localhost:3000 without `.env`
- [ ] Video recorded, ≤ 3:00, uploaded to YouTube as **unlisted** (or public); link opens in a private browser window
- [ ] Deck exported as **PDF**, ≤ 30 pages, ≤ 10 MB, all key points written as text
- [ ] Live link (optional) opens without login and shows the same prototype
- [ ] Form filled: extension of Round 1 · DriveSafe · Livelihoods and small business · state · links · deck
- [ ] All 4 tick boxes ticked → **Submit** → watch the email for a failed check
- [ ] After it's verified: freeze `main`, keep the repo public until results (or until Round 3 ends)
