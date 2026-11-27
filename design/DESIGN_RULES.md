# DriveSafe design rules

These are the rules that keep DriveSafe's design consistent across the **Android app** and the **website**.
Every screen, pull request and new feature must follow them. If a rule has to change, discuss it with the team first,
update this file in the same pull request, and refresh the images in [`app/`](app/) and [`website/`](website/).

> Who we design for: delivery partners and cab drivers in India, **including riders who rarely read or type**.
> The mic is the product. Everything else gets out of the way.

---

## 1. Principles (never break these)

1. **The mic is the hero.** The mic orb is the biggest thing on every DriveSafe screen. Nothing competes with it.
2. **One switch, one mic.** The rider turns DriveSafe on and off with **one ON/OFF switch under the orb**. No other "start" buttons.
3. **Voice first, tap always works.** Everything voice can do, a tap can do too: yes/no buttons, "try saying" chips, setup chips.
4. **The app speaks first and the rider just answers.** There are no command words to learn and no typing anywhere in the flow.
5. **Show what we heard.** The rider's words appear live at the top as they speak ("आपने कहा · You said").
6. **Never act without a हाँ.** Navigation to a spoken place, calls and messages always wait for a yes. Saved places and "customer" may skip the question.
7. **One हाँ is enough, and nothing happens without it.** *(Changed 27 Nov by team decision.)* After the rider says or taps
   हाँ on the yes/no card, the **Android app places the call itself** (ACTION_CALL) and **sends the message as SMS
   itself**. Telegram opens with the message typed as the alternative. The **website** can't place calls (no browser
   can), so there the dialer / Telegram opens filled in and the rider taps.
8. **Honest about limits.** DriveSafe opens other apps; it never claims to control, freeze or close them.
9. **Same design on app and website.** The website has the same switch, orb, transcript, yes/no card, hand-off and error states, because the app calls the same backend.

## 2. Colour: "Monsoon Light"

Use only these colours. They are also available as CSS variables in [`tokens.css`](tokens.css).

| Token | Hex | Use |
|---|---|---|
| `--ds-ivory` | `#FBF7F0` | App and website background |
| `--ds-white` | `#FFFFFF` | Cards, sheets, dock |
| `--ds-line` | `#E6DFD2` | Borders and dividers |
| `--ds-ink` | `#1B1B2F` | Main text, the island, the Phone icon |
| `--ds-muted` | `#5B5B73` | Secondary text (7:1 on ivory) |
| `--ds-indigo` | `#4338CA` | Mic, listening state, primary buttons, highlighted words |
| `--ds-indigo-soft` | `#6366F1` | Telegram icon, orb blend |
| `--ds-leaf` | `#12A06A` | हाँ / yes, ON switch, success, Maps icon |
| `--ds-mango` | `#FFB627` | "Didn't understand" orb, delivery-app icon (with ink glyph) |
| `--ds-mango-text` | `#9A5B00` | Mango-coloured **text** (mango itself is too light for text) |
| `--ds-off` | `#D9D1C3` | OFF switch track, idle orb ticks |
| `--ds-slate` | `#5B5B73` | Bluetooth icon disc |

**Orb gradient (ON):** `radial-gradient(circle at 30% 25%, #A5B4FC 0%, #6366F1 30%, #4338CA 65%, #12A06A 100%)`
**Orb gradient (error):** `radial-gradient(circle at 30% 25%, #FFE3A3 0%, #FFB627 55%, #F59E0B 100%)`

Rules:
- Text must reach **4.5:1 contrast** (3:1 for text 24px and larger). Never put white text on mango; use ink.
- हाँ is always **leaf green filled**; ना is always **white with an ink outline**. They differ in fill as well as colour.
- Don't add new colours, gradients or dark themes without a design review.

## 3. Type

| Role | Font | Size / weight |
|---|---|---|
| Logo "DriveSafe" and English headlines | **Yatra One** | 28–76px, regular |
| Everything else, and **all Hindi** | **Hind** | 400 / 500 / 600 |
| Live transcript | Hind | 30px app, 44–46px website, 600 |
| Yes/no question | Hind | 32–36px, 600 |
| Helper text | Hind | 15–17px |

Rules:
- Hindi comes first, English second in a smaller, lighter line: `सुन रहा हूँ · Listening`.
- **Spoken replies follow the rider's language:** ask in English, hear English; ask in Hindi or Hinglish, hear Hindi.
  The हिन्दी | English switch sets the default and the screen labels.
- Never smaller than **14px** on a phone screen.
- Never use Yatra One for Hindi text or for long paragraphs.

## 4. Icons: "Bold filled"

- Every app is a **solid colour disc with a filled white glyph**: Maps = leaf, Call = ink, Telegram = soft indigo, Delivery = mango (ink glyph), Bluetooth = slate.
- Icon discs are at least **56px** in the app dock and 36px in compact rows.
- Never use emoji as icons. Never copy another company's logo; use our own glyphs.

## 5. Components

### Mic orb with voice halo
- A **112px orb** inside a ring of **20 voice bars** (196px box). Scale it up on the home screen (about 1.15–1.25×).
- **OFF:** white disc, grey mic, still grey ticks.
- **ON / listening:** gradient orb that breathes (scale 1 → 1.08, 1.6s) and glows; bars move with the voice.
- **Replying:** green orb, speaker glyph, slow bars.
- **Didn't understand:** mango orb with a "?" and still mango ticks.

### ON/OFF switch
- **132 × 62px** pill directly **under the orb**. ON = leaf track, knob on the right, "ON". OFF = `#D9D1C3` track, knob on the left, "OFF". Power glyph on the knob.
- Turning OFF stops listening, releases the mic and **removes the floating island**.

### Live transcript
- Top of the screen. The label is "आपने कहा · You said". The place or person is highlighted in indigo.
- While idle: "बोलिए… कहाँ जाना है?" in light grey. When OFF: "DriveSafe बंद है".

### Dock (app home)
- A white rounded bar at the bottom with 4 labelled discs: Maps, Call, Telegram, Delivery. It fades to 45% when OFF.

### Yes/no bottom sheet
- The home screen dims, and a white sheet slides up showing the place or person, the question ("शिवाजीनगर चलें?"), the hint "हाँ या ना बोलिए", and two **96px** buttons: ना (left) and हाँ (right).
- On the website it's a 680px card sliding up from the bottom centre.

### Hand-off (H1)
- After हाँ the sheet turns into a **green tick** with "रास्ता शुरू कर रहा हूँ" and a fallback button ("Maps खोलें" in the app, "Open Google Maps" on the website).

### Didn't understand (E2)
- Stay on the home screen: the orb turns mango, "फिर से बोलिए · Try 1 of 2", and a "Try saying" card of example phrases replaces the dock.
- After **2 failed tries**, say "रुककर फिर कोशिश करें" and stop asking.

### Floating island (app only)
- When the app is minimised and DriveSafe is ON, a **dark ink pill at the top of the screen** stays over every app (Maps, Telegram, dialer, delivery app, home screen).
- Idle: small pill with a mini orb, "DriveSafe ON" and a green dot. Tap = talk, hold = open DriveSafe.
- Listening: it grows to near full width with the live words and moving bars. It can ask yes/no inside itself.
- It must never cover the map's turn card; place it above it.
- It needs Android's "Display over other apps" permission, asked once during setup with a one-line reason.

## 6. Screens and flows

| Flow | Rule |
|---|---|
| **First-time setup (O2)** | Voice-led chat. Order: language (tap) → mic permission → bike or car (voice) → city (voice) → "stay on top" permission → "सब तैयार!". Skip on every screen. |
| **Home** | Top bar (logo + Bluetooth chip) → transcript → orb → switch → hint → dock. |
| **Command** | Speak → words appear → yes/no sheet → हाँ → green hand-off → the target app opens with the island on top. |
| **Calls and messages** | Yes/no card first ("Ramesh को कॉल करूँ?"). On हाँ the app calls / sends the SMS; the island says "कॉल लग रहा है · Calling" / "मैसेज जा रहा है · Sending SMS". Website: dialer / Telegram opens filled in. |
| **Website** | Opens on the "Just say it." voice stage with phrases floating round the orb. Same switch, same states. The top bar always shows mic status, **"Sarvam AI: key not set"** when the key is missing, and हिन्दी \| English. |

## 7. Words (voice and on screen)

- One short sentence per reply, **8 words or fewer** where possible.
- Questions are **yes/no only** while driving. At most 2 follow-up questions.
- Use the same simple words every time: "रास्ता" (not "navigation"), "कॉल वाला स्क्रीन" (not "dialer").
- What is on screen matches what DriveSafe says aloud.
- No made-up numbers or claims ("fewer accidents") in the app or on the website.

## 8. Accessibility and size

- Main buttons at least **72px** tall; yes/no **96px**; chips and secondary buttons at least **44px**.
- Every icon-only button has an `aria-label`. Use real `<button>` and `<a>` elements.
- Respect `prefers-reduced-motion`: switch off the breathing and bar animations.
- Colour is never the only signal: every state also has a word and an icon.

## 9. Changing the design

1. Propose the change with **options** (at least 2) and let the team pick. Don't redesign by yourself.
2. Update this file and the images in `app/` and `website/` in the same pull request.
3. The canvas with every screen and the playable prototype is the source of truth: ask the team for access.
