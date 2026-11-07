// Settings → General → Kids mode: the child's first name, age level and time
// each day, and turning Kids mode on with the PIN (choosing one first if there
// is none). The main process checks the PIN and keeps the limits (kids.js);
// the app then reloads into the kids screen.

// ctx: { $, api, toast, errText }
export function initKidsSettings({ $, api, toast, errText }) {
  let K = null;

  function render() {
    if (!K) return;
    if (document.activeElement !== $('#kids-name')) $('#kids-name').value = K.name || '';
    $('#kids-age').value = String(K.age);
    const minutes = [...$('#kids-minutes').options].some((o) => o.value === String(K.dailyMinutes)) ? String(K.dailyMinutes) : '60';
    $('#kids-minutes').value = minutes;
    $('#kids-pin').placeholder = K.hasPin ? 'Your PIN' : 'Choose a PIN, 4–8 digits';
    $('#kids-note').textContent = K.hasPin
      ? 'Your PIN turns it on, and later opens Grown-ups on the kids screen.'
      : 'This PIN will be the only way out of Kids mode, and also unlocks face lock. Keep it to yourself.';
  }

  const save = async () => {
    try { K = await api.kidsSave({ name: $('#kids-name').value, age: Number($('#kids-age').value), dailyMinutes: Number($('#kids-minutes').value) }); } catch (err) { toast(errText(err)); }
    render();
  };
  $('#kids-name').onchange = save;
  $('#kids-age').onchange = save;
  $('#kids-minutes').onchange = save;
  $('#kids-on-form').onsubmit = async (e) => {
    e.preventDefault();
    const pin = $('#kids-pin').value.trim();
    try {
      await save();
      if (!K.hasPin) await api.setLockPin(pin);
      await api.kidsEnable({ on: true, pin });
      location.reload();
    } catch (err) {
      $('#kids-pin').value = '';
      toast(errText(err), 6000);
    }
  };

  api.kidsStatus().then((k) => { K = k; render(); }).catch(() => {});
  return { render: () => api.kidsStatus().then((k) => { K = k; render(); }).catch(() => {}) };
}
