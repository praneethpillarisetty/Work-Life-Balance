# Pulse: The Work-Life RPG

Pulse is a Manifest V3 Chrome Extension MVP that turns your workday into a lightweight RPG loop:

- Work domains drain your Energy.
- Rest domains restore your Energy.
- Idle recovery slowly refills Energy.
- Completing Focus Quests earns Coins.
- A Hard-Stop protocol nudges you to log off at end-of-day.

## Features

### 1) Energy System (0-100)
- Default energy starts at **80**.
- Background service worker ticks every 1 minute using `chrome.alarms`.
- Mode detection uses:
  - `chrome.idle` for idle state,
  - active tab domain via `chrome.tabs`.
- Per-minute behavior:
  - Work domain: `-2 energy`
  - Rest domain: `+2 energy`
  - Idle: `+1 energy`
  - Neutral: `0`
- Energy is clamped between `0` and `100`.
- Stored in `chrome.storage.local`.

Default work domains:
- github.com
- jira.com
- atlassian.net
- docs.google.com
- sheets.google.com
- slack.com
- teams.microsoft.com
- zoom.us

Default rest domains:
- youtube.com
- spotify.com
- netflix.com
- reddit.com
- medium.com

### 2) Popup Dashboard
The popup includes:
- App title
- Energy gauge + percentage
- Current mode (Work / Rest / Idle / Neutral)
- Coins balance
- Daily streak placeholder
- Focus quest list
- Add quest input
- Complete/Delete quest actions
- End-of-day time setting
- Hard-Stop toggle
- Reset day button

### 3) Focus Quests
- Quest schema:
  - `id`
  - `title`
  - `completed`
  - `createdAt`
- Completing a quest grants:
  - `+10 coins`
  - `+5 energy` (clamped)
- Quests and coins persist in storage.
- Popup displays a “Quest Complete +10 Coins” animation toast.

### 4) Hard-Stop Protocol
- End-of-day time defaults to `18:00`.
- Can be enabled/disabled.
- At or after end-of-day:
  - background sets `hardStopActive = true`
  - sends message to active tab
  - content script shows full-page overlay:
    - “Quest Log Closed. Time to recharge!”
    - Current time
    - “Dismiss for 15 minutes”
    - “Disable for today”
- Dismiss hides overlay for 15 minutes.
- Disable-for-today suppresses overlay until next day.

### 5) Daily Reset Behavior
The service worker auto-resets hard-stop suppression flags each new date:
- `hardStopActive`
- `hardStopDisabledDate`
- `hardStopDismissUntil`

## Storage Schema
The extension uses `chrome.storage.local` keys:
- `energy`
- `coins`
- `quests`
- `endOfDayTime`
- `hardStopEnabled`
- `hardStopActive`
- `hardStopDisabledDate`
- `hardStopDismissUntil`
- `currentMode`
- `lastResetDate`

## File Structure

- `manifest.json` – MV3 config, permissions, service worker, content script
- `background.js` – minute tick logic, energy updates, hard-stop orchestration
- `content.js` – hard-stop overlay injection and actions
- `popup.html` – RPG dashboard layout
- `popup.css` – dark neon styling and animations
- `popup.js` – popup rendering and interactions
- `README.md` – setup and testing guide

## Load as Unpacked Extension
1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right)
3. Click **Load unpacked**
4. Select this extension folder

## How to Test
1. **Energy drain on work**
   - Open an active tab on `https://github.com`
   - Wait one minute and confirm energy decreases by 2
2. **Energy restore on rest**
   - Open `https://youtube.com`
   - Wait one minute and confirm energy increases by 2
3. **Quest rewards**
   - Add a quest in the popup
   - Complete it and verify:
     - +10 coins
     - +5 energy
     - completion toast animation
4. **Hard-stop overlay**
   - Set End of Day to the current time (or one minute earlier)
   - Ensure Hard-Stop is enabled
   - Wait up to one minute for the alarm tick
   - Overlay should appear on normal web pages

## Troubleshooting
- **Overlay not showing:**
  - Ensure page is `http` or `https` (Chrome blocks content scripts on `chrome://` pages).
  - Confirm Hard-Stop is enabled in popup.
  - Set End of Day to current time and wait for next minute tick.
- **Energy not changing:**
  - Keep the target tab active in focused window.
  - Wait for the 1-minute alarm interval.
  - Check if browser is detected as idle (idle mode changes behavior).
- **Popup not updating:**
  - Reopen popup after changes; popup state reloads on open.
- **Service worker sleeping:**
  - This is expected in MV3; alarms wake it on schedule.
