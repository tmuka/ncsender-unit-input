// wireSteppers with a tiny stand-in for the DOM (no browser needed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { wireSteppers, wireUnitFields } = require('../dist/unit-input.cjs');

function node(tag, attrs = {}) {
  const n = {
    tagName: tag.toUpperCase(), children: [], parentNode: null, listeners: {}, events: [], attrs: { ...attrs },
    value: '', disabled: false, readOnly: false, className: '',
    classList: {
      contains: (c) => n.className.split(' ').includes(c),
      toggle: (c, on) => { const s = new Set(n.className.split(' ').filter(Boolean)); on ? s.add(c) : s.delete(c); n.className = [...s].join(' '); },
    },
    getAttribute: (k) => (k in n.attrs ? n.attrs[k] : null),
    setAttribute: (k, v) => { n.attrs[k] = String(v); },
    hasAttribute: (k) => k in n.attrs,
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.push(c); return c; },
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.splice(n.children.indexOf(ref), 0, c); return c; },
    removeChild(c) { n.children.splice(n.children.indexOf(c), 1); c.parentNode = null; return c; },
    addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); },
    removeEventListener(t, fn) { n.listeners[t] = (n.listeners[t] || []).filter((f) => f !== fn); },
    // Bubbles to the parents (no capture phase needed here).
    dispatchEvent(e) {
      const evt = { type: e.type, target: e.target || n, preventDefault() { this.prevented = true; }, ...e };
      if (!e.target) n.events.push(e.type);
      for (let p = n; p; p = p.parentNode) for (const fn of p.listeners[e.type] || []) fn(evt);
      return evt;
    },
  };
  return n;
}
function page(fields) {
  const head = node('head');
  const doc = { head, createElement: (t) => node(t), getElementById: (id) => head.children.find((c) => c.id === id) || null };
  const root = node('div');
  root.ownerDocument = doc;
  root.querySelectorAll = () => fields;
  for (const f of fields) root.appendChild(f);
  return { root, doc };
}
const input = (value, attrs) => Object.assign(node('input', attrs), { value });
const press = (b) => b.dispatchEvent({ type: 'pointerdown', button: 0 });
const up = (b) => b.dispatchEvent({ type: 'pointerup' });
// A tap: press and release at once, so a failed assertion never leaves a hold repeating.
const tap = (b) => { press(b); up(b); };
const key = (el, k, mods = {}) => el.dispatchEvent({ type: 'keydown', key: k, target: el, ...mods });

test('wraps each field between - and + that Tab skips; adds the CSS once', () => {
  const a = input('5', { 'data-unit': 'length' }), b = input('2', { 'data-step': '1' });
  const { root, doc } = page([a, b]);
  wireSteppers(root);
  wireSteppers(root);
  assert.equal(root.children.length, 2, 'wired once');
  const box = root.children[0];
  assert.equal(box.className, 'nc-step');
  assert.deepEqual(box.children.map((c) => c.tagName), ['BUTTON', 'INPUT', 'BUTTON']);
  assert.equal(box.children[1], a);
  assert.deepEqual(box.children.map((c) => c.tabIndex), [-1, undefined, -1]);
  assert.equal(box.children[0].type, 'button');
  assert.equal(doc.head.children.length, 1);
  assert.equal(doc.head.children[0].id, 'nc-step-css');
});

test('a press steps to the next whole step and fires input, then change on release', () => {
  const el = input('4.3', { 'data-unit': 'length', 'data-step': '1' });
  const { root } = page([el]);
  wireSteppers(root);
  const [minus, , plus] = el.parentNode.children;
  press(plus);
  const v = el.value, ev = [...el.events];
  up(plus);
  assert.equal(v, '5');
  assert.deepEqual(ev, ['input']);
  assert.deepEqual(el.events, ['input', 'change']);
  tap(minus);
  assert.equal(el.value, '4');
  el.value = '4.3';
  tap(minus);
  assert.equal(el.value, '4', 'down goes to the whole step below too');
});

test('typed units are read first; stepOf gives step and limits in the units shown', () => {
  const el = input('1/4"', { 'data-unit': 'length' });
  const { root } = page([el]);
  wireSteppers(root, { imperial: () => true, stepOf: (f, imp) => ({ step: imp ? 0.05 : 1, min: 0.05, max: 0.4 }) });
  const [minus, , plus] = el.parentNode.children;
  tap(plus);
  assert.equal(el.value, '0.3');
  tap(plus); tap(plus);
  assert.equal(el.value, '0.4', 'stops at max');
  assert.equal(plus.disabled, true, '+ disabled at the max');
  el.value = '0.1'; tap(minus);
  assert.equal(el.value, '0.05');
  assert.equal(minus.disabled, true, '- disabled at the min');
});

test('attribute limits, an empty field, and disabled fields', () => {
  const el = input('', { step: '0.5', min: '1', max: '3' });
  const { root } = page([el]);
  const s = wireSteppers(root, { selector: 'x' });
  const [minus, , plus] = el.parentNode.children;
  tap(plus);
  assert.equal(el.value, '1', 'empty + goes to the larger of one step and the min');
  el.disabled = true;
  s.refresh();
  assert.equal(minus.disabled && plus.disabled, true);
  assert.equal(el.parentNode.className, 'nc-step is-disabled');
  tap(plus);
  assert.equal(el.value, '1');
});

test('a touch that turns into a scroll changes nothing and fires no change', () => {
  const el = input('13.462', { 'data-step': '1' });
  const { root } = page([el]);
  wireSteppers(root);
  const plus = el.parentNode.children[2];
  press(plus);
  assert.equal(el.value, '14', 'the press steps at once');
  // The browser fires pointercancel, then pointerleave, when it takes the touch for a scroll.
  plus.dispatchEvent({ type: 'pointercancel' });
  plus.dispatchEvent({ type: 'pointerleave' });
  assert.equal(el.value, '13.462', 'the value is put back');
  assert.deepEqual(el.events, ['input', 'input'], 'input for the step and for putting it back, no change');
  tap(plus);
  assert.equal(el.value, '14', 'the next tap still steps');
  assert.deepEqual(el.events.slice(2), ['input', 'change']);
});

test('a cancel at the limit, where the press did not step, fires nothing', () => {
  const el = input('4', { 'data-step': '1', 'data-max': '4' });
  const { root } = page([el]);
  wireSteppers(root);
  const plus = el.parentNode.children[2];
  press(plus);
  plus.dispatchEvent({ type: 'pointercancel' });
  assert.equal(el.value, '4');
  assert.deepEqual(el.events, []);
});

test('a cancel after the hold has repeated keeps the value and fires change', async () => {
  const el = input('0', { 'data-step': '1' });
  const { root } = page([el]);
  wireSteppers(root);
  const plus = el.parentNode.children[2];
  press(plus);
  try {
    await new Promise((r) => setTimeout(r, 450));
  } finally { plus.dispatchEvent({ type: 'pointercancel' }); }
  assert.equal(el.value, '2');
  assert.deepEqual(el.events, ['input', 'input', 'change']);
});

test('an empty field steps from 0, clamped to min and max', () => {
  const angle = input('', { 'data-step': '1', 'data-min': '-360', 'data-max': '360' });
  const depth = input('', { 'data-step': '0.5', 'data-min': '0' });
  const high = input('', { 'data-step': '1', 'data-min': '5', 'data-max': '10' });
  const { root } = page([angle, depth, high]);
  wireSteppers(root);
  tap(angle.parentNode.children[0]);
  assert.equal(angle.value, '-1', 'not -360');
  angle.value = ''; tap(angle.parentNode.children[2]);
  assert.equal(angle.value, '1');
  tap(depth.parentNode.children[0]);
  assert.equal(depth.value, '0', 'not below the min');
  depth.value = ''; tap(depth.parentNode.children[2]);
  assert.equal(depth.value, '0.5');
  tap(high.parentNode.children[0]);
  assert.equal(high.value, '5', 'up to the min when 0 is below it');
  key(angle, 'ArrowDown');
  angle.value = ''; key(angle, 'ArrowDown');
  assert.equal(angle.value, '-1', 'Down on an empty field too');
});

test('Up / Down step (Shift x10) and fire change; wireUnitFields leaves them alone', () => {
  const el = input('20', { 'data-unit': 'length', 'data-step': '1' });
  const { root } = page([el]);
  wireUnitFields(root, { imperial: false });
  wireSteppers(root);
  // wireUnitFields listens in the capture phase on root: call it as the browser would, first.
  const evt = { type: 'keydown', key: 'ArrowUp', target: el, preventDefault() {} };
  for (const fn of root.listeners.keydown || []) fn(evt);
  assert.equal(el.value, '20', 'wireUnitFields skips arrows on a stepper field');
  key(el, 'ArrowUp');
  assert.equal(el.value, '21');
  key(el, 'ArrowDown', { shiftKey: true });
  assert.equal(el.value, '20', 'Shift snaps to whole tens');
  key(el, 'ArrowDown', { shiftKey: true });
  assert.equal(el.value, '10');
  assert.deepEqual(el.events, ['input', 'change', 'input', 'change', 'input', 'change']);
});

test('holding repeats, faster, until the limit', async () => {
  const el = input('0', { 'data-step': '1', 'data-max': '4' });
  const { root } = page([el]);
  wireSteppers(root);
  const plus = el.parentNode.children[2];
  press(plus);
  try {
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(el.value, '4');
    assert.equal(el.events.filter((e) => e === 'change').length, 1, 'change once, at the limit');
  } finally { up(plus); }
  assert.equal(el.events.filter((e) => e === 'change').length, 1);
});

test('unwire puts the fields back', () => {
  const el = input('1', { 'data-step': '1' });
  const { root } = page([el]);
  const s = wireSteppers(root);
  s.unwire();
  assert.deepEqual(root.children, [el]);
  assert.equal(el.parentNode, root);
  assert.equal((el.listeners.keydown || []).length, 0);
  assert.equal(root.listeners.input.length, 0);
});
