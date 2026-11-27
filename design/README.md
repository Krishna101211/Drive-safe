# DriveSafe design

The approved design for the DriveSafe **Android app** and **website**, chosen step by step by the team.
**Read [DESIGN_RULES.md](DESIGN_RULES.md) before building or changing any screen.**

| File | What it is |
|---|---|
| [DESIGN_RULES.md](DESIGN_RULES.md) | The rules every screen must follow: colours, fonts, icons, components, flows, words, accessibility |
| [tokens.css](tokens.css) | The colours, fonts and sizes as CSS variables, ready to use in code |
| [app/](app/) | Screen images for the Android app |
| [website/](website/) | Screen images for the website |

## Android app

**Inside the app:** off, on/listening, yes/no confirm, hand-off, didn't understand
![Inside the app](app/01-inside-the-app.png)

**App minimised:** the island stays on top of the home screen, Telegram, Maps, the dialer and the delivery app
![Island over other apps](app/02-island-over-other-apps.png)

**First-time setup:** voice-led chat
![First-time setup](app/03-first-time-setup.png)

**How DriveSafe works across apps:** storyboard
![Across apps](app/04-across-apps-flow.png)

## Website

**Drive states:** off, on/listening, confirm, hand-off, didn't understand
![Website drive states](website/01-drive-states.png)

**Landing page**
![Landing page](website/02-landing-page.png)

## Decisions so far

| Step | Choice |
|---|---|
| Colours | Monsoon Light (ivory, indigo ink, leaf green, mango) |
| Font | Yatra One (logo, headlines) + Hind (body, Hindi) |
| Icons | Bold filled colour discs |
| Mic | Breathing orb with a halo of voice bars |
| On/off | One big switch under the orb |
| Home | Big mic + dock |
| Floating mic | Top island over other apps |
| Confirm | Bottom sheet with ना / हाँ |
| Hand-off | Sheet turns green |
| Error | Orb turns mango |
| Setup | Voice-led chat |
| Website | "Just say it." voice stage, same switch and states as the app |

The website (`src/ui/`, 27 Nov) follows this design. The backend sends the screen data (`ui` in every `/api/v1/turn` response: card, hand-off, status, try-saying) so the Android app shows exactly the same thing. Hinglish is understood under both हिन्दी and English.
