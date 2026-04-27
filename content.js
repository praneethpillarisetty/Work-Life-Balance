const OVERLAY_ID = 'pulse-hard-stop-overlay';
const STYLE_ID = 'pulse-hard-stop-style';

chrome.runtime.onMessage.addListener((message, _sender, _sendResponse) => {
  if (message?.type === 'PULSE_HARD_STOP_SHOW') {
    checkAndRenderOverlay();
  }
});

// Check once when the content script runs in case hard-stop became active before this page loaded.
checkAndRenderOverlay();

async function checkAndRenderOverlay() {
  try {
    const state = await chrome.storage.local.get([
      'hardStopActive',
      'hardStopEnabled',
      'hardStopDisabledDate',
      'hardStopDismissUntil'
    ]);

    const today = getTodayKey();
    const dismissed = Date.now() < Number(state.hardStopDismissUntil || 0);
    const disabledToday = state.hardStopDisabledDate === today;

    const shouldShow = Boolean(state.hardStopEnabled) && Boolean(state.hardStopActive) && !dismissed && !disabledToday;

    if (shouldShow) {
      injectOverlay();
    } else {
      removeOverlay();
    }
  } catch (error) {
    console.warn('Pulse content script failed to evaluate hard-stop state:', error);
  }
}

function injectOverlay() {
  if (document.getElementById(OVERLAY_ID)) {
    updateTimeLabel();
    return;
  }

  injectStyles();

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="pulse-overlay-card">
      <h1>Quest Log Closed. Time to recharge!</h1>
      <p class="pulse-overlay-subtitle">You did enough for today. Rest is part of the grind too.</p>
      <p class="pulse-overlay-time" id="pulse-overlay-time">Current time: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
      <div class="pulse-overlay-actions">
        <button id="pulse-dismiss-btn" type="button">Dismiss for 15 minutes</button>
        <button id="pulse-disable-btn" type="button" class="secondary">Disable for today</button>
      </div>
    </div>
  `;

  document.documentElement.appendChild(overlay);

  const dismissBtn = document.getElementById('pulse-dismiss-btn');
  const disableBtn = document.getElementById('pulse-disable-btn');

  dismissBtn?.addEventListener('click', async () => {
    await sendMessage({ type: 'PULSE_DISMISS_HARD_STOP', minutes: 15 });
    removeOverlay();
  });

  disableBtn?.addEventListener('click', async () => {
    await sendMessage({ type: 'PULSE_DISABLE_HARD_STOP_TODAY' });
    removeOverlay();
  });
}

function removeOverlay() {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) {
    existing.remove();
  }
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: grid;
      place-items: center;
      background: radial-gradient(circle at top, rgba(79, 70, 229, 0.35), rgba(5, 8, 20, 0.92) 45%);
      backdrop-filter: blur(3px);
      padding: 24px;
      box-sizing: border-box;
      font-family: Inter, Segoe UI, Arial, sans-serif;
    }

    #${OVERLAY_ID} .pulse-overlay-card {
      width: min(520px, 100%);
      border-radius: 18px;
      border: 1px solid rgba(56, 189, 248, 0.65);
      background: linear-gradient(180deg, rgba(10, 15, 36, 0.98), rgba(11, 16, 30, 0.96));
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6), 0 0 26px rgba(56, 189, 248, 0.2);
      padding: 28px;
      color: #e2e8f0;
      text-align: center;
    }

    #${OVERLAY_ID} h1 {
      margin: 0 0 10px;
      font-size: 1.45rem;
      line-height: 1.3;
      color: #67e8f9;
    }

    #${OVERLAY_ID} .pulse-overlay-subtitle {
      margin: 0 0 14px;
      color: #cbd5e1;
      line-height: 1.5;
    }

    #${OVERLAY_ID} .pulse-overlay-time {
      margin: 0 0 20px;
      color: #93c5fd;
      font-weight: 600;
    }

    #${OVERLAY_ID} .pulse-overlay-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    #${OVERLAY_ID} button {
      border: 0;
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 0.92rem;
      font-weight: 600;
      cursor: pointer;
      color: #081122;
      background: linear-gradient(180deg, #67e8f9, #22d3ee);
    }

    #${OVERLAY_ID} button.secondary {
      color: #e2e8f0;
      background: rgba(51, 65, 85, 0.75);
      border: 1px solid rgba(148, 163, 184, 0.45);
    }

    @media (max-width: 560px) {
      #${OVERLAY_ID} .pulse-overlay-actions {
        grid-template-columns: 1fr;
      }
    }
  `;

  document.documentElement.appendChild(style);
}

function updateTimeLabel() {
  const el = document.getElementById('pulse-overlay-time');
  if (el) {
    el.textContent = `Current time: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
}

function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function sendMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, () => {
        resolve();
      });
    } catch (_error) {
      resolve();
    }
  });
}
