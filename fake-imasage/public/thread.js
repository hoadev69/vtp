(function (global) {
  'use strict';

  const pad = (value) => String(value).padStart(2, '0');
  const SEPARATOR_GAP_MS = 60 * 60 * 1000;

  function todayISO(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function parseISODate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    if (Number.isNaN(date.getTime()) || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  function normalizeTime(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''));
    if (!match) return '';
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return '';
    return `${pad(hours)}:${match[2]}`;
  }

  function timestampOf(item) {
    const date = parseISODate(item.date);
    if (!date) return null;
    const [hours, minutes] = (normalizeTime(item.time) || '00:00').split(':').map(Number);
    date.setHours(hours, minutes, 0, 0);
    return date.getTime();
  }

  // Giống iOS: hiện mốc thời gian cho tin đầu tiên, khi đổi ngày hoặc cách nhau từ 1 giờ trở lên.
  function needsSeparator(previous, item) {
    if (!previous) return true;
    if (previous.date !== item.date) return true;
    const a = timestampOf(previous);
    const b = timestampOf(item);
    if (a === null || b === null) return false;
    return Math.abs(b - a) >= SEPARATOR_GAP_MS;
  }

  function separatorParts(item, now = new Date()) {
    const time = normalizeTime(item.time);
    const date = parseISODate(item.date);
    if (!date) return { time, label: '', joiner: '' };
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((today - date) / 86400000);
    if (diffDays === 0) return { time, label: 'Hôm nay', joiner: ', ' };
    if (diffDays === 1) return { time, label: 'Hôm qua', joiner: ', ' };
    return { time, label: `${date.getDate()} thg ${date.getMonth() + 1}, ${date.getFullYear()}`, joiner: ' ' };
  }

  function createSeparator(item) {
    const separator = document.createElement('div');
    separator.className = 'timestamp-separator';
    const { time, label, joiner } = separatorParts(item);
    if (time) {
      const timeNode = document.createElement('span');
      timeNode.textContent = time;
      separator.append(timeNode);
    }
    if (label) {
      if (time) separator.append(joiner);
      const labelNode = document.createElement('strong');
      labelNode.textContent = label;
      separator.append(labelNode);
    }
    return separator;
  }

  // Gạch chân dãy số dài (số điện thoại, số tài khoản) như data detector của iOS.
  function appendDetectedText(target, text) {
    String(text).split(/(\d{6,})/).forEach((part, index) => {
      if (!part) return;
      if (index % 2 === 1) {
        const link = document.createElement('span');
        link.className = 'data-detector';
        link.textContent = part;
        target.append(link);
      } else {
        target.append(document.createTextNode(part));
      }
    });
  }

  function renderThread(container, items, { service = 'sms', editable = false } = {}) {
    container.replaceChildren();
    items.forEach((item, index) => {
      const previous = items[index - 1];
      const next = items[index + 1];
      const separated = needsSeparator(previous, item);
      if (separated) container.append(createSeparator(item));

      const grouped = !separated && previous && previous.direction === item.direction;
      const hasTail = !next || next.direction !== item.direction || needsSeparator(item, next);

      const row = document.createElement('div');
      row.className = [
        'message-row',
        item.direction,
        grouped ? 'is-grouped' : '',
        hasTail ? 'has-tail' : '',
        separated ? 'after-separator' : '',
      ].filter(Boolean).join(' ');
      row.dataset.messageId = item.id;

      if (editable) {
        const deleteHint = document.createElement('span');
        deleteHint.className = 'swipe-delete-hint';
        deleteHint.setAttribute('aria-hidden', 'true');
        deleteHint.textContent = 'Xóa';
        row.append(deleteHint);
      }

      const bubble = document.createElement('article');
      bubble.className = `message ${item.direction}`;
      bubble.dataset.messageId = item.id;
      const content = document.createElement('p');
      appendDetectedText(content, item.text);
      bubble.append(content);
      if (editable) {
        bubble.tabIndex = 0;
        bubble.setAttribute('role', 'button');
        bubble.setAttribute('aria-label', `Chỉnh sửa tin nhắn: ${item.text}`);
      }
      row.append(bubble);
      container.append(row);
    });

    const last = items[items.length - 1];
    if (service === 'imessage' && last && last.direction === 'sent') {
      const receipt = document.createElement('span');
      receipt.className = 'delivery-status';
      receipt.textContent = 'Đã gửi';
      container.append(receipt);
    }
  }

  global.ThreadView = { todayISO, parseISODate, normalizeTime, needsSeparator, separatorParts, renderThread };
})(window);
