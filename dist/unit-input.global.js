// Generated from src/unit-input.js by build.mjs: edit that, then npm run build.
var NcUnitInput = (function () {
/**
 * Unit-aware number fields for ncSender plugins (from QuickCut).
 *
 * Plugins keep lengths in mm and show them in the machine's units (inches
 * when ncSender's unitsPreference is 'imperial'). An operator can type a
 * value in either unit and it is converted:
 *   6.35        -> 6.35 (no unit: already in the machine's units)
 *   math too: 8mm*2  4+6  1in+4mm  (1/4"+2mm)/2
 *   .25in  .25"  1/4"  1-1/2"  1 1/2 in  6.35mm  0.635cm
 *   feeds also: 100ipm  100 in/min  2540 mm/min  1500mm/m
 *               42.333mm/s  1.667ips  (per second -> per minute)
 *
 * Written as plain ES5 functions so the same text can be pasted into a
 * plugin's config.html (dist/unit-input.global.js), required from Node
 * (dist/unit-input.cjs) or imported and bundled (this file).
 */

var MM_PER_INCH = 25.4;

// What's typed into a length or feed field, in mm or inches whatever the
// machine uses, as a number in the machine's units (inches when imperial,
// else mm): 6.35, 1/4", 1-1/2 in, 6.35mm, 0.635cm; feeds also 100ipm,
// 2540 mm/min, 1.667ips. No unit means the machine's units already. null
// when it can't be read. QuickCut's parser (parseUnitQuantity), plus
// simple math from Spoilboard Toolbox (parseUnitMath) when it isn't a single value.
function parseUnitValue(text, isImperial, kind) {
  // A decimal comma (1,5mm, ,25in) reads as a point, but not one before
  // exactly three digits: 1,000 or 2,540 may be a thousands separator, and
  // 1 or 2.54 instead would be quietly wrong, so that's unreadable. After a
  // 0 (0,125) it can only be a decimal.
  text = String(text == null ? '' : text);
  if (THOUSANDS.test(text)) return null;
  text = text.replace(/,/g, '.');
  var one = parseUnitQuantity(text, isImperial, kind);
  return one !== null ? one : parseUnitMath(text, isImperial, kind);
}
// Why parseUnitValue can't read text, when it's a comma before exactly three
// digits: a message to show the operator, e.g. "1,000 could be 1000 or
// 1.000: write 1000, or 1,0 for a decimal". null otherwise.
function unitValueProblem(text) {
  var m = THOUSANDS.exec(String(text == null ? '' : text));
  if (!m) return null;
  // The decimal with the comma shortened (1,0), or with a point when it can't be (1.125).
  var short = m[3].replace(/0+$/, '') || '0';
  return m[2] + ',' + m[3] + ' could be ' + m[2] + m[3] + ' or ' + m[2] + '.' + m[3] + ': write ' + m[2] + m[3] + ', or ' +
    (short.length < 3 ? m[2] + ',' + short : m[2] + '.' + m[3]) + ' for a decimal';
}
// A comma that may be a thousands separator: digits not starting with 0, a
// comma, exactly three digits.
var THOUSANDS = /(^|[^\d])([1-9]\d*),(\d{3})(?!\d)/;
// mm per unit (per minute for feeds) of the units a field takes.
function unitMmPer(kind) {
  var MM_PER = { mm: 1, cm: 10, 'in': 25.4, inch: 25.4, inches: 25.4, '"': 25.4 };
  if (kind === 'feed') {
    // Per minute (what G94 feeds use); "/m" is read as per minute.
    MM_PER['mm/min'] = 1;
    MM_PER['mm/m'] = 1;
    MM_PER['in/min'] = 25.4;
    MM_PER['in/m'] = 25.4;
    MM_PER['inch/min'] = 25.4;
    MM_PER.ipm = 25.4;
    // Per second, scaled to per minute.
    MM_PER['mm/s'] = 60;
    MM_PER['mm/sec'] = 60;
    MM_PER['in/s'] = 25.4 * 60;
    MM_PER['in/sec'] = 25.4 * 60;
    MM_PER.ips = 25.4 * 60;
  }
  return MM_PER;
}
// Simple math in a field, as CAD tools allow: + - * / and brackets, each
// number with or without a unit: 8mm*2, 4+6, 1in+4mm, (1/4"+2mm)/2. A
// number without a unit is in the machine's units when added or
// subtracted, else a plain factor. null when it can't be read, or for a
// length times a length or anything divided by a length or by 0.
function parseUnitMath(text, isImperial, kind) {
  var s = String(text == null ? '' : text).trim().toLowerCase().replace(/[”″]/g, '"').replace(/''/g, '"');
  var per = unitMmPer(kind), k = isImperial ? 25.4 : 1, i = 0;
  var ws = function() { while (s[i] === ' ') i++; };
  // A number, a fraction (1/4) and a unit: { v: mm, or the bare number;
  // d: 1 for a length (or feed), 0 for a plain number }.
  var quantity = function() {
    var m = /^(?:(\d+)\/(\d+)(?![\d.])|(\d+(?:\.\d*)?|\.\d+))\s*([a-z"]+(?:\/[a-z]+)?)?/.exec(s.slice(i));
    if (!m || +m[2] === 0) return null;
    i += m[0].length;
    var v = m[1] != null ? m[1] / m[2] : parseFloat(m[3]);
    if (!m[4]) return { v: v, d: 0 };
    return Object.prototype.hasOwnProperty.call(per, m[4]) ? { v: v * per[m[4]], d: 1 } : null;
  };
  var expr;
  var factor = function(signed) {
    ws();
    if (!signed && (s[i] === '-' || s[i] === '+')) {
      var neg = s[i++] === '-', f = factor(true);
      return f && { v: neg ? -f.v : f.v, d: f.d };
    }
    if (s[i] !== '(') return quantity();
    i++;
    var e = expr();
    ws();
    if (!e || s[i] !== ')') return null;
    i++;
    return e;
  };
  var term = function() {
    var a = factor();
    for (;;) {
      ws();
      var op = s[i];
      if (op !== '*' && op !== '/') return a;
      i++;
      var b = factor();
      if (!a || !b) return null;
      if (op === '*') { if (a.d + b.d > 1) return null; a = { v: a.v * b.v, d: a.d + b.d }; }
      else { if (b.d || b.v === 0) return null; a = { v: a.v / b.v, d: a.d }; }
    }
  };
  expr = function() {
    var a = term();
    for (;;) {
      ws();
      var op = s[i];
      if (op !== '+' && op !== '-') return a;
      i++;
      var b = term();
      if (!a || !b) return null;
      if (a.d !== b.d) { if (a.d) b = { v: b.v * k, d: 1 }; else a = { v: a.v * k, d: 1 }; }
      a = { v: op === '+' ? a.v + b.v : a.v - b.v, d: a.d };
    }
  };
  var r = expr();
  ws();
  if (!r || i < s.length || !isFinite(r.v)) return null;
  return parseFloat((r.d ? r.v / k : r.v).toFixed(isImperial ? 4 : 3));
}
function parseUnitQuantity(text, isImperial, kind) {
  var t = String(text == null ? '' : text).trim().toLowerCase()
    .replace(/[”″]/g, '"').replace(/''/g, '"');
  var m = t.match(/^([+-])?\s*(\d+(?:\.\d*)?|\.\d+)(?:(?:\s+|-)(\d+)\/(\d+)|\/(\d+))?\s*([a-z"/]*)$/);
  if (!m) return null;
  var whole = parseFloat(m[2]);
  var value;
  if (m[3] != null) {
    // Mixed number: 1-1/2 or 1 1/2. The whole part must be an integer.
    if (/\./.test(m[2]) || +m[4] === 0) return null;
    value = whole + (+m[3]) / (+m[4]);
  } else if (m[5] != null) {
    // Plain fraction: 1/4.
    if (/\./.test(m[2]) || +m[5] === 0) return null;
    value = whole / (+m[5]);
  } else {
    value = whole;
  }
  if (m[1] === '-') value = -value;

  var MM_PER = unitMmPer(kind);
  var unit = m[6];
  if (!unit) return value;
  if (!Object.prototype.hasOwnProperty.call(MM_PER, unit)) return null;
  var mm = value * MM_PER[unit];
  var out = isImperial ? mm / 25.4 : mm;
  return parseFloat(out.toFixed(isImperial ? 4 : 3));
}

/** Rounds for showing: 4 decimals in inches (sub-thou), 3 in mm. */
function roundDisplay(v, isImperial) {
  return parseFloat(v.toFixed(isImperial ? 4 : 3));
}

/** mm to the active units (not rounded). */
function mmToDisplay(mm, isImperial) {
  return isImperial ? mm / MM_PER_INCH : mm;
}

/**
 * The active units back to mm. In inches it gives the shortest mm number
 * that shows as the same inches, so a value that started in mm comes back
 * as it was (6 mm shows as 0.2362 in and returns as 6, not 5.99948), and
 * a real inch value stays exact (0.25 in is 6.35).
 */
function displayToMm(val, isImperial) {
  if (!isImperial) return val;
  var mm = val * MM_PER_INCH, shown = roundDisplay(val, true);
  for (var d = 0; d <= 4; d++) {
    var r = parseFloat(mm.toFixed(d));
    if (roundDisplay(r / MM_PER_INCH, true) === shown) return r;
  }
  return mm;
}

/** A mm value as field text in the active units: 6 -> "6" or "0.2362". */
function formatMm(mm, isImperial) {
  return String(roundDisplay(mmToDisplay(mm, isImperial), isImperial));
}

/**
 * Typed text to mm (lengths) or mm/min (feeds), whatever unit was typed;
 * a plain number is in the active units. null when unreadable.
 */
function textToMm(text, isImperial, kind) {
  var v = parseUnitValue(text, isImperial, kind);
  return v == null ? null : displayToMm(v, isImperial);
}

/**
 * A default given in mm, snapped to a round inch size for an imperial
 * machine: 0.005 under 1/16, then 1/16 under 1, 1/8 under 4, 1/2 above
 * (so 3 mm shows as 0.125, not 0.1181).
 */
function roundInches(inch) {
  var a = Math.abs(inch), step = a < 0.0625 ? 0.005 : a < 1 ? 1 / 16 : a < 4 ? 1 / 8 : 1 / 2;
  return a ? Math.sign(inch) * Math.max(step, Math.round(a / step) * step) : 0;
}

/**
 * The usual step of a field in the units shown: { step, fine }. A length
 * steps by 1 mm or 1/16" (fine 0.1 mm or 0.005"), a feed by 100 mm/min or
 * 5 in/min (fine 10 or 0.5), anything else by 1 (fine 0.1).
 */
function unitStep(kind, isImperial) {
  if (kind === 'length') return isImperial ? { step: 0.0625, fine: 0.005 } : { step: 1, fine: 0.1 };
  if (kind === 'feed') return isImperial ? { step: 5, fine: 0.5 } : { step: 100, fine: 10 };
  return { step: 1, fine: 0.1 };
}

/**
 * Makes every field under `root` that has a data-unit attribute
 * ("length" or "feed") work like QuickCut's:
 * - Leaving it (or Enter) rewrites what was typed as a plain number in the
 *   active units ("6mm" -> 0.2362 on an inch machine) and fires `input`.
 *   It listens for blur (not focusout, which fires after the field's own
 *   blur) in the capture phase on root, so the plugin's own blur,
 *   focusout and Enter handlers see the plain number.
 * - Up / Down step the value like Chrome DevTools, in the field's units: by
 *   its data-step, else unitStep's (1 mm or 1/16", 100 mm/min or 5 in/min),
 *   Shift x10, Alt (Option) the fine step (0.1 mm or 0.005"), Ctrl
 *   (Command) 0.001. A step never
 *   goes under the field's min (data-min or min): it stops at a whole
 *   minimum and doesn't move for an odd one. data-integer steps by 1 or
 *   more. Each step fires `input`, then calls opts.onStep(el).
 * Fields should be type="text" (a number input drops 1/4" before JS sees
 * it). opts.imperial: a boolean, or a function read each time.
 * Returns a function that removes the listeners.
 */
function wireUnitFields(root, opts) {
  opts = opts || {};
  function imperial() {
    return typeof opts.imperial === 'function' ? !!opts.imperial() : !!opts.imperial;
  }
  function unitField(el) {
    return el && el.getAttribute && el.tagName === 'INPUT' && el.getAttribute('data-unit') ? el : null;
  }
  function normalize(el) {
    var v = parseUnitValue(el.value, imperial(), el.getAttribute('data-unit'));
    if (v == null || String(v) === el.value.trim()) return;
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function onBlur(evt) {
    var el = unitField(evt.target);
    if (el) normalize(el);
  }
  function onKeyDown(evt) {
    var el = unitField(evt.target);
    if (!el || el.disabled || el.readOnly) return;
    if (evt.key === 'Enter') { normalize(el); return; }
    if (opts.arrows === false || (evt.key !== 'ArrowUp' && evt.key !== 'ArrowDown')) return;
    if (el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('nc-step')) return; // wireSteppers steps it
    var imp = imperial();
    var current = parseUnitValue(el.value, imp, el.getAttribute('data-unit'));
    if (current == null || !isFinite(current)) current = 0;
    var u = unitStep(el.getAttribute('data-unit'), imp), own = parseFloat(el.getAttribute('data-step'));
    var base = own > 0 ? own : u.step;
    var step = evt.ctrlKey || evt.metaKey ? 0.001 : (evt.shiftKey ? base * 10 : (evt.altKey ? u.fine : base));
    if (el.hasAttribute('data-integer')) step = Math.max(1, step);
    var next = current + (evt.key === 'ArrowUp' ? step : -step);
    var min = parseFloat(el.getAttribute('data-min') != null ? el.getAttribute('data-min') : el.getAttribute('min'));
    if (isFinite(min) && next < min) {
      if (!Number.isInteger(min)) { evt.preventDefault(); return; }
      next = min;
    }
    next = parseFloat(next.toFixed(imp ? 4 : 3));
    evt.preventDefault();
    if (String(next) === el.value) return;
    el.value = next;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (opts.onStep) opts.onStep(el);
  }
  root.addEventListener('blur', onBlur, true);
  root.addEventListener('keydown', onKeyDown, true);
  return function unwire() {
    root.removeEventListener('blur', onBlur, true);
    root.removeEventListener('keydown', onKeyDown, true);
  };
}

// The stepper's look, as ncSender's probe dialog (ProbeStepper): the frame is
// the field, the input inside it between the - and + buttons. The input is
// width 0 and grows to fill the box: its own width (20 characters) would set
// a grid column's minimum. A read-only field's buttons are hidden. ncSender's dialog
// rules beat plugin classes, hence !important on the buttons. wireSteppers adds
// it once to the page (opts.css false to style it yourself).
var STEPPER_CSS = '.nc-step{display:flex;align-items:stretch;width:100%;height:36px;box-sizing:border-box;' +
  'border:1px solid var(--color-border,#888);border-radius:var(--radius-small,4px);background:var(--color-surface,#fff);overflow:hidden}' +
  '.nc-step:focus-within{border-color:var(--color-accent,#1abc9c)}' +
  '.nc-step:has([aria-invalid="true"]){border-color:#d32f2f}' +
  '.nc-step.is-disabled{opacity:.55}' +
  '.nc-step.is-readonly .nc-step-btn{visibility:hidden}' +
  '.nc-step>input{flex:1 1 0;min-width:0;width:0;height:100%;margin:0;border:0 !important;border-radius:0;' +
  'background:transparent;padding:0 4px;text-align:center;box-shadow:none !important;outline:none}' +
  '.nc-step-btn{flex:0 0 34px;border:0 !important;padding:0 !important;margin:0;border-radius:0 !important;min-width:0 !important;' +
  'background:color-mix(in srgb,var(--color-text-secondary,#888) 20%,var(--color-surface,#fff)) !important;' +
  'color:var(--color-text-primary,#222) !important;font-family:inherit;font-size:1.25rem !important;font-weight:700;line-height:1;' +
  'cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none}' +
  '.nc-step-btn:active:not(:disabled){background:color-mix(in srgb,var(--color-accent,#1abc9c) 35%,var(--color-surface,#fff)) !important}' +
  '.nc-step-btn:disabled{opacity:.4;cursor:default}';

var SCRUB_CSS = 'input[data-scrub]{cursor:ew-resize;touch-action:pan-y}input[data-scrub]:focus{cursor:text}' +
  'input.nc-scrub-live{border-color:var(--color-accent,#1abc9c) !important}.nc-step:has(.nc-scrub-live){border-color:var(--color-accent,#1abc9c)}' +
  'body.nc-scrubbing,body.nc-scrubbing *{user-select:none !important;-webkit-user-select:none !important;cursor:ew-resize !important}';

/**
 * Hold and drag on a number field to change it, like a slider handle:
 * right or up is more, left or down less (a field with no room on one side
 * can be dragged along another). A finger or pen drags sideways only, as a
 * range slider on a phone: a touch that starts mostly up or down is a
 * scroll (the page scrolls, touch-action pan-y) and changes nothing. A click without a drag still puts the
 * cursor in the field to type. The field's step is the unit of the drag
 * (data-step, else unitStep's for its data-unit: 1 mm or 1/16"), 4 px for
 * each; the further the drag goes from where it started the faster it
 * moves (double per 80 px, up to 16 times), and Shift makes it a tenth of
 * that, for fine work. The value stays on whole steps and inside
 * data-min / data-max.
 *
 * Each change fires `input` on the field (opts.onStep(el) too, if given);
 * the release of a drag that changed the value fires `change`, then
 * opts.onCommit(el). A drag the browser cancels (it took the touch for a
 * scroll) puts the value back, with an `input`, and commits nothing. opts.events === false: no events, only the callbacks.
 * opts: imperial (boolean or function), stepOf(el, imperial) -> { step, min,
 * max } as for wireSteppers, pxPerStep (4), startOf(el) -> the number a
 * drag on a blank field starts from (default 0; a blank that means "auto"
 * can start from the auto value), css (false: style input[data-scrub]
 * yourself). Only the pointer that started a drag moves it.
 * Returns a function that takes it off the field again.
 */
function wireScrub(el, opts) {
  opts = opts || {};
  var doc = el.ownerDocument || document;
  function imperial() { return typeof opts.imperial === 'function' ? !!opts.imperial() : !!opts.imperial; }
  function attrNum(a, b) {
    var t = el.getAttribute(a) != null ? el.getAttribute(a) : el.getAttribute(b);
    var v = t == null || t === '' ? NaN : parseFloat(t);
    return isFinite(v) ? v : null;
  }
  function spec() {
    var imp = imperial(), s = (opts.stepOf && opts.stepOf(el, imp)) || { step: attrNum('data-step', 'step'), min: attrNum('data-min', 'min'), max: attrNum('data-max', 'max') };
    return { step: s.step > 0 ? s.step : unitStep(el.getAttribute('data-unit'), imp).step, min: s.min == null ? -Infinity : s.min, max: s.max == null ? Infinity : s.max };
  }
  function valueOf() {
    var t = el.value.trim();
    if (!t) {
      var b = opts.startOf ? Number(opts.startOf(el)) : 0;
      return isFinite(b) ? b : 0;
    }
    var v = el.getAttribute('data-unit') ? parseUnitValue(t, imperial(), el.getAttribute('data-unit')) : Number(t.replace(',', '.'));
    return v == null || !isFinite(v) ? 0 : v;
  }
  function decimals(step) { var t = String(step); return t.indexOf('.') < 0 ? 0 : t.length - t.indexOf('.') - 1; }
  function fire(type) { el.dispatchEvent(new Event(type, { bubbles: true })); }
  if (opts.css !== false && doc.head && !doc.getElementById('nc-scrub-css')) {
    var style = doc.createElement('style');
    style.id = 'nc-scrub-css'; style.textContent = SCRUB_CSS;
    doc.head.appendChild(style);
  }
  var px = opts.pxPerStep > 0 ? opts.pxPerStep : 4;
  function noDrag(e) { e.preventDefault(); }
  function down(e) {
    if (el.disabled || el.readOnly || e.button > 0) return;
    // A finger or pen: sideways only (up and down scroll the page); a mouse: along right-and-up.
    var touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    var along = function (p) { return touch ? p.clientX : p.clientX - (p.clientY || 0); };
    var s = spec(), x0 = e.clientX, y0 = e.clientY || 0, from = along(e), last = from, live = false, start = el.value, had = doc.activeElement === el;
    // Kept inside the limits, so a drag past one turns back at once.
    var clamp = function (v) { return Math.min(s.max, Math.max(s.min, v)); }, acc = clamp(valueOf()), id = e.pointerId;
    var mine = function (m) { return id == null || m.pointerId == null || m.pointerId === id; };
    if (!had) e.preventDefault(); // no text selection or text drag starts; a click without a drag focuses the field when the pointer goes up
    function move(m) {
      if (!mine(m)) return;
      var pos = along(m), dx = Math.abs(m.clientX - x0), dy = Math.abs((m.clientY || 0) - y0);
      if (!live) {
        if (dx < 5 && dy < 5) return;
        if (touch && dy >= dx) return detach(); // a scroll: left to the page, the value untouched
        live = true; last = from; el.blur(); // the first 5 px count too
        el.classList.add('nc-scrub-live'); if (doc.body) doc.body.classList.add('nc-scrubbing');
        var sel = doc.defaultView && doc.defaultView.getSelection && doc.defaultView.getSelection(); if (sel) sel.removeAllRanges();
      }
      var speed = Math.pow(2, Math.min(4, Math.floor(Math.abs(pos - from) / 80))); // moved by the pointer's own steps, so Shift can come and go mid-drag
      var unit = m.shiftKey ? s.step / 10 : s.step;
      acc = clamp(acc + (pos - last) / px * s.step * speed * (m.shiftKey ? 0.1 : 1)); last = pos;
      var next = clamp(Math.round(acc / unit) * unit), text = String(Number(next.toFixed(decimals(s.step) + 3)));
      if (text !== el.value.trim()) {
        el.value = text;
        if (opts.events !== false) fire('input');
        if (opts.onStep) opts.onStep(el);
      }
      m.preventDefault();
    }
    function detach() {
      doc.removeEventListener('pointermove', move, true); doc.removeEventListener('pointerup', up, true); doc.removeEventListener('pointercancel', cancel, true);
      el.classList.remove('nc-scrub-live'); if (doc.body) doc.body.classList.remove('nc-scrubbing');
    }
    // The browser took the touch (a scroll): no focus, the value put back, nothing committed.
    function cancel(c) {
      if (c && !mine(c)) return;
      detach();
      if (live && el.value !== start) {
        el.value = start;
        if (opts.events !== false) fire('input');
        if (opts.onStep) opts.onStep(el);
      }
    }
    function up(u) {
      if (u && !mine(u)) return;
      detach();
      if (!live) { if (!had) el.focus(); return; }
      if (el.value !== start) {
        if (opts.events !== false) fire('change');
        if (opts.onCommit) opts.onCommit(el);
      }
    }
    // On the document: the pointer leaves the small field while dragging.
    doc.addEventListener('pointermove', move, true); doc.addEventListener('pointerup', up, true); doc.addEventListener('pointercancel', cancel, true);
  }
  el.setAttribute('data-scrub', '');
  el.addEventListener('pointerdown', down); el.addEventListener('dragstart', noDrag);
  return function unscrub() {
    el.removeEventListener('pointerdown', down); el.removeEventListener('dragstart', noDrag);
    if (el.removeAttribute) el.removeAttribute('data-scrub');
  };
}

/**
 * - value + buttons around number fields, for a touch screen (as ncSender's
 * probe dialog). For every field matching opts.selector (default
 * 'input[data-unit], input[data-step]') under root:
 *   - the buttons take no keyboard focus (tabindex -1): Tab still goes from
 *     field to field;
 *   - a press steps to the next whole step (4.3 + 1 -> 5), holding repeats
 *     faster; Up / Down step too (Shift x10);
 *   - each step fires `input` on the field; the end of a press (a release,
 *     an arrow key, a click with no pointer) that changed the value fires
 *     `change`, then calls opts.onCommit(el);
 *   - a touch that turns into a scroll (pointercancel before the first
 *     repeat) puts the value back and fires no change;
 *   - an empty field steps from 0 (clamped to min and max), except - on a
 *     field with data-blank-ok (or stepOf's blankOk: true), which stays blank;
 *   - the buttons are disabled with the field, when it's read-only (hidden
 *     too, class is-readonly), and at its limits; they're named after the
 *     field's label ("Increase Depth"): its <label>, aria-labelledby, else
 *     aria-label.
 * Step, min and max: opts.stepOf(el, imperial) -> { step, min, max, blankOk }
 * in the units shown, else the field's data-step (or step), data-min (or
 * min) and data-max (or max); with no step, unitStep's for its data-unit
 * (1 mm or 1/16", 100 mm/min or 5 in/min, else 1). Typed units are read first (data-unit).
 * opts.scrub: also wireScrub each field (hold and drag sideways on it), with
 * opts.startOf for a drag on a blank field.
 * Wire wireUnitFields too for typed units: it leaves the arrows to this.
 * Returns { refresh, unwire }: refresh() after changing a field's value,
 * disabled, read-only, label or limits from code (input and change events refresh by themselves).
 */
function wireSteppers(root, opts) {
  opts = opts || {};
  var doc = root.ownerDocument || document;
  function imperial() {
    return typeof opts.imperial === 'function' ? !!opts.imperial() : !!opts.imperial;
  }
  function attrNum(el, a, b) {
    var t = el.getAttribute(a) != null ? el.getAttribute(a) : el.getAttribute(b);
    var v = t == null || t === '' ? NaN : parseFloat(t);
    return isFinite(v) ? v : null;
  }
  function spec(el) {
    var imp = imperial(), s = (opts.stepOf && opts.stepOf(el, imp)) ||
      { step: attrNum(el, 'data-step', 'step'), min: attrNum(el, 'data-min', 'min'), max: attrNum(el, 'data-max', 'max') };
    return {
      step: s.step > 0 ? s.step : unitStep(el.getAttribute('data-unit'), imp).step,
      min: s.min == null ? -Infinity : s.min, max: s.max == null ? Infinity : s.max,
      blankOk: !!s.blankOk || el.hasAttribute('data-blank-ok')
    };
  }
  function valueOf(el) {
    var t = el.value.trim();
    if (!t) return null;
    var v = el.getAttribute('data-unit') ? parseUnitValue(t, imperial(), el.getAttribute('data-unit')) : Number(t.replace(',', '.'));
    return v == null || !isFinite(v) ? null : v;
  }
  function decimals(step) {
    var s = String(step);
    return s.indexOf('.') < 0 ? 0 : s.length - s.indexOf('.') - 1;
  }
  function fire(el, type) {
    el.dispatchEvent(new Event(type, { bubbles: true }));
  }
  function bump(el, dir, times) {
    if (el.disabled || el.readOnly) return false;
    var s = spec(el), step = s.step * (times || 1), cur = valueOf(el);
    if (cur == null && dir < 0 && s.blankOk) return false; // blank means something
    if (cur == null) cur = 0; // an empty field steps from 0, not from its minimum
    var next = (dir > 0 ? Math.floor(cur / step + 1e-6) + 1 : Math.ceil(cur / step - 1e-6) - 1) * step;
    if (!isFinite(next)) return false;
    next = Math.min(s.max, Math.max(s.min, next));
    var text = String(Number(next.toFixed(decimals(s.step) + 2)));
    if (text === el.value.trim()) return false;
    el.value = text;
    fire(el, 'input');
    return true;
  }
  // Text of a node, leaving out the stepper box (a <label> may wrap it) and
  // controls in it (a menu's every option, a button's text).
  function textOf(n, skip) {
    if (n === skip || /^(SELECT|BUTTON|TEXTAREA|INPUT)$/.test(n.tagName)) return '';
    if (n.nodeType === 3) return n.nodeValue;
    var t = '';
    for (var c = n.firstChild; c; c = c.nextSibling) t += textOf(c, skip);
    return t;
  }
  function nameOf(box) {
    var el = box.input, t = '';
    // A <label> wrapping the field labels the - button once the box is in
    // it (its first labelable descendant): the label around is read too.
    var lab = el.labels && el.labels.length ? el.labels[0] : box.el.closest && box.el.closest('label');
    if (lab) t = textOf(lab, box.el);
    var ids = !t.trim() && el.getAttribute('aria-labelledby');
    if (ids) {
      t = ids.split(/\s+/).map(function (id) {
        var n = id && doc.getElementById(id);
        return n ? textOf(n, box.el) : '';
      }).join(' ');
    }
    if (!t.trim()) t = el.getAttribute('aria-label') || '';
    return t.replace(/\s+/g, ' ').trim() || 'value';
  }
  function label(b, text) {
    if (b.getAttribute('aria-label') !== text) b.setAttribute('aria-label', text);
  }
  function refresh(box) {
    var el = box.input, s = spec(el), v = valueOf(el), off = el.disabled || el.readOnly, name = (opts.nameOf && opts.nameOf(el)) || nameOf(box);
    box.minus.disabled = off || (v != null ? v <= s.min + 1e-9 : s.blankOk);
    box.plus.disabled = off || (v != null && v >= s.max - 1e-9);
    box.el.classList.toggle('is-disabled', !!el.disabled);
    box.el.classList.toggle('is-readonly', !!el.readOnly);
    label(box.minus, 'Decrease ' + name);
    label(box.plus, 'Increase ' + name);
  }
  // held: the field being pressed; start: its text at the press; repeated:
  // whether the hold has stepped again since.
  var timer = null, held = null, start = null, repeated = false;
  // The end of a press: change and onCommit, when the value moved.
  function commit(el) {
    fire(el, 'change');
    if (opts.onCommit) opts.onCommit(el);
  }
  function release() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (held) { var el = held; held = null; if (el.value !== start) commit(el); }
  }
  // The browser cancels the press when the touch turns into a scroll: a scroll
  // never steps, so the first step is taken back and no change fires.
  function cancel() {
    if (held && !repeated) {
      var el = held;
      if (timer) { clearTimeout(timer); timer = null; }
      held = null;
      if (el.value !== start) { el.value = start; fire(el, 'input'); }
      return;
    }
    release();
  }
  function button(text, dir, el) {
    var b = doc.createElement('button');
    b.type = 'button'; b.className = 'nc-step-btn'; b.textContent = text; b.tabIndex = -1;
    b.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || b.disabled) return;
      e.preventDefault(); release(); held = el; start = el.value; repeated = false; bump(el, dir);
      var delay = 400;
      var again = function () {
        repeated = true;
        if (!bump(el, dir)) return release();
        delay = Math.max(50, delay * 0.8); timer = setTimeout(again, delay);
      };
      timer = setTimeout(again, delay);
    });
    b.addEventListener('pointerup', release); b.addEventListener('pointerleave', release);
    b.addEventListener('pointercancel', cancel);
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // A click with no pointer press (a screen reader, a keyboard on the button): one step.
    b.addEventListener('click', function (e) { if (e.detail === 0 && !b.disabled && bump(el, dir)) commit(el); });
    return b;
  }
  function onKey(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (bump(e.target, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : 1)) commit(e.target);
  }
  if (opts.css !== false && doc.head && !doc.getElementById('nc-step-css')) {
    var style = doc.createElement('style');
    style.id = 'nc-step-css'; style.textContent = STEPPER_CSS;
    doc.head.appendChild(style);
  }
  var boxes = [];
  Array.prototype.forEach.call(root.querySelectorAll(opts.selector || 'input[data-unit], input[data-step]'), function (el) {
    if (el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('nc-step')) return; // wired already
    var box = { el: doc.createElement('div'), input: el, minus: button('−', -1, el), plus: button('+', 1, el) };
    box.el.className = 'nc-step';
    el.parentNode.insertBefore(box.el, el);
    box.el.appendChild(box.minus); box.el.appendChild(el); box.el.appendChild(box.plus);
    el.addEventListener('keydown', onKey);
    if (opts.scrub) box.unscrub = wireScrub(el, { imperial: opts.imperial, stepOf: opts.stepOf, onCommit: opts.onCommit, startOf: opts.startOf, css: opts.css });
    boxes.push(box);
  });
  // Disabled and at-the-limit states follow the fields, however they change.
  function sync() { boxes.forEach(refresh); }
  // Typing in a field refreshes its own buttons only: refreshing every box
  // reads every label, on each key (slow with a hundred fields on a Pi).
  // A change, or input from anything else, refreshes them all.
  function onInput(e) {
    var t = e && e.target;
    for (var i = 0; i < boxes.length; i++) if (boxes[i].input === t) { refresh(boxes[i]); return; }
    sync();
  }
  root.addEventListener('input', onInput); root.addEventListener('change', sync);
  sync();
  return {
    refresh: sync,
    unwire: function () {
      release();
      root.removeEventListener('input', onInput); root.removeEventListener('change', sync);
      boxes.forEach(function (box) {
        box.input.removeEventListener('keydown', onKey);
        if (box.unscrub) box.unscrub();
        box.el.parentNode.insertBefore(box.input, box.el);
        box.el.parentNode.removeChild(box.el);
      });
      boxes = [];
    }
  };
}

return { MM_PER_INCH: MM_PER_INCH, parseUnitValue: parseUnitValue, unitValueProblem: unitValueProblem, unitMmPer: unitMmPer, parseUnitMath: parseUnitMath, parseUnitQuantity: parseUnitQuantity, roundDisplay: roundDisplay, mmToDisplay: mmToDisplay, displayToMm: displayToMm, formatMm: formatMm, textToMm: textToMm, roundInches: roundInches, unitStep: unitStep, wireUnitFields: wireUnitFields, STEPPER_CSS: STEPPER_CSS, SCRUB_CSS: SCRUB_CSS, wireScrub: wireScrub, wireSteppers: wireSteppers };
})();
if (typeof window !== 'undefined') window.NcUnitInput = NcUnitInput;
