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
 * Makes every field under `root` that has a data-unit attribute
 * ("length" or "feed") work like QuickCut's:
 * - Leaving it (or Enter) rewrites what was typed as a plain number in the
 *   active units ("6mm" -> 0.2362 on an inch machine) and fires `input`.
 *   It listens for blur (not focusout, which fires after the field's own
 *   blur) in the capture phase on root, so the plugin's own blur,
 *   focusout and Enter handlers see the plain number.
 * - Up / Down step the value like Chrome DevTools: 1, Shift 10, Alt
 *   (Option) 0.1, Ctrl (Command) 0.001, in the field's units. A step never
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
    var step = evt.ctrlKey || evt.metaKey ? 0.001 : (evt.shiftKey ? 10 : (evt.altKey ? 0.1 : 1));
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
// the field, the input inside it between the - and + buttons. ncSender's dialog
// rules beat plugin classes, hence !important on the buttons. wireSteppers adds
// it once to the page (opts.css false to style it yourself).
var STEPPER_CSS = '.nc-step{display:flex;align-items:stretch;width:100%;height:36px;box-sizing:border-box;' +
  'border:1px solid var(--color-border,#888);border-radius:var(--radius-small,4px);background:var(--color-surface,#fff);overflow:hidden}' +
  '.nc-step:focus-within{border-color:var(--color-accent,#1abc9c)}' +
  '.nc-step:has([aria-invalid="true"]){border-color:#d32f2f}' +
  '.nc-step.is-disabled{opacity:.55}' +
  '.nc-step>input{flex:1 1 0;min-width:0;width:auto;height:100%;margin:0;border:0 !important;border-radius:0;' +
  'background:transparent;padding:0 4px;text-align:center;box-shadow:none !important;outline:none}' +
  '.nc-step-btn{flex:0 0 34px;border:0 !important;padding:0 !important;margin:0;border-radius:0 !important;min-width:0 !important;' +
  'background:color-mix(in srgb,var(--color-text-secondary,#888) 20%,var(--color-surface,#fff)) !important;' +
  'color:var(--color-text-primary,#222) !important;font-family:inherit;font-size:1.25rem !important;font-weight:700;line-height:1;' +
  'cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none}' +
  '.nc-step-btn:active:not(:disabled){background:color-mix(in srgb,var(--color-accent,#1abc9c) 35%,var(--color-surface,#fff)) !important}' +
  '.nc-step-btn:disabled{opacity:.4;cursor:default}';

/**
 * - value + buttons around number fields, for a touch screen (as ncSender's
 * probe dialog). For every field matching opts.selector (default
 * 'input[data-unit], input[data-step]') under root:
 *   - the buttons take no keyboard focus (tabindex -1): Tab still goes from
 *     field to field;
 *   - a press steps to the next whole step (4.3 + 1 -> 5), holding repeats
 *     faster; Up / Down step too (Shift x10);
 *   - each step fires `input` on the field, the end of a press `change`;
 *   - a touch that turns into a scroll (pointercancel before the first
 *     repeat) puts the value back and fires no change;
 *   - an empty field steps from 0 (clamped to min and max).
 * Step, min and max: opts.stepOf(el, imperial) -> { step, min, max } in the
 * units shown, else the field's data-step (or step), data-min (or min) and
 * data-max (or max); step 1 when none. Typed units are read first (data-unit).
 * Wire wireUnitFields too for typed units: it leaves the arrows to this.
 * Returns { refresh, unwire }: refresh() after changing a field's value,
 * disabled or limits from code (input and change events refresh by themselves).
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
    var s = (opts.stepOf && opts.stepOf(el, imperial())) ||
      { step: attrNum(el, 'data-step', 'step'), min: attrNum(el, 'data-min', 'min'), max: attrNum(el, 'data-max', 'max') };
    return { step: s.step > 0 ? s.step : 1, min: s.min == null ? -Infinity : s.min, max: s.max == null ? Infinity : s.max };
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
  function refresh(box) {
    var el = box.input, s = spec(el), v = valueOf(el);
    box.minus.disabled = el.disabled || (v != null && v <= s.min + 1e-9);
    box.plus.disabled = el.disabled || (v != null && v >= s.max - 1e-9);
    box.el.classList.toggle('is-disabled', !!el.disabled);
  }
  // held: the field being pressed; start: its text at the press; repeated:
  // whether the hold has stepped again since.
  var timer = null, held = null, start = null, repeated = false;
  function release() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (held) { var el = held; held = null; fire(el, 'change'); }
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
    b.setAttribute('aria-label', (dir > 0 ? 'Increase ' : 'Decrease ') + (el.getAttribute('aria-label') || el.id || 'value'));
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
    b.addEventListener('click', function (e) { if (e.detail === 0 && bump(el, dir)) fire(el, 'change'); });
    return b;
  }
  function onKey(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (bump(e.target, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : 1)) fire(e.target, 'change');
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
    boxes.push(box);
  });
  // Disabled and at-the-limit states follow the fields, however they change.
  function sync() { boxes.forEach(refresh); }
  root.addEventListener('input', sync); root.addEventListener('change', sync);
  sync();
  return {
    refresh: sync,
    unwire: function () {
      release();
      root.removeEventListener('input', sync); root.removeEventListener('change', sync);
      boxes.forEach(function (box) {
        box.input.removeEventListener('keydown', onKey);
        box.el.parentNode.insertBefore(box.input, box.el);
        box.el.parentNode.removeChild(box.el);
      });
      boxes = [];
    }
  };
}

return { MM_PER_INCH: MM_PER_INCH, parseUnitValue: parseUnitValue, unitValueProblem: unitValueProblem, unitMmPer: unitMmPer, parseUnitMath: parseUnitMath, parseUnitQuantity: parseUnitQuantity, roundDisplay: roundDisplay, mmToDisplay: mmToDisplay, displayToMm: displayToMm, formatMm: formatMm, textToMm: textToMm, roundInches: roundInches, wireUnitFields: wireUnitFields, STEPPER_CSS: STEPPER_CSS, wireSteppers: wireSteppers };
})();
if (typeof window !== 'undefined') window.NcUnitInput = NcUnitInput;
