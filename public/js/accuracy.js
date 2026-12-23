import { reducedMotion } from './page.js';

// The needle swings up from its stop and settles on the value the server drew it at.
const needle = document.querySelector('[data-meter-needle]');
if (needle && !reducedMotion()) {
  const value = needle.style.transform;
  needle.style.transition = 'none';
  needle.style.transform = 'rotate(-45deg)';
  needle.getBoundingClientRect();
  needle.style.transition = '';
  needle.style.transform = value;
}
