# Direct controls on phones and tablets ("Das Ding selbst ist der Knopf")

Building blocks of lane L9a for the widgets of lane L9. The object is the button: on a phone or tablet a widget whose
card is too small for its normal controls is controlled on its content itself (tap the avatar, drag on the lamp,
swipe over the cover). What does not fit becomes "+N" and opens a sheet, the only place that scrolls.

**The PC's panel never changes.** Every block below does nothing on the panel (role `panel`): `useControlStyle`
returns `"normal"` there without measuring, `useOnceHint` is never due, gestures only run where a widget renders its
direct variant. Each changed widget keeps a test "panel unchanged" and one per level on the device.

## The blocks

| File | Export | What it does |
| --- | --- | --- |
| `controlStyle.ts` | `controlStyle(role, deviceForm, setting, cardSize, needsForNormal)` | The pure decision `"normal" \| "direct"` (table in the file). |
| | `useControlStyle(widgetKind, ref, minNormalSize)` | Measures the widget's card and decides again on resize, turning, text size and setting changes. Marks the card `data-control-style` / `data-control-kind` on a device. |
| | `useControlStyleInfo(widgetKind, ref, minNormalSize) → { style, size }` | The same, plus the measured card box (null on the panel and before the first measurement). |
| | `controlModeOf(layout)`, `ROOMY_PHONE_CARD`, types `ControlStyle`, `CardSize`, `DeviceForm` | Helpers. |
| `useDirectGesture.ts` | `useDirectGesture({ onTap, onLongPress, onSwipe, drag, label, disabled, longPressMs })` | Tap, long press, drag along one axis or round the centre (`axis: "angle"`, the timer's dial), swipe; returns `surface`, `button`, `slider` props plus `dragging`, `dragValue`. |
| `PlusChip.tsx` | `<PlusChip count onOpen ref? />` | The "+N" button (44 px, „{n} weitere anzeigen“) that opens the sheet. |
| | `TAP_SLOP`, `SWIPE_MIN`, `LONG_PRESS_MS`, `stepValue` | Constants and the step rounding. |
| `EvenTiles.tsx` | `<EvenTiles title icon tiles last? live? sheet? onMore? />`, a tile is `{ names, detail?, node }` | Buttons of one rank (shortcuts, PC controls and actions, home switches): all of one size, filling the card, the last row in the middle, the rest behind "+N"; a card with room for one button is that button. `names` are the tile's wordings, the longest first; one breaks only between words. A long state has shorter wordings too (`FitLabel`, `DeckTile`'s `shortState`). `last` is a tile that gives way: it stands behind the others only where they lose nothing by it. `onMore`: "+N" leads elsewhere instead of to a sheet with all tiles. `evenGrid.ts` chooses columns, text and symbol for the card (pure), `remote/deviceTiles.css` draws them. |
| `FitList.tsx` | `<FitList kind entries spec title … />` | A list of texts: exactly as many whole entries as the card holds, side by side on a wide one, letters that fit, "+N" where it costs no entry, and the sheet with everything. What a widget gives stands at the top of the file. |
| | `listFit(box, count, spec, scale?, title?)`, `<FitRows>`, `<StatusFull>` | The pure count of columns and rows; every entry one below the other and the whole outage text, for a widget's own sheet. |
| `OnceHint.tsx` | `useOnceHint(id, enabled?) → { visible, dismiss }`, `<HintChip text onDismiss />`, `dismissHint(id)`, `hintSeen(id)`, `hintKey(id)` | A one-time hint per device in a slot the widget already has (never an overlay); the chip itself closes it, `dismissHint` after the gesture was used. |
| `../sheet/WidgetSheet.tsx` | `<WidgetSheet title subtitle? icon? headerExtra? returnFocus? onBack? onClose>` | The sheet: bottom on a phone, side panel on a tablet held across; focus trap, Escape, back, focus return. With `onBack` it shows a second level: a back button in its head, and every way back leads there first. |
| `../InfoCover.tsx` | `<InfoCover name title? onOpen ref? />`, `<InfoCue />` | A card that opens its sheet with a tap anywhere it has no other control: a transparent button over the card and the „›“ in its first line that shows it (weather, Discord). |
| | `sheetPlacement(width, height)`, `SHEET_BACK_EVENT`, `useInSheet()` | Placement rule, the Android app's back event, and whether a part is inside a sheet (drag axis). |

The device setting „Bedienung“ (`DeviceLayout.controlMode`: `"auto"` default, `"direct"`, `"buttons"`) is stored in
the device's layout, chosen in the device centre under „Anzeige“ and read by `useControlStyle`. Phones start direct,
tablets with the buttons; the measured card is the safety net in every mode.

## How a widget adopts it

1. **Decide.** Give the widget a constant with what its normal controls need in a card and call the hook with any
   element inside the card that the same component renders (it may appear later; the hook looks for it after every
   render of that component):

   ```tsx
   export const mediaNormalSize = { width: 280, height: 150 } as const;
   const root = useRef<HTMLDivElement>(null);
   const direct = useControlStyle("media", root, mediaNormalSize) === "direct";
   ```

   **Size unit:** the whole card box – `clientWidth × clientHeight` of the card (`.grid-stack-item-content`), its
   padding and title line included – in CSS px at `--font-scale` 1. On a device `--font-scale` is the layout's text
   size × the automatic text scale × 1.06 (`shell/theme.ts`); the hook multiplies your constant by the card's
   `--font-scale`. Measure the smallest card that still shows the normal controls without cutting or scrolling (phone
   fit bench), note its box and the page's `--font-scale` *s*, and enter box ÷ *s*.

2. **Render both levels.** `"normal"` is exactly what the widget shows today (on the panel it is always that).
   `"direct"` makes the content the control. Keep the direct part out of the panel's start: put it in its own file
   and load it with `lazyPart(..., inCard)` while the normal content stays in place (see
   `NotesDirect` in `../../NotesWidgets.tsx`).

   **CSS:** scope direct-only rules by the card's mark, `.grid-stack-item-content[data-control-style="direct"] …`,
   and never let a compact stage hide the normal buttons while the card says `[data-control-style="normal"]`: lane
   L4's container-query stages and fit levels (`remote/fitLevel.ts`) must exclude
   `[data-control-style="normal"]` from rules that hide controls (or hide them only under `[data-control-style="direct"]`),
   otherwise the hook shows "normal" and the stylesheet takes the buttons away.

3. **Gestures with their accessible way.** Spread `surface` on the touched element and `button` (tap) or `slider`
   (dragged value) on a real control. Every long press also needs a visible or screen-reader button for the same
   action, every swipe real "previous/next" buttons. A tap-only control is one element (`{...g.surface}
   {...g.button}` on a `<button>`). A control with a value and a tap (the lamp) never puts a `<button>` inside the
   `role="slider"` element: `surface` goes on a role-less wrapper, the slider and the button are siblings in it:

   ```tsx
   const g = useDirectGesture({ onTap: toggle, onLongPress: openDetails, label: t("Schreibtischlampe schalten"),
     drag: { axis: "y", value, min: 0, max: 100, step: 1, label: t("Helligkeit Schreibtischlampe"),
       valueText: (v) => t("{v} Prozent", { v }), onChange: preview, onCommit: send } });
   <div className="lamp" {...g.surface} style={{ ...g.surface.style, "--fill": `${g.dragValue ?? value}%` }}>
     <div className="lamp-level" {...g.slider} />
     <button {...g.button} aria-pressed={on}>…</button>
   </div>
   ```

   Pictures inside a surface (avatars, covers) get `draggable={false}` and `alt=""` where the surface names them: a
   mouse would start dragging the picture and Safari would offer it to save. The surface style already turns off text
   selection and the iOS callout (`WebkitTouchCallout: "none"`); keep `surface.style` when merging your own style.

   The tap is the element's click (one activation, no ghost click). A drag starts only along its axis, a swipe only
   sideways; moving the other way first leaves the touch to the page or the sheet. Sideways gestures carry
   `data-direct-sideways`, so the page swipe passes them by; surfaces with a long press carry `data-direct-hold`, so
   the phone page's rim hold (device sheet, 600 ms within 28 px of the edge) leaves them to their own long press.

   **One hook per surface.** Each gesture surface has its own `useDirectGesture`; never spread one hook's `surface`
   on two elements. A surface inside another one's (an avatar on a long-press card) takes the touches, taps and long
   presses that start on it and the outer one leaves them alone (each event acts once, innermost first) – so a drag or
   swipe of the outer surface cannot start on the inner one. Use a nested surface only when the inner part needs a
   gesture of its own (its own long press or drag).

   **Tap targets inside a swipe or drag tile: a plain `<button onClick>`, not a nested surface.** The tile's surface
   then still starts its swipe or drag when the finger lands on the button, and its click guard swallows the button's
   click after a swipe or drag; a plain tap on the button runs the button (the tile's own `onTap` leaves clicks of a
   control inside it alone). Give the button a name and 44 px:

   ```tsx
   // A cover inside a swipeable media card: tap the cover = play/pause, swipe the card (also on the cover) = next/previous.
   const card = useDirectGesture({ onSwipe: (step) => skip(step), label: t("Titel wechseln") });
   <div className="media-card" {...card.surface}>
     <button className="media-cover" onClick={togglePlay} aria-label={playing ? t("Pause") : t("Abspielen")}>
       <img src={cover} alt="" draggable={false} />
     </button>
     <button onClick={() => skip(-1)} aria-label={t("Vorheriger Titel")}>…</button>
     <button onClick={() => skip(1)} aria-label={t("Nächster Titel")}>…</button>
   </div>

   // (How a button inside a dragged surface works. A real volume always uses the one fader, ../fader/Fader.tsx.)
   // An app icon inside a volume tile: drag up/down on the tile (also on the icon) = volume, tap the icon = mute the app.
   const tile = useDirectGesture({ drag: { axis: "y", value, min: 0, max: 100, label: t("{app} Lautstärke", { app }),
     onChange: preview, onCommit: send } });
   <div className="volume-tile" {...tile.surface}>
     <div className="volume-level" {...tile.slider} />
     <button className="volume-app" onClick={toggleMute} aria-pressed={muted} aria-label={t("{app} stummschalten", { app })}>
       <img src={icon} alt="" draggable={false} />
     </button>
   </div>
   ```

   **drag + onSwipe:** with a vertical value, moving sideways first is the swipe (e.g. a cover: volume up and down,
   next title sideways; touch-action `none`). With a horizontal value the drag takes sideways and the swipe never
   comes – give that widget previous/next buttons instead.

   **Values in a sheet go sideways.** The sheet's body scrolls up and down, so a vertical drag there would fight the
   scrolling. Decision: rows inside a sheet use `axis: "x"`; a card (never scrolls) may use `"y"`. `useInSheet()` says
   where a part is: `drag: { axis: useInSheet() ? "x" : "y", … }` (draw the fill to match).

4. **"+N" and the sheet.** What does not fit the card becomes a "+N" button (44 px) that opens `WidgetSheet` with
   everything; the same gestures apply inside. **A list of texts (notes, news, appointments, notifications) uses
   `FitList`** and says only what one entry needs; it is the same at every size, so such a widget passes
   `asked: true` with its normal size (`controlStyle.ts`). **Buttons of one rank use `EvenTiles`.** Both count what fits,
   keep the last place for the chip and open the sheet; only a widget that draws neither shows `<PlusChip>` itself:

   ```tsx
   {hidden > 0 && <PlusChip ref={moreRef} count={hidden} onOpen={() => setOpen(true)} />}
   {open && <WidgetSheet title={channel} returnFocus={moreRef} onClose={() => setOpen(false)}>…everyone…</WidgetSheet>}
   ```

   Pass `returnFocus` (Safari does not focus a tapped button). Render the
   sheet (and any dialog) as a sibling of the gesture surface, not inside it: React passes a portal's events up the
   component tree, so a sheet inside a long-press surface would bubble into it. The hook ignores events whose target
   lies outside its element in the page and the sheet stops its events, but a sibling keeps it obvious.

5. **Rights.** Check the device's right before acting (`useLinkState()`); without it a tap shows the way to it
   (`useContext(RefusalTextContext)?.(method)` in a toast) instead of sending. The preview (role `preview`) shows the
   direct controls but never sends.

6. **Hint once – never over the content.** A hint must not cover what it explains, so there is no overlay: ask
   `useOnceHint(id, direct && allowed)` and put `<HintChip>` into a slot the card already has, normally the head line's
   subline or count, which the chip replaces while it is due. The chip is a button (44 px through the head line, the
   full sentence as its name, its text may end with "…") and closes the hint for good; call `dismissHint(id)` when the
   gesture was used. The chip is its own control even inside a gesture surface (e.g. a title line that opens the
   sheet on tap): its press, hold and tap stop at the chip, so tapping it closes the hint and never plays, opens or
   holds the surface around it. Example (media: the artist line under the title is the slot; the title line is a tap
   surface that opens the sheet):

   ```tsx
   const hint = useOnceHint("media-cover", direct && allowed);
   const title = useDirectGesture({ onTap: openSheet, label: t("Warteschlange und mehr") });
   <div className="media-title" {...title.surface}>
     <strong>{song}</strong>
     {hint.visible ? <HintChip text={t("Tippe auf das Cover zum Abspielen.")} onDismiss={hint.dismiss} /> : <small>{artist}</small>}
   </div>
   ```

## The reference: the own Discord avatar mutes the microphone

`Person` with `own` in `../../discord/Stage.tsx` (the same part on the page, in the window and the sheet, and on a card while nobody
else is in the call; else a card has the own picture on the large key), on the PC and on a device:

- A real toggle button over the face and the name (at least 44 px, `aria-pressed`, name „Mikro stumm – Demo (du)“).
- `useOwnVoice(discord)` (`../../discord/ownVoice.ts`) keeps the flips in a tiny store, `{ value, basis }`, that every place
  reads: the face's badge, the large key, the face in the sheet follow the tap at once from one source. A flip is spent as soon
  as the pushed state moves on; mounting or unmounting a switch never resets it. What the key says and what a tap lifts –
  Discord's mute, its sound, the microphone of Windows – comes from `../../discord/micTruth.ts`.
- It sends `discord.action { action: "mute" | "deafen" }` only with the right „Discord bedienen“ (and „Bedienen“), and
  `audio.set` for the microphone of Windows only with „Bedienen“; without it a tap shows the way from `RefusalTextContext`, and a
  tap that would solve only half of it does nothing. The preview never sends.
- Tests: `../../discord/ownVoice.test.tsx`.

A device has a Discord card of its own, `remote/DiscordCard.tsx`, with one arrangement for every size
(`remote/discordPlan.ts` reckons it from the measured card, pure and tested in every size): the head line, the people, and
three keys that never move – the microphone, the widest, the sound, and leaving the call or, outside one, joining a voice
channel. The people are `Stage`: round faces as large as the room lets them be (`../../discord/facesPlan.ts`), each a button of at
least 44 px whose tap mutes that person for you (`discord.action { action: "userMute", id, mute }`) and a second one takes it back;
nobody has a volume of their own. Your own picture is on the microphone's key, so your face is among the others only while nobody
else is there. "+N" opens the menu with everyone. Leaving shows „Wieder beitreten“ in the
toast and, for the rest of the minute the host allows it, as the first favourite. The favourites are `Near`
(`../../discord/Channels.tsx`) with who sits in them. All of it looks the same with the setting „Knöpfe wie am PC“. A one-time
hint for the other people stands below the channel's name, in the place of how many are there.

The head line opens the Discord menu (`../../remote/DiscordSheet.tsx`) on every size and in a call too: its button is an
`InfoCover` under everything else that can be tapped. Outside a call the third key and „Alle Server“ (the last place) lead
there as well. First level: the people, the PC's favourites, the servers (from 13 on with a search field); a server leads to
its voice channels (`onBack`), each to join or switch to, with a star that keeps it as a favourite of the PC. The host's
actions are `servers`, `channels`, `join`, `favorite` and `favorites`; every id is a handle of one session (`sessionAt`), so a
new one reads again and nothing is ever asked with an old handle (`../../remote/deviceDiscord.ts`). A device without the right
gets no menu, at most the list of people; the preview shows the menu without servers and asks for nothing. Tests:
`../../remote/deviceDiscordCall.test.tsx`, `../../remote/deviceDiscord.test.tsx`, `../../remote/deviceDiscordSheet.test.tsx`,
`../../remote/discordPlan.test.ts`.

## For the widget lanes

- **Texts:** German in `t("…")`; English in a locale file of your own, `src/ui/src/locales/en-direct-<lane>.ts`
  (`export const enDirect<Lane>: Record<string, string> = { … }`), imported and spread in `en.ts` beside `enDirect`. A
  text only the PC's device centre shows goes into the lazy `en-remote-pc.ts` (and the module imports it). Never put a
  `t("…")` literal into a comment (the catalog test reads comments too). One German word with a second meaning in one
  place: `tIn("<id>", "<text>")` with the key `"<text>@<id>"` (ASCII id).
- **Panel unchanged:** each widget keeps a test that renders it with the role `panel` and finds no direct control,
  no mark on the card and no hint; and one test per level on a device (`asRole` from `src/test/roles.ts`).
- **Discord head:** the lines above are integrator request 6 (they touch lane L4's `RemoteWidgets.tsx`).
