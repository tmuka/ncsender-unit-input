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
      add: (c) => n.classList.toggle(c, true),
      remove: (c) => n.classList.toggle(c, false),
      toggle: (c, on) => { const s = new Set(n.className.split(' ').filter(Boolean)); on ? s.add(c) : s.delete(c); n.className = [...s].join(' '); },
    },
    getAttribute: (k) => (k in n.attrs ? n.attrs[k] : null),
    setAttribute: (k, v) => { n.attrs[k] = String(v); },
    removeAttribute: (k) => { delete n.attrs[k]; },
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

test('with no step given, a field steps by its unit: 1 mm or 1/16", 100 mm/min or 5 in/min', () => {
  let imp = true;
  const len = input('1', { 'data-unit': 'length' }), feed = input('40', { 'data-unit': 'feed' });
  const bare = input('2', { 'data-step': '' });
  const limits = input('1', { 'data-unit': 'length' });
  const { root } = page([len, feed, bare, limits]);
  wireSteppers(root, { imperial: () => imp, stepOf: (el) => (el === limits ? { min: 0, max: 9 } : null) });
  tap(len.parentNode.children[2]);
  assert.equal(len.value, '1.0625');
  tap(feed.parentNode.children[2]);
  assert.equal(feed.value, '45');
  tap(bare.parentNode.children[2]);
  assert.equal(bare.value, '3', 'no unit: 1');
  tap(limits.parentNode.children[2]);
  assert.equal(limits.value, '1.0625', 'stepOf with limits only still gets the unit step');
  imp = false;
  tap(feed.parentNode.children[2]);
  assert.equal(feed.value, '100');
  tap(len.parentNode.children[0]);
  assert.equal(len.value, '1');
});

// A text node and an element with children, for labels.
const text = (t) => ({ nodeType: 3, nodeValue: t });
function withKids(n, kids) {
  n.nodeType = 1;
  kids.forEach((k, i) => { k.nextSibling = kids[i + 1] || null; });
  Object.defineProperty(n, 'firstChild', { get: () => kids[0] || null, configurable: true });
  return n;
}

test("the buttons are named after the field's label, and follow it", () => {
  const byLabel = input('1', { 'data-step': '1', id: 'qc-bit' });
  const menu = withKids(node('select'), [withKids(node('option'), [text('Inch')])]);
  const lab = withKids(node('label'), [text('Bit '), menu, text(' Diameter')]);
  byLabel.labels = [lab];
  const byRef = input('1', { 'data-step': '1', 'aria-labelledby': 'a b', 'aria-label': 'ignored' });
  const byAria = input('1', { 'data-step': '1', 'aria-label': 'Depth' });
  const bare = input('1', { 'data-step': '1', id: 'qc-x' });
  const { root, doc } = page([byLabel, byRef, byAria, bare]);
  const named = { a: withKids(node('span'), [text('Tab')]), b: withKids(node('span'), [text('Height')]) };
  const getById = doc.getElementById;
  doc.getElementById = (id) => named[id] || getById(id);
  const s = wireSteppers(root);
  const names = (el) => el.parentNode.children.filter((c) => c.tagName === 'BUTTON').map((b) => b.getAttribute('aria-label'));
  assert.deepEqual(names(byLabel), ['Decrease Bit Diameter', 'Increase Bit Diameter']);
  assert.deepEqual(names(byRef), ['Decrease Tab Height', 'Increase Tab Height']);
  assert.deepEqual(names(byAria), ['Decrease Depth', 'Increase Depth']);
  assert.deepEqual(names(bare), ['Decrease value', 'Increase value'], 'not the id');
  assert.equal(byLabel.getAttribute('aria-label'), null, 'nothing copied onto the input');
  withKids(lab, [text('Tool Diameter')]);
  s.refresh();
  assert.deepEqual(names(byLabel), ['Decrease Tool Diameter', 'Increase Tool Diameter']);
  // A <label> wrapping the box: the buttons' - and + are not part of the name.
  const wrapped = input('1', { 'data-step': '1' });
  const page2 = page([wrapped]);
  wireSteppers(page2.root);
  const outer = withKids(node('label'), [text('Width'), wrapped.parentNode]);
  withKids(wrapped.parentNode, [text('−'), text('+')]);
  wrapped.labels = []; // the browser gives the label to the - button
  wrapped.parentNode.closest = (sel) => (sel === 'label' ? outer : null);
  page2.root.dispatchEvent({ type: 'input' });
  assert.deepEqual(names(wrapped), ['Decrease Width', 'Increase Width']);
});

test('a read-only field: the buttons are disabled and the box marked is-readonly', () => {
  const el = input('3', { 'data-step': '1' });
  el.readOnly = true;
  const { root } = page([el]);
  const s = wireSteppers(root);
  const [minus, , plus] = el.parentNode.children;
  assert.equal(minus.disabled && plus.disabled, true);
  assert.equal(el.parentNode.className, 'nc-step is-readonly');
  el.readOnly = false;
  s.refresh();
  assert.equal(minus.disabled || plus.disabled, false);
  assert.equal(el.parentNode.className, 'nc-step');
  const { STEPPER_CSS } = require('../dist/unit-input.cjs');
  assert.match(STEPPER_CSS, /\.nc-step\.is-readonly \.nc-step-btn\{visibility:hidden\}/);
});

test('the input inside the box is width 0, so its own width sets no column minimum', () => {
  const { STEPPER_CSS } = require('../dist/unit-input.cjs');
  const rule = STEPPER_CSS.match(/\.nc-step>input\{([^}]*)\}/)[1];
  assert.match(rule, /(^|;)width:0(;|$)/);
  assert.match(rule, /min-width:0/);
  assert.match(rule, /flex:1 1 0/);
});

test('data-blank-ok or stepOf blankOk: - leaves a blank field blank, + starts from 0', () => {
  const attr = input('', { 'data-step': '0.5', 'data-min': '0', 'data-blank-ok': '' });
  const viaStepOf = input('', { 'data-step': '1' });
  const plain = input('', { 'data-step': '0.5', 'data-min': '0' });
  const { root } = page([attr, viaStepOf, plain]);
  wireSteppers(root, { stepOf: (el) => (el === viaStepOf ? { step: 1, min: 0, blankOk: true } : null) });
  for (const el of [attr, viaStepOf]) {
    const [minus, , plus] = el.parentNode.children;
    assert.equal(minus.disabled, true, '- disabled on the blank');
    tap(minus);
    minus.dispatchEvent({ type: 'click', detail: 0 });
    key(el, 'ArrowDown');
    assert.equal(el.value, '', 'stays blank');
    assert.deepEqual(el.events, []);
    tap(plus);
    assert.notEqual(el.value, '');
    assert.equal(minus.disabled, false, '- back once it has a value');
  }
  assert.equal(attr.value, '0.5');
  assert.equal(viaStepOf.value, '1');
  tap(plain.parentNode.children[0]);
  assert.equal(plain.value, '0', 'without it - still starts from 0');
});

test('onCommit once per press that changed the value; never after a scroll or a no-op', () => {
  const el = input('4', { 'data-step': '1', 'data-max': '5' });
  const { root } = page([el]);
  const commits = [];
  wireSteppers(root, { onCommit: (f) => commits.push([f, f.value]) });
  const [minus, , plus] = el.parentNode.children;
  tap(plus);
  assert.deepEqual(commits, [[el, '5']]);
  assert.deepEqual(el.events, ['input', 'change']);
  // At the limit, from a stale (not refreshed) button state: no step, no change, no commit.
  plus.disabled = false;
  tap(plus);
  assert.deepEqual(el.events, ['input', 'change'], 'no change when the value did not move');
  assert.equal(commits.length, 1);
  press(minus);
  minus.dispatchEvent({ type: 'pointercancel' });
  assert.equal(commits.length, 1, 'not after a scroll');
  key(el, 'ArrowDown');
  assert.deepEqual(commits[1], [el, '4'], 'an arrow key commits');
  minus.dispatchEvent({ type: 'click', detail: 0 });
  assert.deepEqual(commits[2], [el, '3'], 'a click with no pointer commits');
  minus.dispatchEvent({ type: 'click', detail: 1 });
  assert.equal(commits.length, 3, "a pointer's own click is not a second press");
  assert.equal(el.events.filter((e) => e === 'change').length, 3);
});

test('typing refreshes only that field\'s buttons; a change refreshes them all', () => {
  const a = input('5', { 'data-step': '1', max: '10' }), b = input('5', { 'data-step': '1', max: '10' });
  const { root } = page([a, b]);
  wireSteppers(root);
  const plusOf = (el) => el.parentNode.children[2];
  a.value = '10';
  a.dispatchEvent({ type: 'input' });
  assert.equal(plusOf(a).disabled, true, 'the typed field follows at once');
  b.value = '10'; // set from code: no event of its own
  a.dispatchEvent({ type: 'input' });
  assert.equal(plusOf(b).disabled, false, 'another field waits for a change');
  a.dispatchEvent({ type: 'change' });
  assert.equal(plusOf(b).disabled, true, 'a change refreshes every box');
  b.value = '5';
  const other = node('select');
  root.appendChild(other);
  other.dispatchEvent({ type: 'input' });
  assert.equal(plusOf(b).disabled, false, 'input from a field without buttons refreshes them all');
});

test('nameOf names the buttons when it returns a name', () => {
  const a = input('1', { 'data-step': '1', 'aria-label': 'Depth' }), b = input('1', { 'data-step': '1', 'aria-label': 'Width' });
  const { root } = page([a, b]);
  wireSteppers(root, { nameOf: (el) => (el === a ? 'Edge Inset' : '') });
  const names = (el) => el.parentNode.children.filter((c) => c.tagName === 'BUTTON').map((x) => x.getAttribute('aria-label'));
  assert.deepEqual(names(a), ['Decrease Edge Inset', 'Increase Edge Inset']);
  assert.deepEqual(names(b), ['Decrease Width', 'Increase Width'], 'no name: the label as before');
  a.dispatchEvent({ type: 'input' });
  assert.deepEqual(names(a), ['Decrease Edge Inset', 'Increase Edge Inset'], 'kept while typing');
});

test('scrub: true wires a drag on every field, with startOf and onCommit; unwire takes it off', () => {
  const a = input('', { 'data-step': '1' }), b = input('3', { 'data-step': '1' });
  const { root, doc } = page([a, b]);
  const docL = {};
  Object.assign(doc, {
    activeElement: null, body: { classList: { add() {}, remove() {} } },
    addEventListener: (t, f) => { (docL[t] ||= []).push(f); },
    removeEventListener: (t, f) => { docL[t] = (docL[t] || []).filter((x) => x !== f); },
  });
  for (const el of [a, b]) Object.assign(el, { ownerDocument: doc, blur() {}, focus() {} });
  const commits = [];
  const s = wireSteppers(root, { scrub: true, startOf: () => 20, onCommit: (f) => commits.push(f.value) });
  assert.ok(a.hasAttribute('data-scrub') && b.hasAttribute('data-scrub'));
  a.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 0, target: a });
  for (const f of docL.pointermove) f({ clientX: 8, preventDefault() {} });
  for (const f of docL.pointerup.slice()) f({});
  assert.equal(a.value, '22', 'from startOf on the blank');
  assert.deepEqual(commits, ['22']);
  s.unwire();
  assert.ok(!a.hasAttribute('data-scrub') && !b.hasAttribute('data-scrub'));
});
