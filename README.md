# ncsender-unit-input

Number fields for ncSender plugins that take any unit. Type a value in mm
or inches, whatever the machine uses, and it becomes the machine's units:

| Typed | Metric machine | Inch machine |
|---|---|---|
| `6.35` | 6.35 | 6.35 (no unit: already the machine's) |
| `1/4"`, `.25in`, `1-1/2"`, `1 1/2 in` | 6.35, 6.35, 38.1, 38.1 | 0.25, 0.25, 1.5, 1.5 |
| `6.35mm`, `0.635cm` | 6.35 | 0.25 |
| `8mm*2`, `1in+4mm`, `(1/4"+2mm)/2` | 16, 29.4, 4.175 | 0.6299, 1.1575, 0.1644 |
| `1,5mm`, `,25in`, `0,125in` (decimal comma; `1,000` is refused, as it may be a thousands separator) | 1.5, 6.35, 3.175 | 0.0591, 0.25, 0.125 |
| feeds: `100ipm`, `2540 mm/min`, `25mm/s` | 2540, 2540, 1500 | 100, 100, 59.0551 |

A dash with no spaces is a mixed number (`1-1/2` is 1.5); with a space it's subtraction (`1 - 1/2` is 0.5).

From QuickCut's `lib/unit-input.cjs` (the parser) and Spoilboard Toolbox (the
math), so every plugin reads fields the same way instead of keeping its own copy.

## Use

Bundled plugins (esbuild):

```js
import { wireUnitFields, textToMm, formatMm } from 'ncsender-unit-input';

const imperial = settings.unitsPreference === 'imperial';
// <input type="text" data-unit="length" min="0" value="${formatMm(thicknessMm, imperial)}">
wireUnitFields(root, { imperial: () => imperial });
// in your blur or focusout handler (change fires before the conversion):
const mm = textToMm(input.value, imperial); // null when unreadable
```

Plugins without a build: load or paste `dist/unit-input.global.js`; it sets
`window.NcUnitInput` with the same functions. Node tests: `require('ncsender-unit-input')`.

## API

- `parseUnitValue(text, isImperial, kind)`: typed text to a number in the
  machine's units (4 decimals in inches, 3 in mm). `kind` is `'length'` or
  `'feed'` (per minute). `null` when it can't be read.
- `unitValueProblem(text)`: why `parseUnitValue` refused a comma before
  exactly three digits (`1,000` may be a thousands separator), as a message
  for the operator: "1,000 could be 1000 or 1.000: write 1000, or 1,0 for a
  decimal". `null` otherwise.
- `textToMm(text, isImperial, kind)`: the same in mm (or mm/min).
- `formatMm(mm, isImperial)`: a mm value as field text in the machine's units.
- `displayToMm(v, isImperial)`, `mmToDisplay(mm, isImperial)`,
  `roundDisplay(v, isImperial)`: conversions; `displayToMm` gives back the
  shortest mm that shows the same (6 mm -> 0.2362 in -> 6 mm).
- `roundInches(inch)`: snaps a mm default to a shop size in inches
  (3 mm -> 0.125).
- `unitStep(kind, isImperial)`: a field's usual step in the units shown,
  `{ step, fine }`: a `'length'` 1 mm or 1/16" (fine 0.1 mm or 0.005"), a
  `'feed'` 100 mm/min or 5 in/min (fine 10 or 0.5), else 1 (fine 0.1).
- `wireUnitFields(root, { imperial, arrows = true, onStep })`: for every
  `input[data-unit]` under `root`:
  - leaving the field or Enter rewrites the text as a plain number and fires
    `input` (capture phase, so your own handlers see the number);
  - Up / Down step by `data-step`, else the unit's (`unitStep`: 1 mm or
    1/16", 100 mm/min or 5 in/min), Shift x10, Alt the fine step (0.1 mm or
    0.005"), Ctrl/Cmd 0.001, never under `data-min` / `min`; `data-integer`
    steps whole numbers.

  Use `type="text"`: a number input drops `1/4"` before JS sees it. Returns
  a function that removes the listeners. Arrows are left to `wireSteppers`
  on fields it wraps.
- `wireScrub(el, { imperial, stepOf, pxPerStep = 4, startOf, onStep, onCommit, events = true, css = true })`:
  hold and drag on a number field to change it, like a slider handle:
  - right or up is more, left or down less; a click without a drag still
    puts the cursor in the field to type;
  - a finger or pen drags sideways only, like a range slider on a phone: a
    touch that starts mostly up or down scrolls the page and changes
    nothing; a drag the browser cancels puts the value back and commits
    nothing;
  - one step (`stepOf`'s, else `data-step`/`step`, else the unit's) per 4 px;
    the further from where the drag started, the faster (double per 80 px, up
    to 16x); Shift is a tenth of that. The value stays on whole steps and
    inside the limits, and turns back at once after passing one;
  - a drag on a blank field starts from 0, or from `startOf(el)` (a blank
    that means "auto" can start from the auto value);
  - only the pointer that started a drag moves it (a second finger doesn't);
  - each change fires `input` and calls `onStep(el)`; the release of a drag
    that changed the value fires `change`, then calls `onCommit(el)`.
    `events: false` fires no events, only the callbacks.

  Adds `SCRUB_CSS` once (`cursor: ew-resize`, `touch-action: pan-y` on
  `input[data-scrub]`, so the page scrolls up and down from a field;
  `css: false` to style it yourself). Returns a function that takes it off
  the field.
- `wireSteppers(root, { selector, imperial, stepOf, onCommit, nameOf, scrub, startOf, css = true })`: `-` value `+`
  buttons around number fields for a touch screen, as ncSender's probe
  dialog. For every field matching `selector` (default
  `input[data-unit], input[data-step]`):
  - the buttons take no keyboard focus, so Tab still goes from field to field;
  - a press steps to the next whole step (4.3 -> 5), holding repeats faster,
    Up / Down step too (Shift x10); typed units are read first;
  - each step fires `input`; the end of a press (a release, an arrow key, a
    click with no pointer) that changed the value fires `change`, then calls
    `onCommit(el)` (a press that changed nothing fires neither);
  - a touch that starts on a button and turns into a scroll changes nothing:
    the value goes back (with an `input`) and no `change` fires;
  - `-` or `+` on an empty field steps from 0 (clamped to the limits), not
    to the minimum; on a field where blank means something (`data-blank-ok`,
    or `blankOk: true` from `stepOf`), `-` leaves it blank;
  - step and limits from `stepOf(el, imperial) -> { step, min, max, blankOk }`
    (in the units shown), else `data-step`/`step`, `data-min`/`min`,
    `data-max`/`max`; with no step, the unit's (`unitStep`: 1 mm or 1/16",
    100 mm/min or 5 in/min, else 1);
  - the buttons are disabled with the field, when it's read-only (hidden
    then: `.nc-step.is-readonly`) and at its limits;
  - they're named after the field's label ("Increase Bit Diameter"): its
    `<label>` (menus and buttons in it left out), `aria-labelledby`, else
    `aria-label`; renamed with it on `refresh()`. `nameOf(el)` returning a
    name overrides that (a label that is a menu, say).
  - `scrub: true` also wires `wireScrub` on each field (with `stepOf`,
    `startOf`, `onCommit` and `css`); `unwire()` takes it off too.

  Adds `STEPPER_CSS` to the page once (ncSender's colours; `css: false` to
  style `.nc-step` and `.nc-step-btn` yourself; a field with
  `aria-invalid="true"` gets a red frame). Returns `{ refresh, unwire }`:
  call `refresh()` after changing a value, `disabled`, `readOnly`, a label or
  a limit from code. Typing in a field refreshes only its own buttons; a
  `change` event refreshes them all. The input inside the box is `width: 0` and grows to fill
  it, so its own width sets no grid column's minimum.

  ```js
  wireUnitFields(root, { imperial: () => imperial });
  wireSteppers(root, { imperial: () => imperial, stepOf: (el, imp) => ({ step: imp ? 0.05 : 1, min: 0 }) });
  ```

All the events these fire are the library's own (`isTrusted` is false): to
treat a press or a drag as typed by hand, use `onCommit`.

## Develop

Edit `src/unit-input.js`, then `npm run build` (writes `dist/`) and `npm test`
(the tests also fail when `dist/` is out of date).

GPL-3.0, like the plugins it came from.
