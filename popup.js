const energyValueEl = document.getElementById('energyValue');
const energyFillEl = document.getElementById('energyFill');
const currentModeEl = document.getElementById('currentMode');
const coinsValueEl = document.getElementById('coinsValue');
const questFormEl = document.getElementById('questForm');
const questInputEl = document.getElementById('questInput');
const questListEl = document.getElementById('questList');
const endOfDayTimeEl = document.getElementById('endOfDayTime');
const hardStopToggleEl = document.getElementById('hardStopToggle');
const resetDayBtnEl = document.getElementById('resetDayBtn');
const toastEl = document.getElementById('toast');

let currentState = null;

document.addEventListener('DOMContentLoaded', init);

async function init() {
  await refreshState();
  setupEventListeners();
}

function setupEventListeners() {
  questFormEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = questInputEl.value.trim();
    if (!title) return;

    const response = await sendMessage({ type: 'PULSE_ADD_QUEST', title });
    if (response?.ok) {
      questInputEl.value = '';
      applyState(response.state);
    }
  });

  endOfDayTimeEl.addEventListener('change', async () => {
    const response = await sendMessage({
      type: 'PULSE_UPDATE_SETTINGS',
      payload: { endOfDayTime: endOfDayTimeEl.value }
    });

    if (response?.ok) {
      applyState(response.state);
    }
  });

  hardStopToggleEl.addEventListener('change', async () => {
    const response = await sendMessage({
      type: 'PULSE_UPDATE_SETTINGS',
      payload: { hardStopEnabled: hardStopToggleEl.checked }
    });

    if (response?.ok) {
      applyState(response.state);
    }
  });

  resetDayBtnEl.addEventListener('click', async () => {
    const response = await sendMessage({ type: 'PULSE_RESET_DAY' });
    if (response?.ok) {
      applyState(response.state);
      showToast('Day reset. You are ready for a new run.');
    }
  });
}

async function refreshState() {
  const response = await sendMessage({ type: 'PULSE_GET_STATE' });
  if (response?.ok) {
    applyState(response.state);
  }
}

function applyState(state) {
  currentState = state;

  const energy = clamp(Number(state.energy) || 0, 0, 100);
  energyValueEl.textContent = `${energy}%`;
  energyFillEl.style.width = `${energy}%`;

  currentModeEl.textContent = state.currentMode || 'Neutral';
  coinsValueEl.textContent = String(state.coins || 0);

  endOfDayTimeEl.value = state.endOfDayTime || '18:00';
  hardStopToggleEl.checked = Boolean(state.hardStopEnabled);

  renderQuests(state.quests || []);
}

function renderQuests(quests) {
  questListEl.innerHTML = '';

  if (quests.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'quest-item';
    empty.innerHTML = '<span class="title">No quests yet. Add one to begin your run.</span>';
    questListEl.appendChild(empty);
    return;
  }

  quests.forEach((quest) => {
    const item = document.createElement('li');
    item.className = `quest-item ${quest.completed ? 'completed' : ''}`;

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = quest.title;

    const completeBtn = document.createElement('button');
    completeBtn.type = 'button';
    completeBtn.className = 'mini-btn';
    completeBtn.textContent = quest.completed ? 'Done' : 'Complete';
    completeBtn.disabled = quest.completed;

    completeBtn.addEventListener('click', async () => {
      const response = await sendMessage({ type: 'PULSE_COMPLETE_QUEST', id: quest.id });
      if (response?.ok) {
        applyState(response.state);
        showToast('Quest Complete +10 Coins');
      }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'mini-btn delete-btn';
    deleteBtn.textContent = 'Delete';

    deleteBtn.addEventListener('click', async () => {
      const response = await sendMessage({ type: 'PULSE_DELETE_QUEST', id: quest.id });
      if (response?.ok) {
        applyState(response.state);
      }
    });

    item.appendChild(title);
    item.appendChild(completeBtn);
    item.appendChild(deleteBtn);
    questListEl.appendChild(item);
  });
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth;
  toastEl.classList.add('show');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sendMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          console.warn('Pulse popup message error:', chrome.runtime.lastError.message);
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }

        resolve(response || { ok: false });
      });
    } catch (error) {
      console.error('Pulse popup failed to send message:', error);
      resolve({ ok: false, error: error.message || 'Unknown error' });
    }
  });
}
