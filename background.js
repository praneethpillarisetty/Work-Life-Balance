const DEFAULTS = {
  energy: 80,
  coins: 0,
  quests: [],
  endOfDayTime: '18:00',
  hardStopEnabled: true,
  hardStopActive: false,
  hardStopDisabledDate: '',
  hardStopDismissUntil: 0,
  currentMode: 'Neutral',
  lastResetDate: getTodayKey()
};

const WORK_DOMAINS = [
  'github.com',
  'jira.com',
  'atlassian.net',
  'docs.google.com',
  'sheets.google.com',
  'slack.com',
  'teams.microsoft.com',
  'zoom.us'
];

const REST_DOMAINS = [
  'youtube.com',
  'spotify.com',
  'netflix.com',
  'reddit.com',
  'medium.com'
];

const TICK_ALARM = 'pulse_tick';

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  await createTickAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureDefaults();
  await createTickAlarm();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== TICK_ALARM) return;
  await runMinuteTick();
});

chrome.tabs.onActivated.addListener(async () => {
  await updateModeOnly();
});

chrome.windows.onFocusChanged.addListener(async () => {
  await updateModeOnly();
});

chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, _tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    await updateModeOnly();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => {
      console.error('Pulse background message error:', error);
      sendResponse({ ok: false, error: error.message || 'Unknown error' });
    });
  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case 'PULSE_GET_STATE':
      return { state: await getState() };
    case 'PULSE_ADD_QUEST':
      return { state: await addQuest(message.title) };
    case 'PULSE_COMPLETE_QUEST':
      return { state: await completeQuest(message.id) };
    case 'PULSE_DELETE_QUEST':
      return { state: await deleteQuest(message.id) };
    case 'PULSE_UPDATE_SETTINGS':
      return { state: await updateSettings(message.payload || {}) };
    case 'PULSE_RESET_DAY':
      return { state: await resetDay() };
    case 'PULSE_DISMISS_HARD_STOP':
      return { state: await dismissHardStop(message.minutes || 15) };
    case 'PULSE_DISABLE_HARD_STOP_TODAY':
      return { state: await disableHardStopForToday() };
    default:
      return { state: await getState() };
  }
}

async function ensureDefaults() {
  const current = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const missing = {};

  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (typeof current[key] === 'undefined') {
      missing[key] = value;
    }
  }

  if (Object.keys(missing).length > 0) {
    await chrome.storage.local.set(missing);
  }
}

async function createTickAlarm() {
  const existing = await chrome.alarms.get(TICK_ALARM);
  if (!existing) {
    await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  }
}

async function runMinuteTick() {
  await ensureDefaults();
  await resetHardStopForNewDay();

  const mode = await detectMode();
  const state = await getState();

  let energyDelta = 0;
  if (mode === 'Idle') {
    energyDelta = 1;
  } else if (mode === 'Work') {
    energyDelta = -2;
  } else if (mode === 'Rest') {
    energyDelta = 2;
  }

  const energy = clamp(state.energy + energyDelta, 0, 100);

  await chrome.storage.local.set({
    energy,
    currentMode: mode
  });

  await evaluateHardStop();
}

async function updateModeOnly() {
  const mode = await detectMode();
  await chrome.storage.local.set({ currentMode: mode });
}

async function detectMode() {
  const idleState = await chrome.idle.queryState(60);
  if (idleState !== 'active') {
    return 'Idle';
  }

  const tab = await getActiveTab();
  const hostname = getHostname(tab?.url);

  if (!hostname) return 'Neutral';
  if (matchesDomain(hostname, WORK_DOMAINS)) return 'Work';
  if (matchesDomain(hostname, REST_DOMAINS)) return 'Rest';
  return 'Neutral';
}

function matchesDomain(hostname, domains) {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

async function getActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tab || null;
  } catch (error) {
    console.warn('Failed to query active tab:', error);
    return null;
  }
}

function getHostname(url) {
  if (!url || !/^https?:/i.test(url)) return null;

  try {
    return new URL(url).hostname;
  } catch (_error) {
    return null;
  }
}

async function evaluateHardStop() {
  const state = await getState();
  const now = new Date();

  if (!state.hardStopEnabled) {
    if (state.hardStopActive) {
      await chrome.storage.local.set({ hardStopActive: false });
    }
    return;
  }

  if (state.hardStopDisabledDate === getTodayKey()) {
    if (state.hardStopActive) {
      await chrome.storage.local.set({ hardStopActive: false });
    }
    return;
  }

  if (Date.now() < Number(state.hardStopDismissUntil || 0)) {
    if (state.hardStopActive) {
      await chrome.storage.local.set({ hardStopActive: false });
    }
    return;
  }

  const [hours, minutes] = parseTime(state.endOfDayTime);
  const reachedEndTime = now.getHours() > hours || (now.getHours() === hours && now.getMinutes() >= minutes);

  if (reachedEndTime) {
    await chrome.storage.local.set({ hardStopActive: true });
    await notifyActiveTabHardStop();
  } else if (state.hardStopActive) {
    await chrome.storage.local.set({ hardStopActive: false });
  }
}

async function notifyActiveTabHardStop() {
  const tab = await getActiveTab();
  if (!tab?.id || !/^https?:/i.test(tab.url || '')) return;

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'PULSE_HARD_STOP_SHOW' });
  } catch (error) {
    console.warn('Could not send hard-stop message to tab:', error);
  }
}

function parseTime(timeStr) {
  const safeTime = typeof timeStr === 'string' && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '18:00';
  const [h, m] = safeTime.split(':').map(Number);
  return [Number.isFinite(h) ? h : 18, Number.isFinite(m) ? m : 0];
}

async function resetHardStopForNewDay() {
  const today = getTodayKey();
  const state = await getState();

  if (state.lastResetDate !== today) {
    await chrome.storage.local.set({
      lastResetDate: today,
      hardStopActive: false,
      hardStopDisabledDate: '',
      hardStopDismissUntil: 0
    });
  }
}

function getTodayKey() {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

async function getState() {
  await ensureDefaults();
  return chrome.storage.local.get(Object.keys(DEFAULTS));
}

async function addQuest(title) {
  const cleaned = String(title || '').trim();
  if (!cleaned) {
    throw new Error('Quest title cannot be empty.');
  }

  const state = await getState();
  const quest = {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: cleaned,
    completed: false,
    createdAt: new Date().toISOString()
  };

  const quests = [quest, ...state.quests];
  await chrome.storage.local.set({ quests });
  return getState();
}

async function completeQuest(id) {
  const state = await getState();
  let found = false;

  const quests = state.quests.map((quest) => {
    if (quest.id === id && !quest.completed) {
      found = true;
      return { ...quest, completed: true };
    }
    return quest;
  });

  if (found) {
    const coins = state.coins + 10;
    const energy = clamp(state.energy + 5, 0, 100);
    await chrome.storage.local.set({ quests, coins, energy });
  }

  return getState();
}

async function deleteQuest(id) {
  const state = await getState();
  const quests = state.quests.filter((quest) => quest.id !== id);
  await chrome.storage.local.set({ quests });
  return getState();
}

async function updateSettings(payload) {
  const patch = {};

  if (typeof payload.endOfDayTime === 'string' && /^\d{2}:\d{2}$/.test(payload.endOfDayTime)) {
    patch.endOfDayTime = payload.endOfDayTime;
  }

  if (typeof payload.hardStopEnabled === 'boolean') {
    patch.hardStopEnabled = payload.hardStopEnabled;
    if (!payload.hardStopEnabled) {
      patch.hardStopActive = false;
    }
  }

  if (Object.keys(patch).length > 0) {
    await chrome.storage.local.set(patch);
  }

  await evaluateHardStop();
  return getState();
}

async function resetDay() {
  const reset = {
    energy: 80,
    coins: 0,
    quests: [],
    currentMode: 'Neutral',
    hardStopActive: false,
    hardStopDismissUntil: 0,
    hardStopDisabledDate: '',
    lastResetDate: getTodayKey()
  };

  await chrome.storage.local.set(reset);
  return getState();
}

async function dismissHardStop(minutes) {
  const millis = Math.max(1, Number(minutes) || 15) * 60 * 1000;
  await chrome.storage.local.set({
    hardStopDismissUntil: Date.now() + millis,
    hardStopActive: false
  });
  return getState();
}

async function disableHardStopForToday() {
  await chrome.storage.local.set({
    hardStopDisabledDate: getTodayKey(),
    hardStopDismissUntil: 0,
    hardStopActive: false
  });
  return getState();
}
