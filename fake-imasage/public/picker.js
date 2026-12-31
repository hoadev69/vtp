(function (global) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  function todayISO(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function parseDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const d = new Date(year, month - 1, day);
    if (Number.isNaN(d.getTime()) || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
    return d;
  }

  function formatDateDisplay(value) {
    const d = parseDate(value);
    if (!d) return '--/--/----';
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function parseTime(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''));
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { hour, minute };
  }

  function formatTimeValue(hour, minute) {
    return `${pad(hour)}:${pad(minute)}`;
  }

  function syncTrigger(targetInput) {
    if (!targetInput?.id) return;
    const trigger = document.querySelector(`.picker-trigger[data-target="#${CSS.escape(targetInput.id)}"]`);
    if (!trigger) return;
    const valueSpan = trigger.querySelector('.picker-value');
    if (!valueSpan) return;
    const kind = trigger.dataset.picker;
    if (kind === 'date') {
      valueSpan.textContent = formatDateDisplay(targetInput.value);
    } else if (kind === 'time') {
      const parsed = parseTime(targetInput.value);
      valueSpan.textContent = parsed ? formatTimeValue(parsed.hour, parsed.minute) : '--:--';
    }
  }

  function syncAll() {
    document.querySelectorAll('.picker-trigger[data-target]').forEach((trigger) => {
      const input = document.querySelector(trigger.dataset.target);
      if (input) syncTrigger(input);
    });
  }

  function init() {
    const timeDialog = document.querySelector('#time-picker-dialog');
    const dateDialog = document.querySelector('#date-picker-dialog');
    if (!timeDialog || !dateDialog) return;

    // Close on backdrop click or close button
    for (const dialog of [timeDialog, dateDialog]) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.querySelectorAll('.close-button, [data-picker-cancel]').forEach((btn) => {
        btn.addEventListener('click', () => dialog.close());
      });
    }

    // ---------- TIME PICKER ----------
    const tpHourInput = document.querySelector('#tp-hour-input');
    const tpMinuteInput = document.querySelector('#tp-minute-input');
    const tpHourWheel = document.querySelector('#tp-hour-wheel');
    const tpMinuteWheel = document.querySelector('#tp-minute-wheel');
    const tpConfirmBtn = document.querySelector('#tp-confirm-button');

    const ITEM_HEIGHT = 40;
    let activeTimeTarget = null;
    let selectedHour = 9;
    let selectedMinute = 41;

    function buildWheel(wheelEl, count, onSelect) {
      wheelEl.replaceChildren();
      const topSpacer = document.createElement('div');
      topSpacer.className = 'wheel-spacer';
      wheelEl.append(topSpacer);

      for (let i = 0; i < count; i += 1) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wheel-item';
        btn.dataset.value = String(i);
        btn.textContent = pad(i);
        btn.addEventListener('click', () => onSelect(i, true));
        wheelEl.append(btn);
      }

      const bottomSpacer = document.createElement('div');
      bottomSpacer.className = 'wheel-spacer';
      wheelEl.append(bottomSpacer);
    }

    function markWheelActive(wheelEl, value) {
      wheelEl.querySelectorAll('.wheel-item').forEach((item) => {
        const active = Number(item.dataset.value) === value;
        item.classList.toggle('is-selected', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    function scrollWheelTo(wheelEl, value, smooth = false) {
      clearTimeout(wheelEl._scrollTimer);
      wheelEl._syncingUntil = Date.now() + (smooth ? 550 : 80);
      wheelEl.scrollTo({ top: value * ITEM_HEIGHT, behavior: smooth ? 'smooth' : 'auto' });
    }

    function setTimeSelection(hour, minute, { scroll = true, smooth = false, updateInputs = true } = {}) {
      selectedHour = ((hour % 24) + 24) % 24;
      selectedMinute = ((minute % 60) + 60) % 60;
      if (updateInputs) {
        tpHourInput.value = pad(selectedHour);
        tpMinuteInput.value = pad(selectedMinute);
      }
      markWheelActive(tpHourWheel, selectedHour);
      markWheelActive(tpMinuteWheel, selectedMinute);
      if (scroll) {
        scrollWheelTo(tpHourWheel, selectedHour, smooth);
        scrollWheelTo(tpMinuteWheel, selectedMinute, smooth);
      }
    }

    buildWheel(tpHourWheel, 24, (val) => setTimeSelection(val, selectedMinute, { scroll: true, smooth: true }));
    buildWheel(tpMinuteWheel, 60, (val) => setTimeSelection(selectedHour, val, { scroll: true, smooth: true }));

    tpHourWheel.addEventListener('scroll', () => {
      if (Date.now() < (tpHourWheel._syncingUntil || 0)) return;
      clearTimeout(tpHourWheel._scrollTimer);
      tpHourWheel._scrollTimer = setTimeout(() => {
        if (Date.now() < (tpHourWheel._syncingUntil || 0)) return;
        const idx = Math.min(23, Math.max(0, Math.round(tpHourWheel.scrollTop / ITEM_HEIGHT)));
        setTimeSelection(idx, selectedMinute, { scroll: false });
      }, 60);
    });

    tpMinuteWheel.addEventListener('scroll', () => {
      if (Date.now() < (tpMinuteWheel._syncingUntil || 0)) return;
      clearTimeout(tpMinuteWheel._scrollTimer);
      tpMinuteWheel._scrollTimer = setTimeout(() => {
        if (Date.now() < (tpMinuteWheel._syncingUntil || 0)) return;
        const idx = Math.min(59, Math.max(0, Math.round(tpMinuteWheel.scrollTop / ITEM_HEIGHT)));
        setTimeSelection(selectedHour, idx, { scroll: false });
      }, 60);
    });

    function bindNumericBox(inputEl, max, onChange) {
      inputEl.addEventListener('focus', () => inputEl.select());
      inputEl.addEventListener('input', () => {
        const digits = inputEl.value.replace(/\D/g, '').slice(0, 2);
        inputEl.value = digits;
        if (digits.length === 0) return;
        const num = Math.min(max, Number(digits));
        onChange(num);
      });
      inputEl.addEventListener('blur', () => {
        const digits = inputEl.value.replace(/\D/g, '');
        const num = digits ? Math.min(max, Number(digits)) : 0;
        inputEl.value = pad(num);
        onChange(num);
      });
    }

    bindNumericBox(tpHourInput, 23, (h) => setTimeSelection(h, selectedMinute, { scroll: true, smooth: true, updateInputs: false }));
    bindNumericBox(tpMinuteInput, 59, (m) => setTimeSelection(selectedHour, m, { scroll: true, smooth: true, updateInputs: false }));

    timeDialog.querySelectorAll('[data-time-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.timePreset;
        if (action === 'now') {
          const now = new Date();
          setTimeSelection(now.getHours(), now.getMinutes(), { scroll: true, smooth: true });
        } else {
          const delta = Number(action) || 0;
          const total = selectedHour * 60 + selectedMinute + delta;
          const wrapped = ((total % 1440) + 1440) % 1440;
          setTimeSelection(Math.floor(wrapped / 60), wrapped % 60, { scroll: true, smooth: true });
        }
      });
    });

    tpConfirmBtn.addEventListener('click', () => {
      const hDigits = tpHourInput.value.replace(/\D/g, '');
      const mDigits = tpMinuteInput.value.replace(/\D/g, '');
      if (hDigits) selectedHour = Math.min(23, Number(hDigits));
      if (mDigits) selectedMinute = Math.min(59, Number(mDigits));
      if (activeTimeTarget) {
        activeTimeTarget.value = formatTimeValue(selectedHour, selectedMinute);
        syncTrigger(activeTimeTarget);
        activeTimeTarget.dispatchEvent(new Event('change', { bubbles: true }));
      }
      timeDialog.close();
    });

    function openTimePicker(targetInput) {
      activeTimeTarget = targetInput;
      const now = new Date();
      const parsed = parseTime(targetInput.value) || { hour: now.getHours(), minute: now.getMinutes() };
      timeDialog.showModal();
      setTimeSelection(parsed.hour, parsed.minute, { scroll: true, smooth: false });
    }

    // ---------- DATE PICKER ----------
    const dpMonthSelect = document.querySelector('#dp-month-select');
    const dpYearSelect = document.querySelector('#dp-year-select');
    const dpPrevBtn = document.querySelector('#dp-prev-month');
    const dpNextBtn = document.querySelector('#dp-next-month');
    const dpGrid = document.querySelector('#dp-calendar-grid');
    const dpConfirmBtn = document.querySelector('#dp-confirm-button');

    let activeDateTarget = null;
    let selectedDateISO = todayISO();
    let viewYear = new Date().getFullYear();
    let viewMonth = new Date().getMonth(); // 0..11

    // Populate month & year selects
    for (let m = 0; m < 12; m += 1) {
      const opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = `Tháng ${m + 1}`;
      dpMonthSelect.append(opt);
    }
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 10; y <= currentYear + 5; y += 1) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      dpYearSelect.append(opt);
    }

    function renderCalendar() {
      dpMonthSelect.value = String(viewMonth);
      dpYearSelect.value = String(viewYear);
      dpGrid.replaceChildren();

      const firstOfMonth = new Date(viewYear, viewMonth, 1);
      // Monday = 0 .. Sunday = 6
      const startWeekday = (firstOfMonth.getDay() + 6) % 7;
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
      const todayStr = todayISO();

      for (let cell = 0; cell < 42; cell += 1) {
        let dayNum;
        let cellYear = viewYear;
        let cellMonth = viewMonth;
        let outside = false;

        if (cell < startWeekday) {
          outside = true;
          dayNum = prevMonthDays - startWeekday + cell + 1;
          cellMonth -= 1;
          if (cellMonth < 0) { cellMonth = 11; cellYear -= 1; }
        } else if (cell >= startWeekday + daysInMonth) {
          outside = true;
          dayNum = cell - (startWeekday + daysInMonth) + 1;
          cellMonth += 1;
          if (cellMonth > 11) { cellMonth = 0; cellYear += 1; }
        } else {
          dayNum = cell - startWeekday + 1;
        }

        const iso = `${cellYear}-${pad(cellMonth + 1)}-${pad(dayNum)}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'calendar-day';
        if (outside) btn.classList.add('is-outside');
        if (iso === todayStr) btn.classList.add('is-today');
        if (iso === selectedDateISO) btn.classList.add('is-selected');
        btn.textContent = String(dayNum);
        btn.dataset.iso = iso;
        btn.setAttribute('aria-label', formatDateDisplay(iso));
        btn.addEventListener('click', () => {
          selectedDateISO = iso;
          if (outside) {
            viewYear = cellYear;
            viewMonth = cellMonth;
          }
          renderCalendar();
        });
        dpGrid.append(btn);
      }
    }

    dpPrevBtn.addEventListener('click', () => {
      viewMonth -= 1;
      if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      renderCalendar();
    });

    dpNextBtn.addEventListener('click', () => {
      viewMonth += 1;
      if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
      renderCalendar();
    });

    dpMonthSelect.addEventListener('change', () => {
      viewMonth = Number(dpMonthSelect.value);
      renderCalendar();
    });

    dpYearSelect.addEventListener('change', () => {
      viewYear = Number(dpYearSelect.value);
      renderCalendar();
    });

    dateDialog.querySelectorAll('[data-date-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const offset = Number(btn.dataset.datePreset) || 0;
        const d = new Date();
        d.setDate(d.getDate() + offset);
        selectedDateISO = todayISO(d);
        viewYear = d.getFullYear();
        viewMonth = d.getMonth();
        renderCalendar();
      });
    });

    dpConfirmBtn.addEventListener('click', () => {
      if (activeDateTarget) {
        activeDateTarget.value = selectedDateISO;
        syncTrigger(activeDateTarget);
        activeDateTarget.dispatchEvent(new Event('change', { bubbles: true }));
      }
      dateDialog.close();
    });

    function openDatePicker(targetInput) {
      activeDateTarget = targetInput;
      const parsed = parseDate(targetInput.value) || new Date();
      selectedDateISO = todayISO(parsed);
      viewYear = parsed.getFullYear();
      viewMonth = parsed.getMonth();
      renderCalendar();
      dateDialog.showModal();
    }

    // Bind triggers
    document.querySelectorAll('.picker-trigger[data-target]').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const input = document.querySelector(trigger.dataset.target);
        if (!input) return;
        if (trigger.dataset.picker === 'date') openDatePicker(input);
        else openTimePicker(input);
      });
    });

    syncAll();
  }

  document.addEventListener('DOMContentLoaded', init);
  global.DateTimePicker = { syncAll, syncTrigger };
})(window);
