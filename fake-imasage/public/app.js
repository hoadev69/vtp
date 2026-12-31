const { renderThread, todayISO, parseISODate, normalizeTime } = window.ThreadView;

const conversation = document.querySelector('.conversation');
const messages = document.querySelector('#messages');
const composer = document.querySelector('#composer');
const composerField = document.querySelector('#composer-field');
const messageInput = document.querySelector('#message-input');
const sendButton = document.querySelector('.send-button');
const addButton = document.querySelector('#add-button');
const settingsDialog = document.querySelector('#settings-dialog');
const settingsForm = document.querySelector('#settings-form');
const messageDialog = document.querySelector('#message-dialog');
const messageForm = document.querySelector('#message-form');
const exportDialog = document.querySelector('#export-dialog');
const exportPreviewImage = document.querySelector('#export-preview-image');
const exportDownloadLink = document.querySelector('#export-download-link');
const exportShareButton = document.querySelector('#export-share-button');
const exportCloseButton = document.querySelector('#export-close-button');
const toast = document.querySelector('#toast');
for (const dialog of [settingsDialog, messageDialog, exportDialog]) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
document.querySelectorAll('.close-button').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog')?.close());
});

const SERVICE_LABELS = { sms: 'Tin nhắn văn bản • SMS', imessage: 'iMessage' };
const PLACEHOLDERS = { sms: 'Tin nhắn văn bản • SMS', imessage: 'iMessage' };
const threadSettings = { service: 'sms', unread: 12, signal: 4 };

let toastTimer;
let clearAnimationTimer;
let deletedMessagesSnapshot = null;
let editingMessageId;

function newMessageId() {
  return `${Date.now()}-${Math.random()}`;
}

function currentTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function displayTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value));
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : '';
}

function pickerTime(value) {
  return normalizeTime(value) || currentTime();
}

function pickerDate(value) {
  return parseISODate(value) ? String(value) : todayISO();
}

let messageItems = Array.from(messages.querySelectorAll('.message'), (message) => ({
  id: newMessageId(),
  text: message.querySelector('p').textContent,
  direction: message.classList.contains('sent') ? 'sent' : 'received',
  date: todayISO(),
  time: pickerTime(message.dataset.time),
}));

document.querySelector('#status-time').textContent = displayTime(currentTime());

function groupPhoneDigits(digits, groupSizes) {
  const groups = [];
  let offset = 0;
  let groupIndex = 0;
  while (offset < digits.length) {
    const size = groupSizes[Math.min(groupIndex, groupSizes.length - 1)];
    groups.push(digits.slice(offset, offset + size));
    offset += size;
    groupIndex += 1;
  }
  return groups.join(' ');
}

function formatPhoneNumber(value) {
  const hasPlus = /^\s*\+/.test(value);
  const digits = value.replace(/\D/g, '');
  if (!digits) return hasPlus ? '+' : '';

  if (digits.startsWith('84') && (hasPlus || digits.length > 10)) {
    return `+84 ${groupPhoneDigits(digits.slice(2), [2, 7])}`.trimEnd();
  }

  if (hasPlus) {
    const countryCodeLength = /^[17]/.test(digits) ? 1 : 2;
    const countryCode = digits.slice(0, countryCodeLength);
    return `+${countryCode} ${groupPhoneDigits(digits.slice(countryCodeLength), [3, 3, 4])}`.trimEnd();
  }

  const subscriberDigits = digits.startsWith('0') ? digits.slice(1) : digits;
  return `+84 ${groupPhoneDigits(subscriberDigits, [2, 7])}`.trimEnd();
}

function subscriberDigitsBeforeCaret(value, caret) {
  const prefixLength = value.startsWith('+84') ? 3 : 0;
  let digitCount = value.slice(prefixLength, caret).replace(/\D/g, '').length;
  if (prefixLength === 0 && value.replace(/\D/g, '').startsWith('0') && digitCount > 0) digitCount -= 1;
  return digitCount;
}

function caretAfterSubscriberDigitCount(value, digitCount) {
  const prefixLength = value.startsWith('+84') ? 3 : 0;
  if (digitCount === 0) return value[prefixLength] === ' ' ? prefixLength + 1 : prefixLength;
  let seenDigits = 0;
  for (let index = prefixLength; index < value.length; index += 1) {
    if (/\d/.test(value[index])) seenDigits += 1;
    if (seenDigits === digitCount) return index + 1;
  }
  return value.length;
}

const phoneInput = document.querySelector('#setting-name');
conversation.dataset.recipientPhone = phoneInput.value;
phoneInput.addEventListener('input', () => {
  const digitCountBeforeCaret = subscriberDigitsBeforeCaret(phoneInput.value, phoneInput.selectionStart);
  phoneInput.value = formatPhoneNumber(phoneInput.value);
  const caret = caretAfterSubscriberDigitCount(phoneInput.value, digitCountBeforeCaret);
  phoneInput.setSelectionRange(caret, caret);
});

function applyThreadSettings() {
  const { service, unread, signal } = threadSettings;
  conversation.dataset.service = service;
  document.querySelector('#service-label').textContent = SERVICE_LABELS[service];
  messageInput.placeholder = PLACEHOLDERS[service];
  const badge = document.querySelector('#unread-badge');
  badge.textContent = String(unread);
  badge.hidden = unread === 0;
  document.querySelector('#signal-icon').dataset.level = String(signal);
}

function applyBattery(battery) {
  document.querySelector('#battery-level').style.width = `${battery}%`;
  document.querySelector('#battery-percentage').textContent = String(battery);
  const batteryIcon = document.querySelector('.battery');
  batteryIcon.setAttribute('aria-label', `Pin ${battery} phần trăm`);
  batteryIcon.classList.toggle('is-low', battery <= 20);
}

function syncClearActions() {
  const canRestore = deletedMessagesSnapshot !== null;
  const disabled = !canRestore && messageItems.length === 0;
  const label = canRestore ? 'Khôi phục tin nhắn mới xóa' : 'Xóa tất cả tin nhắn';
  const iconPath = canRestore
    ? 'M3 7v5h5M3.5 12a7 7 0 1 0 2-5'
    : 'M4 6h12m-10 0 1 11h6l1-11M8 6V4h4v2m-3 3v5m2-5v5';
  document.querySelectorAll('.clear-action').forEach((button) => {
    button.disabled = disabled;
    button.classList.toggle('restore-action', canRestore);
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('svg path')?.setAttribute('d', iconPath);
    const text = button.querySelector('.clear-action-label');
    if (text) text.textContent = label;
  });
}

function renderMessages() {
  if (messages.classList.contains('is-clearing')) {
    clearTimeout(clearAnimationTimer);
    messages.classList.remove('is-clearing');
  }
  renderThread(messages, messageItems, { service: threadSettings.service, editable: true });
  syncClearActions();
}

function defaultMessageDate() {
  return messageItems.length ? pickerDate(messageItems[messageItems.length - 1].date) : todayISO();
}

function openMessageDialog({ messageId = null, text = '', direction = 'sent', date = defaultMessageDate(), time = currentTime() } = {}) {
  editingMessageId = messageId;
  const isEditing = messageId !== null;
  document.querySelector('#message-title').textContent = isEditing ? 'Chỉnh sửa tin nhắn' : 'Tin nhắn mới';
  document.querySelector('#message-submit-button').textContent = isEditing ? 'Lưu thay đổi' : 'Thêm tin nhắn';
  document.querySelector('#delete-message-button').hidden = !isEditing;
  messageForm.elements.namedItem('text').value = text;
  messageForm.elements.namedItem('date').value = pickerDate(date);
  messageForm.elements.namedItem('time').value = pickerTime(time);
  messageForm.elements.namedItem('direction').value = direction;
  document.querySelector('#edit-recipient-label').textContent = document.querySelector('#contact-name').textContent;
  messageDialog.showModal();
}

function openMessageEditor(messageId) {
  const item = messageItems.find((message) => message.id === messageId);
  if (!item) return;
  openMessageDialog({ messageId: item.id, text: item.text, direction: item.direction, date: item.date, time: item.time });
}

function deleteMessage(messageId) {
  messageItems = messageItems.filter((message) => message.id !== messageId);
  renderMessages();
  showToast('Đã xóa tin nhắn');
}

function openNewMessage(direction) {
  const text = messageInput.value.trim();
  if (direction === 'sent' && !text) return;
  openMessageDialog({ text, direction });
}

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 1900);
}

function syncComposer() {
  const hasText = messageInput.value.trim().length > 0;
  sendButton.disabled = !hasText;
  composerField.classList.toggle('has-text', hasText);

  messageInput.style.height = 'auto';
  const maxHeight = 132;
  const nextHeight = Math.min(messageInput.scrollHeight, maxHeight);
  messageInput.style.height = `${Math.max(30, nextHeight)}px`;
  messageInput.style.overflowY = messageInput.scrollHeight > maxHeight ? 'auto' : 'hidden';
}

messageInput.addEventListener('input', syncComposer);
messageInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  event.preventDefault();
  if (messageInput.value.trim().length > 0) composer.requestSubmit();
});

composer.addEventListener('submit', (event) => {
  event.preventDefault();
  openNewMessage('sent');
});

let activeExportObjectUrl = null;
let activeExportFile = null;

function revokeExportObjectUrl() {
  if (activeExportObjectUrl) {
    URL.revokeObjectURL(activeExportObjectUrl);
    activeExportObjectUrl = null;
  }
}

exportCloseButton.addEventListener('click', () => exportDialog.close());
exportDialog.addEventListener('close', () => {
  activeExportFile = null;
});

exportShareButton.addEventListener('click', async () => {
  if (!activeExportFile || typeof navigator.share !== 'function') return;
  try {
    await navigator.share({ files: [activeExportFile], title: 'Ảnh hội thoại' });
  } catch (error) {
    if (error?.name !== 'AbortError') showToast('Không thể chia sẻ ảnh');
  }
});

async function exportConversationImage() {
  if (!window.ConversationExporter) {
    showToast('Trình tạo ảnh chưa sẵn sàng');
    return;
  }
  addButton.disabled = true;
  try {
    const state = {
      name: document.querySelector('#contact-name').textContent,
      time: document.querySelector('#status-time').textContent,
      battery: Math.min(100, Math.max(1, Number.parseInt(document.querySelector('#battery-percentage').textContent, 10) || 86)),
      signal: threadSettings.signal,
      unread: threadSettings.unread,
      service: threadSettings.service,
      wallpaper: conversation.dataset.wallpaper || 'light',
      messages: messageItems,
    };
    const { blob, dataUrl, filename } = await window.ConversationExporter.exportToPng(state);
    revokeExportObjectUrl();
    activeExportObjectUrl = URL.createObjectURL(blob);
    exportPreviewImage.src = dataUrl;
    exportDownloadLink.href = activeExportObjectUrl;
    exportDownloadLink.download = filename;

    activeExportFile = typeof File === 'function' ? new File([blob], filename, { type: 'image/png' }) : null;
    const canShareFile = Boolean(
      activeExportFile
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [activeExportFile] }),
    );
    exportShareButton.hidden = !canShareFile;

    exportDialog.showModal();
    showToast('Đã tạo ảnh hội thoại');
  } catch (error) {
    console.error('Không thể xuất ảnh hội thoại', error);
    showToast('Không thể tạo ảnh hội thoại');
  } finally {
    addButton.disabled = false;
  }
}

addButton.addEventListener('click', exportConversationImage);

function handleMessageActivation(event) {
  if (conversation.classList.contains('result-view')) return;
  if (messages.classList.contains('is-clearing')) return;
  if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
  const bubble = event.target.closest('.message');
  if (!bubble) return;
  if (event.type === 'click' && swipedMessageId === bubble.dataset.messageId) return;
  if (event.type === 'keydown') event.preventDefault();
  openMessageEditor(bubble.dataset.messageId);
}

messages.addEventListener('click', handleMessageActivation);
messages.addEventListener('keydown', handleMessageActivation);
document.addEventListener('selectstart', (event) => {
  const tag = event.target?.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') event.preventDefault();
});
document.addEventListener('dragstart', (event) => {
  event.preventDefault();
});

let activeSwipe = null;
let swipedMessageId = null;
let swipeClickTimer;

function resetSwipeVisual(swipe) {
  swipe.row.classList.remove('is-pointer-down');
  swipe.row.classList.remove('is-swiping');
  swipe.row.style.removeProperty('--swipe-progress');
  swipe.bubble.style.transform = '';
}

function suppressSwipeClick(messageId) {
  swipedMessageId = messageId;
  clearTimeout(swipeClickTimer);
  swipeClickTimer = setTimeout(() => { swipedMessageId = null; }, 450);
}

messages.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (conversation.classList.contains('result-view')) return;
  if (messages.classList.contains('is-clearing')) return;
  const row = event.target.closest('.message-row');
  if (!row) return;
  const bubble = row.querySelector('.message');
  if (!bubble) return;
  if (event.pointerType === 'mouse') row.classList.add('is-pointer-down');
  activeSwipe = {
    id: bubble.dataset.messageId,
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    axis: null,
    bubble,
    row,
  };
});

messages.addEventListener('touchmove', (event) => {
  if (activeSwipe?.axis === 'x' && event.cancelable) {
    event.preventDefault();
  }
}, { passive: false });

document.addEventListener('pointermove', (event) => {
  if (!activeSwipe || event.pointerId !== activeSwipe.pointerId) return;
  const deltaX = event.clientX - activeSwipe.x;
  const deltaY = event.clientY - activeSwipe.y;

  if (!activeSwipe.axis) {
    if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
    if (Math.abs(deltaY) > Math.abs(deltaX)) {
      activeSwipe.axis = 'y';
      activeSwipe.row.classList.remove('is-pointer-down');
      return;
    }
    activeSwipe.axis = 'x';
  }

  if (activeSwipe.axis !== 'x') return;

  if (deltaX >= 0) {
    activeSwipe.row.classList.remove('is-swiping');
    activeSwipe.row.style.removeProperty('--swipe-progress');
    activeSwipe.bubble.style.transform = '';
    return;
  }

  activeSwipe.row.classList.add('is-swiping');
  const distance = Math.min(-deltaX, 108);
  const reveal = Math.min(1, Math.max(0, (distance - 10) / 46));
  activeSwipe.row.style.setProperty('--swipe-progress', reveal.toFixed(2));
  activeSwipe.bubble.style.transform = `translateX(${-distance}px)`;
});

function finishSwipe(event, cancelled = false) {
  if (!activeSwipe || event.pointerId !== activeSwipe.pointerId) return;
  const swipe = activeSwipe;
  activeSwipe = null;
  const deltaX = event.clientX - swipe.x;

  if (!cancelled && swipe.axis === 'x' && deltaX < -56) {
    swipe.row.classList.remove('is-pointer-down');
    swipe.row.classList.remove('is-swiping');
    swipe.row.classList.add('is-removing');
    swipe.row.style.setProperty('--swipe-progress', '1');
    swipe.bubble.style.transform = 'translateX(-115%)';
    suppressSwipeClick(swipe.id);
    setTimeout(() => deleteMessage(swipe.id), 220);
    return;
  }

  if (swipe.axis === 'x' || Math.abs(deltaX) > 10) {
    suppressSwipeClick(swipe.id);
  }
  resetSwipeVisual(swipe);
}

document.addEventListener('pointerup', (event) => finishSwipe(event, false));
document.addEventListener('pointercancel', (event) => finishSwipe(event, true));

messageForm.addEventListener('submit', (event) => {
  if (event.submitter?.value !== 'save') return;
  event.preventDefault();
  const data = new FormData(messageForm);
  const text = String(data.get('text')).trim();
  if (!text) return;
  const direction = data.get('direction') === 'received' ? 'received' : 'sent';
  const date = pickerDate(data.get('date'));
  const time = pickerTime(data.get('time'));
  const item = messageItems.find((message) => message.id === editingMessageId);
  if (item) {
    Object.assign(item, { text, direction, date, time });
  } else {
    messageItems.push({ id: newMessageId(), text, direction, date, time });
    messageInput.value = '';
    syncComposer();
  }
  renderMessages();
  messageDialog.close();
  messages.scrollTop = messages.scrollHeight;
  messageInput.focus();
  showToast(item ? 'Đã cập nhật tin nhắn' : 'Đã thêm tin nhắn');
});

document.querySelector('#delete-message-button').addEventListener('click', () => {
  deleteMessage(editingMessageId);
  messageDialog.close();
});

function openSettings() {
  settingsForm.elements.namedItem('name').value = conversation.dataset.recipientPhone || phoneInput.value;
  settingsForm.elements.namedItem('time').value = pickerTime(document.querySelector('#status-time').textContent);
  settingsForm.elements.namedItem('battery').value = document.querySelector('#battery-percentage').textContent || '86';
  settingsForm.elements.namedItem('signal').value = String(threadSettings.signal);
  settingsForm.elements.namedItem('unread').value = String(threadSettings.unread);
  settingsForm.elements.namedItem('service').value = threadSettings.service;
  settingsForm.elements.namedItem('wallpaper').value = conversation.dataset.wallpaper || 'light';
  window.DateTimePicker?.syncAll();
  settingsDialog.showModal();
}

document.querySelector('#customize-button').addEventListener('click', openSettings);
document.querySelector('#contact-trigger').addEventListener('click', openSettings);

settingsForm.addEventListener('submit', (event) => {
  if (event.submitter?.value !== 'save') return;
  event.preventDefault();
  const data = new FormData(settingsForm);
  const name = String(data.get('name')).trim() || '+84';
  const time = String(data.get('time')).trim();
  const battery = Math.min(100, Math.max(1, Number(data.get('battery')) || 1));
  const signal = Math.min(4, Math.max(1, Number.parseInt(data.get('signal'), 10) || 4));
  const unread = Math.min(9999, Math.max(0, Number.parseInt(data.get('unread'), 10) || 0));
  const service = data.get('service') === 'imessage' ? 'imessage' : 'sms';
  const wallpaper = ['light', 'dark', 'blue'].includes(data.get('wallpaper')) ? String(data.get('wallpaper')) : 'light';

  conversation.dataset.recipientPhone = name;
  document.querySelector('#contact-name').textContent = name;
  if (/^\d{1,2}:\d{2}$/.test(time)) document.querySelector('#status-time').textContent = displayTime(time);
  applyBattery(battery);
  Object.assign(threadSettings, { signal, unread, service });
  conversation.dataset.wallpaper = wallpaper;
  applyThreadSettings();
  renderMessages();
  settingsDialog.close();
  showToast('Đã cập nhật hội thoại');
});

function restoreDeletedMessages() {
  if (!deletedMessagesSnapshot) return;
  clearTimeout(clearAnimationTimer);
  messages.classList.remove('is-clearing');
  messageItems = [...deletedMessagesSnapshot, ...messageItems];
  deletedMessagesSnapshot = null;
  renderMessages();
  showToast('Đã khôi phục tin nhắn');
}

function clearMessages() {
  if (messageItems.length === 0 || messages.classList.contains('is-clearing')) return;
  deletedMessagesSnapshot = messageItems.map((message) => ({ ...message }));
  if (window.matchMedia('(min-width: 761px)').matches && messages.children.length > 0) {
    const rows = Array.from(messages.children);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stagger = reduceMotion ? 0 : 45;
    const duration = reduceMotion ? 0 : 220;
    messageItems = [];
    syncClearActions();
    messages.classList.add('is-clearing');
    rows.forEach((row, index) => row.style.setProperty('--clear-delay', `${index * stagger}ms`));
    clearAnimationTimer = setTimeout(() => {
      messages.classList.remove('is-clearing');
      renderMessages();
      showToast('Đã xóa hội thoại');
    }, Math.max(0, (rows.length - 1) * stagger + duration));
    return;
  }
  messageItems = [];
  renderMessages();
  showToast('Đã xóa hội thoại');
}

document.querySelectorAll('.clear-action').forEach((button) => button.addEventListener('click', () => {
  if (deletedMessagesSnapshot) restoreDeletedMessages();
  else clearMessages();
}));

document.querySelector('.back-button').addEventListener('click', () => showToast('Đây là bản xem trước hội thoại'));

function createResult(event) {
  const snapshot = {
    version: 2,
    name: document.querySelector('#contact-name').textContent,
    time: document.querySelector('#status-time').textContent,
    battery: document.querySelector('#battery-percentage').textContent,
    signal: threadSettings.signal,
    unread: threadSettings.unread,
    service: threadSettings.service,
    wallpaper: conversation.dataset.wallpaper || 'light',
    messages: messageItems,
  };
  try {
    sessionStorage.setItem('fake-imasage-result', JSON.stringify(snapshot));
  } catch (error) {
    console.error('Không thể lưu snapshot hội thoại', error);
  }
  if (window.matchMedia('(min-width: 761px)').matches) {
    event.preventDefault();
    conversation.classList.add('result-view');
    showToast('Đã tạo kết quả');
    return;
  }
  window.location.assign('./result.html');
}

document.querySelectorAll('.create-action').forEach((button) => button.addEventListener('click', createResult));

applyBattery(86);
applyThreadSettings();
renderMessages();