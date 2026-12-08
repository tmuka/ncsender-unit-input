// wireScrub with a tiny stand-in for the DOM (no browser needed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { wireScrub, wireSteppers } = require('../dist/unit-input.cjs');

function listeners() {
  const l = {};
  return {
    l,
    addEventListener: (t, f) => { (l[t] ||= []).push(f); },
    removeEventListener: (t, f) => { l[t] = (l[t] || []).filter((x) => x !== f); },
    fire: (t, e) => { const ev = { type: t, preventDefault() { this.prevented = true; }, ...e }; (l[t] || []).slice().forEach((f) => f(ev)); return ev; },
  };
}
function setup(attrs, value, opts) {
  const doc = Object.assign(listeners(), { activeElement: null, body: { classList: { add() {}, remove() {} } }, head: { children: [], appendChild(c) { this.children.push(c); } }, getElementById: () => null, createElement: () => ({}) });
  const el = Object.assign(listeners(), { attrs: { ...attrs }, value, ownerDocument: doc, events: [], disabled: false, readOnly: false, focused: 0,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
    classList: { add() {}, remove() {} }, blur() { doc.activeElement = null; }, focus() { this.focused++; doc.activeElement = this; },
    dispatchEvent(e) { this.events.push(e.type); return true; } });
  const commits = [];
  const off = wireScrub(el, { imperial: false, onCommit: (f) => commits.push(f.value), ...opts });
  const drag = (xs, mods = {}) => {
    el.fire('pointerdown', { button: 0, clientX: xs[0] });
    for (const x of xs.slice(1)) doc.fire('pointermove', { clientX: x, ...mods });
    doc.fire('pointerup', {});
  };
  return { el, doc, off, drag, commits };
}

test('a drag right raises the value by the step per 4 px, left lowers it; input as it goes, change and onCommit at the end', () => {
  const t = setup({ 'data-unit': 'length' }, '10');
  t.drag([100, 120]); // 20 px = 5 mm
  assert.equal(t.el.value, '15');
  assert.deepEqual(t.el.events, ['input', 'change']);
  assert.deepEqual(t.commits, ['15']);
  t.drag([100, 60]); // -40 px = -10 mm
  assert.equal(t.el.value, '5');
});

test('up counts as right and down as left', () => {
  const t = setup({ 'data-unit': 'length' }, '10');
  t.el.fire('pointerdown', { button: 0, clientX: 100, clientY: 100 });
  t.doc.fire('pointermove', { clientX: 100, clientY: 80 }); // 20 px up = +5
  t.doc.fire('pointerup', {});
  assert.equal(t.el.value, '15');
  t.el.fire('pointerdown', { button: 0, clientX: 100, clientY: 100 });
  t.doc.fire('pointermove', { clientX: 100, clientY: 140 }); // 40 px down = -10
  t.doc.fire('pointerup', {});
  assert.equal(t.el.value, '5');
});

test('a click without a drag changes nothing and puts the cursor in the field', () => {
  const t = setup({ 'data-unit': 'length' }, '10');
  t.drag([100, 102]);
  assert.equal(t.el.value, '10');
  assert.equal(t.el.focused, 1);
  assert.deepEqual(t.el.events, []);
  assert.deepEqual(t.commits, []);
});

test('the further the drag goes, the faster it moves; Shift is a tenth', () => {
  const t = setup({ 'data-unit': 'length' }, '0');
  t.drag([0, 40, 79]); // 79 px, still 1x: 19.75, on whole steps 20
  assert.equal(t.el.value, '20');
  t.drag([0, 80, 160]); // 80 px reached: 2x, then 4x from 160
  assert.equal(t.el.value, '140'); // from 20: +40 +80
  const f = setup({ 'data-unit': 'length' }, '0');
  f.drag([0, 40], { shiftKey: true }); // 40 px = 10 mm x 0.1
  assert.equal(f.el.value, '1');
});

test('stays on whole steps (1/16 in on an inch machine) and inside data-min / data-max', () => {
  const t = setup({ 'data-unit': 'length', 'data-min': '1', 'data-max': '30' }, '24', { imperial: true });
  t.drag([0, 5]); // a little over one step
  assert.equal(t.el.value, '24.0625');
  t.drag([0, 4000]);
  assert.equal(t.el.value, '30');
  t.drag([0, -4000]);
  assert.equal(t.el.value, '1');
});

test('events: false and onStep, a disabled field, and taking it off', () => {
  const steps = [];
  const t = setup({ 'data-step': '1' }, '3', { events: false, onStep: (f) => steps.push(f.value) });
  t.drag([0, 5, 8]);
  assert.deepEqual(t.el.events, []);
  assert.deepEqual(steps, ['4', '5']);
  assert.deepEqual(t.commits, ['5']);
  t.el.disabled = true;
  t.drag([0, 40]);
  assert.equal(t.el.value, '5');
  t.el.disabled = false; t.off();
  t.drag([0, 40]);
  assert.equal(t.el.value, '5');
  assert.equal(t.el.getAttribute('data-scrub'), null);
});

test('past a limit and back: the value turns back at once, no dead zone', () => {
  const t = setup({ 'data-step': '1', 'data-max': '10' }, '8');
  t.drag([0, 8, 200, 199]); // to the max, far past it, then 1 px back (4x out there)
  assert.equal(t.el.value, '9');
  const low = setup({ 'data-step': '1', 'data-min': '50' }, '');
  low.drag([0, 8]); // blank (0) is under the min: starts from 50
  assert.equal(low.el.value, '52');
});

test('only the pointer that started the drag moves or ends it', () => {
  const t = setup({ 'data-step': '1' }, '10');
  t.el.fire('pointerdown', { button: 0, clientX: 0, pointerId: 1 });
  t.doc.fire('pointermove', { clientX: 400, pointerId: 2 });
  t.doc.fire('pointerup', { pointerId: 2 });
  assert.equal(t.el.value, '10', 'a second finger does nothing');
  t.doc.fire('pointermove', { clientX: 8, pointerId: 1 });
  assert.equal(t.el.value, '12');
  t.doc.fire('pointerup', { pointerId: 1 });
  assert.deepEqual(t.commits, ['12']);
});

test('startOf: a drag on a blank field starts from it', () => {
  const t = setup({ 'data-step': '1' }, '', { startOf: () => 40 });
  t.drag([0, 8]);
  assert.equal(t.el.value, '42');
  const typed = setup({ 'data-step': '1' }, '5', { startOf: () => 40 });
  typed.drag([0, 8]);
  assert.equal(typed.el.value, '7', 'only for a blank');
});

test('the CSS is added once, and not with css: false', () => {
  const t = setup({ 'data-step': '1' }, '1');
  assert.equal(t.doc.head.children.length, 1);
  const n = setup({ 'data-step': '1' }, '1', { css: false });
  assert.equal(n.doc.head.children.length, 0);
});

// A touch: down on the field, moves and an end on the document; returns the moves' events.
function touchDrag(t, pts, end = 'pointerup', type = 'touch') {
  t.el.fire('pointerdown', { button: 0, pointerType: type, pointerId: 7, clientX: pts[0][0], clientY: pts[0][1] });
  const evs = pts.slice(1).map(([x, y]) => t.doc.fire('pointermove', { pointerId: 7, clientX: x, clientY: y }));
  t.doc.fire(end, { pointerId: 7 });
  return evs;
}

test('a finger swiping up or down scrolls: the value is untouched, nothing prevented or focused', () => {
  const t = setup({ 'data-step': '0.5' }, '10');
  const evs = touchDrag(t, [[100, 300], [101, 296], [102, 250], [102, 200]]);
  assert.equal(t.el.value, '10');
  assert.deepEqual(t.el.events, []);
  assert.deepEqual(t.commits, []);
  assert.ok(evs.every((e) => !e.prevented), 'the page may scroll');
  assert.equal(t.el.focused, 0, 'a scroll does not open the keyboard');
  const pen = setup({ 'data-step': '1' }, '10');
  touchDrag(pen, [[0, 0], [2, -30]], 'pointerup', 'pen');
  assert.equal(pen.el.value, '10', 'a pen too');
});

test('a finger dragging sideways scrubs, and only sideways counts', () => {
  const t = setup({ 'data-step': '1' }, '10');
  const evs = touchDrag(t, [[100, 300], [120, 298], [140, 260]]); // 40 px right, and 40 px up that adds nothing
  assert.equal(t.el.value, '20');
  assert.ok(evs.every((e) => e.prevented));
  assert.deepEqual(t.commits, ['20']);
  assert.equal(t.el.focused, 0);
});

test('a touch tap still focuses the field to type', () => {
  const t = setup({ 'data-step': '1' }, '10');
  touchDrag(t, [[100, 300], [101, 301]]);
  assert.equal(t.el.focused, 1);
  assert.equal(t.el.value, '10');
});

test('a drag the browser cancels puts the value back and commits nothing', () => {
  const t = setup({ 'data-step': '1' }, '10');
  touchDrag(t, [[100, 300], [120, 300]], 'pointercancel');
  assert.equal(t.el.value, '10');
  assert.deepEqual(t.el.events, ['input', 'input'], 'the step, then putting it back; no change');
  assert.deepEqual(t.commits, []);
  assert.equal(t.el.focused, 0);
  const still = setup({ 'data-step': '1' }, '10');
  touchDrag(still, [[100, 300], [100, 330]], 'pointercancel');
  assert.deepEqual(still.el.events, []);
  assert.equal(still.el.focused, 0, 'a cancelled tap or scroll does not focus');
});

test('a mouse still drags along right-and-up', () => {
  const t = setup({ 'data-step': '1' }, '10');
  t.el.fire('pointerdown', { button: 0, pointerType: 'mouse', clientX: 100, clientY: 100 });
  t.doc.fire('pointermove', { pointerType: 'mouse', clientX: 100, clientY: 80 }); // 20 px up
  t.doc.fire('pointerup', {});
  assert.equal(t.el.value, '15');
});

test('SCRUB_CSS lets the page scroll up and down from a field (pan-y)', () => {
  const { SCRUB_CSS } = require('../dist/unit-input.cjs');
  assert.match(SCRUB_CSS, /input\[data-scrub\]\{[^}]*touch-action:pan-y/);
  assert.doesNotMatch(SCRUB_CSS, /touch-action:none/);
});
