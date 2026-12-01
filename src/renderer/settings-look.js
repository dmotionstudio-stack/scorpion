// Settings → General, the part about how Scorpion looks and runs:
// Performance (Full, Balanced, Light, and Light on battery), accessibility, the orb's look,
// its shortcut, and showing the
// welcome again. Its own module (show the values, wire the controls), the
// first part of Settings moved out of app.js.
export const PERF_LEVELS = ['full', 'balanced', 'light'];

// "Now: Light (on battery)" when the level in use isn't the one chosen.
export function perfNote(chosen, now) {
  return now && now !== chosen ? `Now: ${now[0].toUpperCase()}${now.slice(1)} (on battery)` : '';
}

// ctx: { $, api, S, setSetting, toast, IX, startWelcome }
export function initLookSettings({ $, api, S, setSetting, toast, IX, startWelcome }) {
  function render() {
    const chosen = PERF_LEVELS.includes(S.settings.performance) ? S.settings.performance : 'full';
    $('#perf-level').value = chosen;
    $('#perf-battery').checked = Boolean(S.settings.performanceOnBattery);
    $('#perf-now').textContent = perfNote(chosen, S.perf);
    $('#orb-look').value = S.settings.orbLook === 'humanoid' ? 'humanoid' : 'classic';
    $('#orb-style').value = ['glass', 'wireframe'].includes(S.settings.orbStyle) ? S.settings.orbStyle : 'hologram';
    $('#orb-glow').value = ['soft', 'bright'].includes(S.settings.orbGlow) ? S.settings.orbGlow : 'normal';
    $('#orb-sounds').checked = S.settings.orbSounds !== false;
    $('#orb-lines').value = ['full', 'off'].includes(S.settings.orbLines) ? S.settings.orbLines : 'subtle';
    if (document.activeElement !== $('#orb-shortcut')) $('#orb-shortcut').value = S.settings.orbShortcut ?? 'Super+Space';
    $('#ui-scale').value = ['1', '1.25', '1.5', '1.75', '2', '2.5'].includes(String(S.settings.uiScale)) ? String(S.settings.uiScale) : 'auto';
    const access = S.settings.access || {};
    for (const box of document.querySelectorAll('[data-access]')) box.checked = Boolean(access[box.dataset.access]);
  }

  // Light runs the smaller model and loads no other: said before it is turned on.
  const LIGHT_WARNING = 'Light mode runs Scorpion on the smaller, faster model and will not load other models while it is on, even one you chose (on battery: only while unplugged). Your chosen model comes back on Full or Balanced.\n\nTurn it on?';
  $('#perf-level').onchange = (e) => {
    if (e.target.value === 'light' && S.settings.performance !== 'light' && !confirm(LIGHT_WARNING)) { e.target.value = S.settings.performance || 'full'; return; }
    setSetting({ performance: e.target.value });
  };
  $('#perf-battery').onchange = (e) => {
    if (e.target.checked && !confirm(LIGHT_WARNING)) { e.target.checked = false; return; }
    setSetting({ performanceOnBattery: e.target.checked });
  };
  $('#ui-scale').onchange = (e) => setSetting({ uiScale: e.target.value }); // takes effect at once (main.js applyZoom)
  $('#orb-look').onchange = async (e) => {
    S.settings = await api.updateSettings({ orbLook: e.target.value });
    if (IX.open) toast('The new look shows the next time the orb opens.');
  };
  const applyLook = async () => {
    S.settings = await api.updateSettings({ orbStyle: $('#orb-style').value, orbGlow: $('#orb-glow').value });
    IX.orb?.setLook?.({ style: $('#orb-style').value, glow: $('#orb-glow').value }); // at once
  };
  $('#orb-style').onchange = applyLook;
  $('#orb-glow').onchange = applyLook;
  $('#orb-sounds').onchange = async (e) => { S.settings = await api.updateSettings({ orbSounds: e.target.checked }); };
  $('#orb-lines').onchange = async (e) => {
    S.settings = await api.updateSettings({ orbLines: e.target.value });
    IX.orb?.setLines?.(e.target.value); // at once
  };
  // The orb shortcut is tried as soon as you finish typing it (Enter, or click away).
  const applyShortcut = async () => {
    const got = await api.orbShortcut($('#orb-shortcut').value.trim());
    $('#orb-shortcut-now').textContent = got ? `In use: ${got}` : 'That combination is taken by the system or another app.';
    if (got) document.dispatchEvent(new Event('settings-saved'));
  };
  $('#orb-shortcut').onchange = applyShortcut;
  $('#orb-shortcut').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  // Accessibility: each switch takes effect at once (main.js applyAccess).
  for (const box of document.querySelectorAll('[data-access]')) {
    box.onchange = async () => {
      try { S.settings.access = await api.sysAccess({ feature: box.dataset.access, on: box.checked }); } catch (err) { box.checked = !box.checked; toast(err.message || String(err)); }
    };
  }
  $('#welcome-again').onclick = () => startWelcome();
  render();
  return { render };
}
