'use strict';

const FREE_LIMIT   = 100;
const PURCHASE_URL = 'https://saitoomasaki.lemonsqueezy.com/checkout/buy/a7574107-b1f7-45c4-b845-2f7f19341139';

document.addEventListener('DOMContentLoaded', async () => {
  const data = await chrome.storage.local.get(['gpbd_deleted', 'gpbd_license', 'gpbd_license_valid']);
  const deletedCount = data.gpbd_deleted || 0;
  const isLicensed   = !!(data.gpbd_license && data.gpbd_license_valid);

  renderStatus(deletedCount, isLicensed);

  // Open Google Photos
  document.getElementById('open-btn').addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://photos.google.com' });
  });

  // Purchase button
  document.getElementById('purchase-btn').addEventListener('click', () => {
    chrome.tabs.create({ url: PURCHASE_URL });
  });

  // License activation
  document.getElementById('license-save').addEventListener('click', () => {
    const key      = document.getElementById('license-input').value.trim();
    const statusEl = document.getElementById('license-status');
    if (!key) {
      statusEl.textContent = 'Please enter a license key.';
      statusEl.style.color = '#d93025';
      return;
    }

    statusEl.textContent = 'Verifying...';
    statusEl.style.color = '#5f6368';

    chrome.runtime.sendMessage({ type: 'VALIDATE_LICENSE', key }, res => {
      if (chrome.runtime.lastError || !res) {
        statusEl.textContent = 'An error occurred. Please try again.';
        statusEl.style.color = '#d93025';
        return;
      }
      if (res.valid) {
        chrome.storage.local.set({ gpbd_license: key, gpbd_license_valid: true });
        renderStatus(deletedCount, true);
      } else {
        chrome.storage.local.remove(['gpbd_license', 'gpbd_license_valid']);
        statusEl.textContent = 'Invalid license key.';
        statusEl.style.color = '#d93025';
      }
    });
  });
});

function renderStatus(deletedCount, isLicensed) {
  const cardFree       = document.getElementById('license-card-free');
  const cardPro        = document.getElementById('license-card-pro');
  const licenseSection = document.getElementById('license-section');
  const purchaseWrap   = document.getElementById('purchase-wrap');
  const remainingWrap  = document.getElementById('remaining-wrap');
  const exhaustedWrap  = document.getElementById('exhausted-wrap');
  const fill           = document.getElementById('remaining-fill');
  const label          = document.getElementById('remaining-label');

  if (isLicensed) {
    cardFree.style.display       = 'none';
    cardPro.style.display        = 'block';
    licenseSection.style.display = 'none';
    purchaseWrap.style.display   = 'none';
  } else {
    cardFree.style.display       = 'block';
    cardPro.style.display        = 'none';
    licenseSection.style.display = 'block';
    purchaseWrap.style.display   = 'block';

    const remaining = Math.max(0, FREE_LIMIT - deletedCount);
    const usedPct   = Math.min((deletedCount / FREE_LIMIT) * 100, 100);

    if (remaining === 0) {
      remainingWrap.style.display = 'none';
      exhaustedWrap.style.display = 'block';
      fill.style.width            = '100%';
      fill.style.background       = '#d93025';
    } else {
      remainingWrap.style.display = 'block';
      exhaustedWrap.style.display = 'none';
      fill.style.width            = usedPct + '%';
      fill.style.background       = usedPct >= 80 ? '#f29900' : '#1a73e8';
      label.textContent           = `${remaining} remaining (${deletedCount} / ${FREE_LIMIT} used)`;
    }
  }
}
