# Direct controls on phones and tablets ("Das Ding selbst ist der Knopf")

Building blocks of lane L9a for the widgets of lane L9. The object is the button: on a phone or tablet a widget whose
card is too small for its normal controls is controlled on its content itself (tap the avatar, drag on the lamp,
swipe over the cover). What does not fit becomes "+N" and opens a sheet, the only place that scrolls.

**The PC's panel never changes.** Every block below does nothing on the panel (role `panel`): `useControlStyle`
returns `"normal"` there without measuring, `OnceHint` shows nothing, gestures only run where a widget renders its
direct variant. Each changed widget keeps a test "panel unchanged" and one per level on the device.

## The blocks

| File | Export | What it does |
| --- | --- | --- |
| `controlStyle.ts` | `controlStyle(role, deviceForm, setting, cardSize, needsForNormal)` | The pure decision `"normal" \| "direct"` (table in the file). |
| | `useControlStyle(widgetKind, ref, minNormalSize)` | Measures the widget's card and decides again on resize, turning, text size and setting changes. Marks the card `data-control-style` / `data-control-kind` on a device. |
| | `controlModeOf(layout)`, `ROOMY_PHONE_CARD`, types `ControlStyle`, `CardSize`, `DeviceForm` | Helpers. |
| `useDirectGesture.ts` | `useDirectGesture({ onTap, onLongPress, onSwipe, drag, label, disabled, longPressMs })` | Tap, long press, drag along one axis, swipe; returns `surface`, `button`, `slider` props plus `dragging`, `dragValue`. |
| | `TAP_SLOP`, `SWIPE_MIN`, `LONG_PRESS_MS`, `stepValue` | Constants and the step rounding. |
| `OnceHint.tsx` | `<OnceHint id text anchor? />`, `dismissHint(id)`, `hintSeen(id)`, `hintKey(id)` | A one-time hint per device, closed for good by its button or by `dismissHint` after the gesture was used. |
| `../sheet/WidgetSheet.tsx` | `<WidgetSheet title subtitle? icon? headerExtra? returnFocus? onClose>` | The sheet: bottom on a phone, side panel on a tablet held across; focus trap, Escape, back, focus return. |
| | `sheetPlacement(width, height)`, `SHEET_BACK_EVENT` | Placement rule and the Android app's back event. |

The device setting „Bedienung“ (`DeviceLayout.controlMode`: `"auto"` default, `"direct"`, `"buttons"`) is stored in
the device's layout, chosen in the device centre under „Anzeige“ and read by `useControlStyle`. Phones start direct,
tablets with the buttons; the measured card is the safety net in every mode.

## How a widget adopts it

1. **Decide.** Give the widget a constant with what its normal controls need in a card (CSS px at `--font-scale` 1,
   measured with the phone fit bench) and call the hook with any element inside the card:

   ```tsx
   export const mediaNormalSize = { width: 280, height: 150 } as const;
   const root = useRef<HTMLDivElement>(null);
   const direct = useControlStyle("media", root, mediaNormalSize) === "direct";
   ```

2. **Render both levels.** `"normal"` is exactly what the widget shows today (on the panel it is always that).
   `"direct"` makes the content the control. Keep the direct part out of the panel's start: put it in its own file
   and load it with `lazyPart(..., { frame: () => null })` while the normal content stays in place (see
   `VoiceGrid` in `../Discord.tsx`).

3. **Gestures with their accessible way.** Spread `surface` on the touched element and `button` (tap) or `slider`
   (dragged value) on a real control. Every long press also needs a visible or screen-reader button for the same
   action, every swipe real "previous/next" buttons:

   ```tsx
   const g = useDirectGesture({ onTap: toggle, onLongPress: openDetails, label: t("Schreibtischlampe schalten"),
     drag: { axis: "y", value, min: 0, max: 100, step: 1, label: t("Helligkeit Schreibtischlampe"),
       valueText: (v) => t("{v} Prozent", { v }), onChange: preview, onCommit: send } });
   <div className="lamp" {...g.surface} {...g.slider} style={{ ...g.surface.style, "--fill": `${g.dragValue ?? value}%` }}>
     <button {...g.button} aria-pressed={on}>…</button>
   </div>
   ```

   The tap is the element's click (one activation, no ghost click). A drag starts only along its axis, a swipe only
   sideways; moving the other way first leaves the touch to the page or the sheet. Sideways gestures carry
   `data-direct-sideways`, so the page swipe passes them by.

4. **"+N" and the sheet.** What does not fit the card becomes a "+N" button (44 px) that opens `WidgetSheet` with
   everything; the same gestures apply inside. Pass `returnFocus` (Safari does not focus a tapped button).

5. **Rights.** Check the device's right before acting (`useLinkState()`); without it a tap shows the way to it
   (`useContext(RefusalTextContext)?.(method)` in a toast) instead of sending. The preview (role `preview`) shows the
   direct controls but never sends.

6. **Hint once.** `<OnceHint id="media-cover" text={t("…")} anchor={ref} />` while the gesture is allowed;
   call `dismissHint(id)` after the gesture was used.

## The reference: the own Discord avatar mutes the microphone

`../DiscordDirect.tsx` (loaded lazily by `VoiceGrid` in `../Discord.tsx`):

- `VoiceGrid` calls `useControlStyle("discord", list, discordNormalSize)`. With `"direct"` it renders
  `<SelfMuteButton name={name} />` inside the own `.voice-avatar`; everything else stays as it was.
- `SelfMuteButton` is a real toggle button over the avatar (at least 44 px, `aria-pressed`, name
  „Mikro stumm – Demo (du)“) built with `useDirectGesture({ onTap, label })`. It draws the state badge itself,
  flipped at once; the pushed Discord state confirms or corrects it.
- `useDiscordSelfMute()` sends the existing `discord.action { action: "mute" }` only with the right
  „Discord bedienen“ (and „Bedienen“); without it a tap shows the way from `RefusalTextContext`. The preview never
  sends. The first time, `OnceHint` says „Tippe auf dich, um dein Mikrofon stummzuschalten.“ and the first tap closes
  it for good.
- Tests: `../discordDirect.test.tsx` (panel unchanged, phone direct, refusal shows the way, hint once, preview never
  sends, tablet normal, safety net).

After lane L4 the device's Discord card draws its people in `DeviceVoiceRoom` (`remote/RemoteWidgets.tsx`) instead of
`VoiceGrid`; the Discord part of lane L9 moves the three lines there (decide, render `SelfMuteButton` in the own
avatar) and builds the rest on it: tap another person (local mute), "+N" with the sheet, the red leave button, the
sound switch, favourites as chips.
