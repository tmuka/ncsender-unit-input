# Changelog

## 0.2.1: a swipe on a field scrolls, it doesn't edit

- A finger or pen drags a field sideways only, like a range slider on a
  phone. A touch that starts mostly up or down scrolls the page and leaves
  the value alone (`SCRUB_CSS`: `touch-action: pan-y`, was `none`). A mouse
  still drags along right-and-up.
- A drag the browser cancels puts the value back and commits nothing, and
  doesn't focus the field.

## 0.2.0: hold and drag on a number field

- `wireScrub(el, opts)`: hold and drag on a number field to change it, like a
  slider handle (right or up is more; faster the further the drag goes;
  Shift for a tenth). A click without a drag still puts the cursor in the
  field. `SCRUB_CSS`.
- `wireSteppers(root, { scrub: true })` wires it on every stepper field.
- `startOf(el)`: the number a drag on a blank field starts from (default 0).
- A drag that passes a limit turns back at once; only the pointer that
  started it moves it.

## 0.1.9: typing refreshes only its own buttons

- Typing in a field refreshes only that field's - / + buttons; a `change`
  refreshes them all.
- `nameOf(el)` option names the buttons.

## 0.1.8: steppers step by unit

- With no step given, a length steps 1 mm or 1/16" and a feed 100 mm/min or
  5 in/min (`unitStep`); `wireUnitFields`' arrows too (Alt: 0.1 mm or 0.005").
- The buttons are named from the field's label; read-only fields' buttons
  are disabled and hidden; the input in the box is width 0.
- `data-blank-ok` / `blankOk`: - leaves a blank field blank.
- `onCommit(el)`; a press that changed nothing fires no `change`.

## 0.1.7: a scroll never steps

- A touch scroll that starts on - or + no longer changes the value.
- - on an empty field steps from 0, not to the minimum.

## 0.1.6: - value + steppers

- `wireSteppers`: - value + buttons around number fields for a touch screen.
