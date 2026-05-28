'use strict';

// LemonSqueezy License API を呼び出す
async function callLemonSqueezy(key) {
  try {
    const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `license_key=${encodeURIComponent(key)}`,
    });
    if (!res.ok) return false;
    const json = await res.json();
    return json.valid === true;
  } catch {
    return null; // ネットワークエラー（前回の状態を維持させる）
  }
}

// 拡張起動時に保存済みキーを再検証
async function revalidateStoredLicense() {
  const data = await chrome.storage.local.get('gpbd_license');
  if (!data.gpbd_license) return;

  const valid = await callLemonSqueezy(data.gpbd_license);
  if (valid === null) return; // ネットワークエラーは無視して現状維持

  if (valid) {
    await chrome.storage.local.set({ gpbd_license_valid: true });
  } else {
    // キーが失効した場合はクリア
    await chrome.storage.local.remove(['gpbd_license', 'gpbd_license_valid']);
  }
}

chrome.runtime.onInstalled.addListener(revalidateStoredLicense);
chrome.runtime.onStartup.addListener(revalidateStoredLicense);

// popup / content からの検証リクエストを処理
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'VALIDATE_LICENSE') {
    callLemonSqueezy(msg.key).then(valid => sendResponse({ valid }));
    return true;
  }
});
