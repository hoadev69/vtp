const { renderThread, todayISO, parseISODate, normalizeTime } = window.ThreadView;
document.addEventListener('selectstart', (event) => event.preventDefault());
document.addEventListener('dragstart', (event) => event.preventDefault());
const emptyState = document.querySelector('#result-empty');
const conversation = document.querySelector('#result-conversation');
const SERVICE_LABELS = { sms: 'Tin nhắn văn bản • SMS', imessage: 'iMessage' };
let snapshot;

try {
  snapshot = JSON.parse(sessionStorage.getItem('fake-imasage-result'));
} catch {
  snapshot = null;
}

if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.messages)) {
  emptyState.hidden = false;
} else {
  conversation.hidden = false;
  conversation.dataset.wallpaper = ['light', 'dark', 'blue'].includes(snapshot.wallpaper) ? snapshot.wallpaper : 'light';
  const service = snapshot.service === 'imessage' ? 'imessage' : 'sms';
  conversation.dataset.service = service;
  const name = typeof snapshot.name === 'string' ? snapshot.name : 'Không tên';
  const statusTime = normalizeTime(snapshot.time) || '09:41';
  const battery = Math.min(100, Math.max(1, Number.parseInt(snapshot.battery, 10) || 86));
  const signal = Math.min(4, Math.max(1, Number.parseInt(snapshot.signal, 10) || 4));
  const parsedUnread = Number.parseInt(snapshot.unread, 10);
  const unread = Number.isFinite(parsedUnread) ? Math.min(9999, Math.max(0, parsedUnread)) : 12;

  document.querySelector('#result-time').textContent = statusTime;
  document.querySelector('#result-name').textContent = name;
  document.querySelector('#result-signal').dataset.level = String(signal);
  const badge = document.querySelector('#result-unread');
  badge.textContent = String(unread);
  badge.hidden = unread === 0;
  document.querySelector('#result-service-label').textContent = SERVICE_LABELS[service];
  document.querySelector('#result-placeholder').textContent = SERVICE_LABELS[service];
  document.querySelector('#result-battery-percentage').textContent = String(battery);
  document.querySelector('#result-battery-level').style.width = `${battery}%`;
  const batteryIcon = document.querySelector('#result-battery-icon');
  batteryIcon.setAttribute('aria-label', `Pin ${battery} phần trăm`);
  batteryIcon.classList.toggle('is-low', battery <= 20);

  // Snapshot cũ (trước khi có ngày theo từng tin) dùng threadDate chung.
  const fallbackDate = parseISODate(snapshot.threadDate) ? snapshot.threadDate : todayISO();
  const items = snapshot.messages
    .filter((item) => item && typeof item === 'object' && typeof item.text === 'string')
    .map((item, index) => ({
      id: typeof item.id === 'string' ? item.id : String(index),
      text: item.text,
      direction: item.direction === 'sent' ? 'sent' : 'received',
      date: parseISODate(item.date) ? item.date : fallbackDate,
      time: normalizeTime(item.time),
    }));
  renderThread(document.querySelector('#result-messages'), items, { service, editable: false });
}