import { rollTo } from './counter.js';
import { reducedMotion, refreshOrOffline } from './page.js';

const flow = document.querySelector('[data-import-flow]');
const zone = flow.querySelector('[data-drop-zone]');
const input = flow.querySelector('[data-file-input]');
const step = flow.querySelector('[data-import-step]');
const problem = flow.querySelector('[data-zone-error]');
const BROKE = 'Something broke. The server log has the details.';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function showStep(html) {
  step.innerHTML = html;
  step.hidden = false;
  zone.hidden = true;
}

function showDropZone(error = '') {
  step.hidden = true;
  zone.hidden = false;
  problem.textContent = error;
  problem.hidden = !error;
  input.value = '';
}

/** XHR, because fetch can't report how much of an upload has gone out. */
function upload(files, onProgress) {
  return new Promise((resolve, reject) => {
    const body = new FormData();
    for (const file of files) body.append('files', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/import/preview');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status === 200 ? resolve(xhr.response) : reject(new Error(xhr.response?.error ?? BROKE)));
    xhr.onerror = () => reject(new Error("Couldn't reach DHM.fm. Check the server, then try again."));
    xhr.send(body);
  });
}

async function read(files) {
  if (files.length === 0) return;
  showStep(`<div class="card stack" role="status">
    <div class="drop-title break-anywhere" data-reading></div>
    <div class="secondary-text tnum" data-found>&nbsp;</div>
    <div class="progress-track"><div class="progress-fill" data-fill></div></div>
  </div>`);
  step.querySelector('[data-reading]').textContent =
    `Reading ${files[0].name}${files.length > 1 ? ` and ${files.length - 1} more` : ''}`;
  try {
    const { id, preview, html } = await upload(files, (part) => {
      step.querySelector('[data-fill]').style.transform = `scaleX(${part})`;
    });
    const found = step.querySelector('[data-found]');
    for (let i = 1; i <= 5 && !reducedMotion(); i++) {
      found.textContent = `${Math.round((preview.found * i) / 5).toLocaleString()} plays found`;
      await wait(100);
    }
    showStep(html);
    step.querySelector('[data-cancel-import]').addEventListener('click', () => showDropZone());
    step.querySelector('[data-confirm-import]')?.addEventListener('click', (e) => {
      e.target.disabled = true;
      commit(id);
    });
  } catch (err) {
    showDropZone(err.message);
  }
}

async function commit(id) {
  try {
    const res = await fetch('/api/import/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const answer = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(answer.error ?? BROKE);
    showStep(answer.html);
    requestAnimationFrame(() => rollTo(document.getElementById('import-counter'), answer.allTimeAfter));
    refreshOrOffline();
  } catch (err) {
    showDropZone(err instanceof TypeError ? "Couldn't reach DHM.fm. Reload this page to see whether the import finished." : err.message);
  }
}

zone.addEventListener('click', () => input.click());
zone.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  input.click();
});
input.addEventListener('change', () => read([...input.files]));
zone.addEventListener('dragover', (e) => {
  e.preventDefault();
  zone.classList.add('is-dragover');
});
zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
zone.addEventListener('drop', (e) => {
  e.preventDefault();
  zone.classList.remove('is-dragover');
  read([...e.dataTransfer.files]);
});

// Display settings on phones save as soon as a dropdown changes.
document.querySelector('[data-autosave]').addEventListener('change', (e) => e.currentTarget.requestSubmit());
