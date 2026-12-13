# Design

Dictora has one calm, high-contrast look for a bright OPD and a patient's phone. Pages are white, cards are a cool tint, and one blue marks actions and links. Navy marks the logo, the patient in the chair now and the consult's mic dock. Lime marks the microphone. Each other colour has one job too, and colour never carries a meaning alone.

## Tokens and the CSS check

`src/styles/tokens.css` holds the theme as CSS custom properties: colours, shadows, font families, type sizes, spaces, radii and motion. The other stylesheets use these tokens through `var()`:

- `src/styles/base.css`: element defaults, the focus ring, page transitions and reduced motion.
- `src/styles/components.css`: the shared components.
- `src/styles/fonts.css`: the self-hosted fonts.
- One stylesheet per page group, such as `src/styles/consult.css`, `src/styles/me.css` and `src/styles/print.css`.

`npm run css:check` (`scripts/css-check.ts`) reads each stylesheet under `src/` except `src/styles/tokens.css`. It fails on these values:

- a raw colour: a hex value, `rgb()`, `hsl()` or another colour function, or a named colour such as `white`;
- a `box-shadow` or `text-shadow` that is not a token;
- a `font-family` or `font` that does not use a token.

`transparent`, `currentColor` and the forced-colours system colours pass. CI runs the check on each push. To add a colour or a shadow, add a token to `src/styles/tokens.css` first.

## Colour roles

| Role | Tokens | Use |
| --- | --- | --- |
| Neutrals | `--c-bg`, `--c-surface`, `--c-surface-2`, `--c-line`, `--c-line-strong` | White pages, tinted cards, darker wells and hairlines. `--c-line-strong` marks the edges that a user must find, such as an input. |
| Ink | `--c-ink`, `--c-ink-2`, `--c-ink-3` | Text: main, quiet and faint. |
| Brand blue | `--c-primary`, `--c-primary-top`, `--c-primary-strong`, `--c-primary-tint` | Actions, links, focus and the current item. |
| Lime | `--c-record`, `--c-record-tint`, `--c-on-record` | The microphone: the live mic, its rings and its wave, and the mic button of the patient app. Never text. |
| Navy band | `--c-band`, `--c-band-2`, `--c-on-band`, `--c-on-band-2` | The logo, the patient in the chair now, the mic dock and the start-up cover. |
| AI draft | `--c-ai`, `--c-ai-tint` | Violet: a value that Dictora filled and the doctor has not confirmed. |
| Verified | `--c-verified`, `--c-verified-tint` | Green: confirmed, done, a live mode. |
| Check it | `--c-warn`, `--c-warn-tint`, `--c-warn-line` | Amber: a value that the doctor must check. |
| Stop | `--c-danger`, `--c-danger-tint` | Red: an allergy, a block, a risky action. |
| Info | `--c-info`, `--c-info-tint` | Slate: neutral facts. |
| Support | `--c-on-fill`, `--c-on-fill-line`, `--c-backdrop`, `--c-device`, `--c-mask` | Text on a fill, the layer behind a dialog, the phone frame and masks. |
| Paper | `--c-paper`, `--c-paper-ink` and the other `--c-paper-*` tokens | Printed documents: black on white in every look. |

## Type

- `--f-ui`: the Anek variable fonts, one per script. They are Anek Latin, Anek Devanagari (Hindi and Marathi), Anek Kannada, Anek Tamil, Anek Telugu and Anek Bangla, with Nirmala UI and `system-ui` as fallbacks.
- `--f-mono`: JetBrains Mono, for codes, queue numbers, times and doses (`.mono`, `code`).
- Body text: weight 450 (`--f-body-weight`) and line height 1.5.
- Headings: 87.5% width, weight 720, tracking `-0.02em`, line height 1.1 and balanced lines (`--f-head-stretch`, `--f-head-weight`, `--f-head-track`).
- Numbers: `.num` sets tabular figures with a slashed zero, and a number never wraps.
- Scale: `--t-xs` 13 px, `--t-sm` 15 px, `--t-md` 17 px (body), `--t-lg` 21 px, `--t-xl` 28 px, `--t-2xl` 36 px and `--t-3xl` 48 px. `--t-hero` is a fluid size for the start page.

`src/styles/fonts.css` loads the fonts from `@fontsource-variable` packages, so the app needs no font service. A browser downloads the font of a script only when a page uses it. `vite.config.ts` preloads the Latin font for the first frame.

## Space, shape and depth

- Space: `--s-1` to `--s-8` are 4, 8, 12, 16, 24, 32, 48 and 64 px.
- Radius: `--r-sm` is 8 px, `--r-md` is 12 px for inputs and rows, `--r-lg` is 20 px for cards and dialogs, and `--r-full` makes pills.
- Depth: cards are flat and tinted, with no border and no shadow. A white card on a tint gets `--ring`, a hairline inside the box that does not move the layout. Things that float use `--shadow`: menus, popovers, dialogs, toasts and the patient app's tab bar.
- Marks: a left edge has the same sense on every page: violet `--mark-ai`, amber `--mark-warn` and red `--mark-danger`.
- Width: the desk pages are at most 1200 px wide. On a laptop, the patient pages sit in a 390 px phone frame. At 760 px and narrower, they fill the screen.

## Components

The shared components are in `src/styles/components.css`, and their code is in `src/lib/` and `src/voice/`.

| Component | Class | Look and behaviour |
| --- | --- | --- |
| Button | `.btn` | A pill, at least 44 px tall (`.sm` 36 px, `.lg` 52 px), with blue text on the blue tint. `.primary` is the lit pill: a blue gradient with `--shadow-lit`. `.verified`, `.ghost`, `.outline` and `.danger` give the other tones. A press shrinks a button to 97%. |
| Arrow button | `.btn.cta` | An action that opens the next page or step. On hover, a round arrow grows in at the right. |
| Hold to confirm | `.btn.hold` | Green fills the button from the left over `--hold-ms` (900 ms). A release before the end runs the fill back. Enter or Space confirms at once. |
| Icon button | `.icon-btn` | A round 44 px button. It turns blue on the tint while it is on or while its menu is open. |
| Chip | `.chip` | A pill on `--c-surface-2` at `--t-sm`. The tones are the visit states (`.waiting`, `.in_consultation`, `.done`, `.no_show`), `.verified`, `.warn`, `.danger`, `.info` and `.ai`. |
| Badge | `.badge` | A small grey pill at `--t-xs`. The header shows the mode badges in one pill: Demo data, Live AI or Rules mode, and Cloud speech or Browser mic. A live mode is green. |
| Card | `.card` | `--c-surface`, `--r-lg` and 24 px of padding, with no border and no shadow. |
| Queue ticket | `.token` | A perforated ticket with the number in mono. `.live` is navy: the patient in the chair now. |
| Mic | `.mic` | A 96 px lit circle. `data-state` sets the look: blue at rest, lime with two rings for `listening`, navy with an arc that turns for `processing`, grey for `blocked`. |
| Mic dock | `.ddock` | The navy band at the foot of the consult: a 56 px mic, a label that says what a tap does, a live wave and a timer. `src/voice/mic-dock.ts` builds it. |
| AI draft marker | `.ai-text`, `.ai-tag`, `.ai-draft` | A violet dotted underline under each value that Dictora filled, a violet tag on the step ("AI draft" or "Rules draft"), and a violet left edge on a drafted block. An edit by the doctor removes the marker from that value. After confirm, a green "Doctor-verified" chip takes the place of the tags. |
| Safety flag | `.flag` | An amber or red strip under a medicine, with an icon and words. |
| Banner | `.banner` | "Doctor-verified record. AI-assisted transcription." under the header, with a green shield. |
| Toast | `.toast` | A dark toast at the bottom centre. The newest toast is in front, and the older toasts are inert. |
| Dialog and sheet | `dialog`, `dialog.sheet` | White, `--r-lg` and `--shadow`, over `--c-backdrop`. At 640 px and narrower, a dialog rises from the bottom as a sheet. |

Icons are Material Symbols Rounded (Apache 2.0) as inline SVG. `icon()` in `src/lib/dom.ts` draws them from `src/lib/icons.ts`, and a filled icon marks a state that is on. Three short earcons from Web Audio (`src/voice/earcons.ts`) mark the start and the stop of the mic and a finished action. The "Sound cues" switch in the header menu turns them off.

## Motion

- Curves: `--ease-out` for what arrives, `--ease-in` for what leaves and `--ease-io` for what moves on the screen. `--ease-sheet` moves sheets, `--ease-reveal` the arrow reveal, and `--spring` the segmented control and the switch.
- Times: `--m-fast` is 120 ms (press, hover), `--m-base` 200 ms (state changes), `--m-slow` 320 ms (panels) and `--m-page` 300 ms (pages).
- Pages crossfade through cross-document view transitions (`src/styles/base.css`).
- A new item rises 6 px and fades in (`.enter`, `.new-item`). Title words arrive one by one (`.reveal`), and changed numbers roll (`.roll`). A wrong answer shakes once (`.shake`), and a known shape shimmers while it loads (`.skel`).
- In the shared components, hover styles apply only under `(hover: hover) and (pointer: fine)`, so a tap leaves no hover state.
- The start-up cover is navy. The voice wave draws itself and "Dictora" wipes in, in less than 1.4 seconds (`src/lib/cover.ts`).

## Accessibility

- Focus: each control shows a 3 px blue outline on `:focus-visible`. A focused field also gets `--shadow-focus`.
- Touch: on a touch screen (`pointer: coarse`), buttons, chips, segmented buttons and selects are at least 48 px tall, and icon buttons are 48 px. A mouse keeps the compact sizes.
- Contrast: each tone colour reaches at least 4.5:1 on its own tint, and `--c-line-strong` reaches 3:1 on white. Lime never carries text.
- Colour never works alone. Badges and chips carry words, a safety flag has an icon and words, and the draft marker has a tag.
- Reduced motion: the motion tokens drop to 0 ms, and `src/styles/base.css` cuts each animation and transition to 1 ms. The mic shows still rings, and the start-up cover does not show.
- Large text: a "Large text" switch in the header menu and in the patient app's settings sets the root font size to 120%.
- Screen readers: the mic label is an `aria-live="polite"` region, and the mic button has `aria-pressed` and a label. The current page and the current consult step have `aria-current`. A number that rolls keeps a hidden plain copy, and text in the patient's language has its `lang` attribute.
- Keyboard: the pages use native `<dialog>`, popovers, `<details>` and form controls. F2 starts and stops the consult mic, and Enter or Space confirms a hold button at once. Older toasts are `inert`. After a re-render, `replace()` in `src/lib/dom.ts` puts the focus and the caret back on the same control.

More: [architecture.md](architecture.md) for the code layout, [product.md](product.md) for the screens and [the README](../README.md) for a quick start.
