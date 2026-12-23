/** Slides the thumb of a segmented control under its selected button. */
export function placeThumb(group, instant = false) {
  const thumb = group.querySelector('.seg-thumb');
  const on = group.querySelector('[aria-checked="true"]');
  if (!thumb || !on) return;
  thumb.style.transition = instant ? 'none' : '';
  thumb.style.width = `${on.offsetWidth}px`;
  thumb.style.transform = `translateX(${on.offsetLeft}px)`;
}

const isOn = (btn) => btn.getAttribute(btn.role === 'tab' ? 'aria-selected' : 'aria-checked') === 'true';

export function choose(group, btn) {
  for (const b of group.querySelectorAll(`[role="${btn.role}"]`)) {
    b.setAttribute(btn.role === 'tab' ? 'aria-selected' : 'aria-checked', String(b === btn));
    b.tabIndex = b === btn ? 0 : -1;
  }
  placeThumb(group);
}

/** Radio buttons and tabs: click or arrow keys pick one, and only the picked one is in the tab order. */
export function wireChoice(group, onPick) {
  const buttons = [...group.querySelectorAll('[role="radio"], [role="tab"]')];
  const pick = (btn) => {
    if (isOn(btn)) return;
    choose(group, btn);
    onPick(btn);
  };
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('[role="radio"], [role="tab"]');
    if (btn) pick(btn);
  });
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const at = buttons.indexOf(document.activeElement);
    if (!step || at === -1) return;
    e.preventDefault();
    const next = buttons[(at + step + buttons.length) % buttons.length];
    next.focus();
    pick(next);
  });
  // Fires at the start, on resize, on font load, and when a hidden control appears.
  if (group.querySelector('.seg-thumb')) new ResizeObserver(() => placeThumb(group, true)).observe(group);
}
