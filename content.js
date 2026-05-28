'use strict';

(function () {
  if (document.getElementById('gpbd-panel')) return;

  const FREE_LIMIT    = 100;
  const STEP_DELAY    = 80;
  const ACTION_DELAY  = 400;
  const CONFIRM_WAIT  = 6000;
  const REFRESH_DELAY = 150;
  const BATCH_SIZE    = 20;

  let isRunning    = false;
  let shouldStop   = false;
  let deletedCount = 0;
  let isLicensed   = false;

  // Restore count and license state from storage
  chrome.storage.local.get(['gpbd_deleted', 'gpbd_license', 'gpbd_license_valid'], data => {
    if (data.gpbd_deleted > 0) {
      deletedCount = data.gpbd_deleted;
      setProgress(deletedCount);
    }
    if (data.gpbd_license && data.gpbd_license_valid) {
      isLicensed = true;
      setLicenseUI(true);
    }
    updateStatusOnLoad();
  });

  function updateStatusOnLoad() {
    if (isLicensed) {
      setStatus(deletedCount > 0 ? `Resuming: ${deletedCount} photos deleted` : 'Ready (unlimited)');
    } else if (deletedCount >= FREE_LIMIT) {
      setStatus('Free limit reached (100 photos).');
    } else if (deletedCount > 0) {
      setStatus(`Resuming: ${deletedCount} deleted — ${FREE_LIMIT - deletedCount} remaining`);
    } else {
      setStatus('Ready');
    }
  }

  function saveCount() {
    chrome.storage.local.set({ gpbd_deleted: deletedCount });
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ──────────────────────────────────────────────────────────
  // Photo selection
  // ──────────────────────────────────────────────────────────

  function findUncheckedBoxes() {
    return Array.from(
      document.querySelectorAll('[role="checkbox"]:not([aria-checked="true"])')
    ).filter(el => {
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      return !label.includes('すべて') && !label.includes('all photo') && !label.includes('select all');
    });
  }

  function findPhotoTiles() {
    const strategies = [
      () => document.querySelectorAll('[data-latest-bg]'),
      () => document.querySelectorAll('div[jscontroller][data-p]'),
      () => document.querySelectorAll('[jsname="haAclf"]'),
      () => Array.from(document.querySelectorAll('div[jsaction]')).filter(el =>
        /googleusercontent|lh3\./.test(el.style.backgroundImage || '')
      ),
    ];
    for (const s of strategies) {
      const els = Array.from(s());
      if (els.length > 0) return els;
    }
    return [];
  }

  async function hoverTile(el) {
    const rect = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']
      .forEach(t => el.dispatchEvent(new MouseEvent(t, opts)));
    await sleep(40);
  }

  async function forceClick(el) {
    el.style.setProperty('opacity',        '1',       'important');
    el.style.setProperty('pointer-events', 'auto',    'important');
    el.style.setProperty('visibility',     'visible', 'important');
    el.click();
    await sleep(50);
    el.style.removeProperty('opacity');
    el.style.removeProperty('pointer-events');
    el.style.removeProperty('visibility');
  }

  async function scrollAndWaitForPhotos() {
    for (let i = 0; i < 5; i++) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      setStatus(`Scrolling for more photos... (${i + 1}/5)`);
      await sleep(1500);
      const boxes = findUncheckedBoxes();
      if (boxes.length > 0) return boxes;
    }
    return [];
  }

  // ──────────────────────────────────────────────────────────
  // Delete actions
  // ──────────────────────────────────────────────────────────

  function findConfirmButton() {
    const dialog =
      document.querySelector('[role="dialog"]') ||
      document.querySelector('[role="alertdialog"]') ||
      document.querySelector('[aria-modal="true"]');
    if (!dialog) return null;

    const buttons = Array.from(dialog.querySelectorAll('button, [role="button"]'))
      .filter(b => b.offsetParent !== null);
    if (buttons.length === 0) return null;

    const CANCEL = ['キャンセル', 'cancel', '閉じる', 'いいえ', 'close'];
    const nonCancel = buttons.filter(b => {
      const t = (b.textContent + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return !CANCEL.some(w => t.includes(w));
    });
    return nonCancel.length > 0 ? nonCancel[nonCancel.length - 1] : buttons[buttons.length - 1];
  }

  function hasOpenDialog() {
    return !!(document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
  }

  function clickDeleteButton() {
    const selectors = [
      'button[aria-label="Delete"]',   'button[aria-label="削除"]',
      'button[aria-label*="Delete"]',  'button[aria-label*="削除"]',
      'button[aria-label*="ゴミ箱"]',
    ];
    for (const sel of selectors) {
      try {
        const btn = document.querySelector(sel);
        if (btn) { btn.click(); return true; }
      } catch (_) {}
    }
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', keyCode: 46, bubbles: true })
    );
    return false;
  }

  async function waitAndConfirm() {
    const deadline = Date.now() + CONFIRM_WAIT;
    while (Date.now() < deadline) {
      if (shouldStop) return false;
      const btn = findConfirmButton();
      if (btn) { btn.click(); return true; }
      await sleep(300);
    }
    if (hasOpenDialog()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(400);
    }
    const checked = Array.from(
      document.querySelectorAll('[role="checkbox"][aria-checked="true"]')
    ).filter(el => {
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      return !label.includes('すべて') && !label.includes('all photo') && !label.includes('select all');
    });
    for (const cb of checked) await forceClick(cb);
    return false;
  }

  async function waitForDeletion() {
    await sleep(REFRESH_DELAY);
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const checked = document.querySelectorAll('[role="checkbox"][aria-checked="true"]');
      if (checked.length === 0) return;
      await sleep(80);
    }
  }

  // ──────────────────────────────────────────────────────────
  // Main deletion loop
  // ──────────────────────────────────────────────────────────

  async function runDeletion() {
    isRunning  = true;
    shouldStop = false;
    setRunningUI(true);
    setStatus('Starting...');

    while (!shouldStop) {
      // Free limit check (skipped if licensed)
      if (!isLicensed && deletedCount >= FREE_LIMIT) {
        showUpgradeView(deletedCount);
        break;
      }

      if (hasOpenDialog()) {
        const btn = findConfirmButton();
        if (btn) { btn.click(); await sleep(500); continue; }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await sleep(500);
        continue;
      }

      let boxes = findUncheckedBoxes();

      if (boxes.length === 0) {
        const tiles = findPhotoTiles();
        for (const tile of tiles.slice(0, 6)) await hoverTile(tile);
        boxes = findUncheckedBoxes();
      }

      if (boxes.length === 0) {
        boxes = await scrollAndWaitForPhotos();
      }

      if (boxes.length === 0) {
        setStatus(`No more photos found. ${deletedCount} deleted.`);
        break;
      }

      // Cap batch size to stay within free limit
      const batchLimit = isLicensed ? BATCH_SIZE : Math.min(BATCH_SIZE, FREE_LIMIT - deletedCount);

      let batchSelected = 0;
      for (const cb of boxes.slice(0, batchLimit)) {
        if (shouldStop) break;
        await forceClick(cb);
        batchSelected++;
        setStatus(`Selecting... ${batchSelected}`);
        await sleep(STEP_DELAY);
      }

      if (shouldStop) break;
      if (batchSelected === 0) continue;

      await sleep(ACTION_DELAY);
      clickDeleteButton();
      const confirmed = await waitAndConfirm();

      if (shouldStop) break;

      if (confirmed) {
        deletedCount += batchSelected;
        saveCount();
        setProgress(deletedCount);
        setStatus(`Deleting... ${deletedCount} total`);
        await waitForDeletion();
      } else {
        setStatus('Could not confirm deletion. Retrying...');
        await sleep(REFRESH_DELAY);
      }
    }

    isRunning = false;
    setRunningUI(false);

    if (shouldStop) {
      setProgress(deletedCount);
      setStatus(`Stopped. ${deletedCount} photos deleted.`);
    }
  }

  // ──────────────────────────────────────────────────────────
  // UI helpers
  // ──────────────────────────────────────────────────────────

  function setStatus(text) {
    const el = document.getElementById('gpbd-status');
    if (el) el.textContent = text;
  }

  function setProgress(count) {
    const fill  = document.getElementById('gpbd-fill');
    const label = document.getElementById('gpbd-count');
    const pct   = isLicensed ? 100 : Math.min((count / FREE_LIMIT) * 100, 100);
    if (fill)  fill.style.width = pct + '%';
    if (label) label.textContent = isLicensed ? `${count} (unlimited)` : `${count} / ${FREE_LIMIT}`;
  }

  function setRunningUI(running) {
    const startBtn     = document.getElementById('gpbd-start-btn');
    const stopBtn      = document.getElementById('gpbd-stop-btn');
    const progressWrap = document.getElementById('gpbd-progress-wrap');
    const notice       = document.getElementById('gpbd-notice');
    if (startBtn)     startBtn.classList.toggle('gpbd-hidden', running);
    if (stopBtn) {
      stopBtn.classList.toggle('gpbd-hidden', !running);
      stopBtn.textContent = '⏹ Stop';
      stopBtn.disabled    = false;
    }
    if (progressWrap) progressWrap.classList.toggle('gpbd-hidden', !running);
    if (notice)       notice.classList.toggle('gpbd-hidden', !running);
  }

  function setLicenseUI(valid) {
    const noteEl = document.getElementById('gpbd-note');
    if (noteEl) noteEl.classList.toggle('gpbd-hidden', valid);
    setProgress(deletedCount);
  }

  // ──────────────────────────────────────────────────────────
  // Upgrade prompt
  // ──────────────────────────────────────────────────────────

  function showUpgradeView(count) {
    isRunning = false;
    setRunningUI(false);
    setProgress(count ?? FREE_LIMIT);
    const body = document.getElementById('gpbd-body');
    if (!body) return;
    body.querySelector('.gpbd-upgrade')?.remove();
    const div = document.createElement('div');
    div.className = 'gpbd-upgrade';
    div.innerHTML = `
      <p class="gpbd-upgrade-title">🎉 ${FREE_LIMIT} photos deleted!</p>
      <p class="gpbd-upgrade-desc">You've reached the free limit.<br>Enter a license key to delete unlimited photos.</p>
    `;
    body.appendChild(div);
  }

  // ──────────────────────────────────────────────────────────
  // Confirm modal / start / stop
  // ──────────────────────────────────────────────────────────

  function showConfirmModal() {
    if (!isLicensed && deletedCount >= FREE_LIMIT) {
      showUpgradeView(deletedCount);
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'gpbd-overlay';
    overlay.innerHTML = `
      <div class="gpbd-modal" role="dialog" aria-modal="true">
        <div class="gpbd-modal-icon">⚠️</div>
        <h2 class="gpbd-modal-title">Confirm Bulk Delete</h2>
        <p class="gpbd-modal-desc">
          Photos on this page will be selected from the top<br>
          and moved to the <strong>Trash</strong>.<br>
          The page will auto-scroll to load more photos.<br><br>
          ${isLicensed
            ? '📋 Licensed: <strong>Unlimited</strong> photos'
            : `Free plan: up to <strong>${FREE_LIMIT} photos</strong>.`}
        </p>
        <div class="gpbd-modal-actions">
          <button class="gpbd-btn gpbd-btn-secondary" id="gpbd-modal-cancel">Cancel</button>
          <button class="gpbd-btn gpbd-btn-danger"    id="gpbd-modal-ok">Start Deleting</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    document.getElementById('gpbd-modal-cancel').addEventListener('click', () => overlay.remove());
    document.getElementById('gpbd-modal-ok').addEventListener('click', () => {
      overlay.remove();
      runDeletion();
    });
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  }

  function stopDeletion() {
    if (!isRunning) return;
    shouldStop = true;
    const btn = document.getElementById('gpbd-stop-btn');
    if (btn) { btn.textContent = 'Stopping...'; btn.disabled = true; }
    setStatus('Stopping...');
  }

  // ──────────────────────────────────────────────────────────
  // Floating panel
  // ──────────────────────────────────────────────────────────

  function createPanel() {
    const panel = document.createElement('div');
    panel.id = 'gpbd-panel';
    panel.innerHTML = `
      <div class="gpbd-header" id="gpbd-drag-handle">
        <span class="gpbd-title">🗑️ Bulk Delete</span>
        <button class="gpbd-icon-btn" id="gpbd-toggle" title="Minimize / Expand">−</button>
      </div>
      <div id="gpbd-body" class="gpbd-body">
        <div id="gpbd-notice" class="gpbd-notice gpbd-hidden">
          📌 Keep this tab open while deleting.<br>You can work in other windows.
        </div>
        <div class="gpbd-row">
          <span id="gpbd-status" class="gpbd-status">Ready</span>
          <span id="gpbd-count"  class="gpbd-count">0 / ${FREE_LIMIT}</span>
        </div>
        <div id="gpbd-progress-wrap" class="gpbd-progress-wrap gpbd-hidden">
          <div class="gpbd-track"><div class="gpbd-fill" id="gpbd-fill"></div></div>
        </div>
        <div class="gpbd-actions">
          <button class="gpbd-btn gpbd-btn-primary" id="gpbd-start-btn">Start Bulk Delete</button>
          <button class="gpbd-btn gpbd-btn-danger gpbd-hidden" id="gpbd-stop-btn">⏹ Stop</button>
        </div>
        <p class="gpbd-note" id="gpbd-note">※ Free plan: up to ${FREE_LIMIT} photos</p>
      </div>
    `;
    document.body.appendChild(panel);

    document.getElementById('gpbd-start-btn').addEventListener('click', showConfirmModal);
    document.getElementById('gpbd-stop-btn').addEventListener('click', stopDeletion);

    document.getElementById('gpbd-toggle').addEventListener('click', e => {
      e.stopPropagation();
      const body = document.getElementById('gpbd-body');
      const btn  = document.getElementById('gpbd-toggle');
      if (!body || !btn) return;
      const hidden = body.style.display === 'none';
      body.style.display = hidden ? 'block' : 'none';
      btn.textContent    = hidden ? '−' : '+';
    });

    makeDraggable(panel, document.getElementById('gpbd-drag-handle'));
  }

  function makeDraggable(panel, handle) {
    let dragging = false, ox = 0, oy = 0;
    handle.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON') return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      panel.style.userSelect = 'none';
    });
    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      panel.style.left   = (e.clientX - ox) + 'px';
      panel.style.top    = (e.clientY - oy) + 'px';
      panel.style.right  = 'auto';
      panel.style.bottom = 'auto';
    });
    document.addEventListener('mouseup', () => {
      dragging = false;
      panel.style.userSelect = '';
    });
  }

  createPanel();
})();
