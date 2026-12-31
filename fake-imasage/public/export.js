(function (global) {
  'use strict';

  const SF_FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', 'Segoe UI', Roboto, Arial, sans-serif";
  const LOGICAL_WIDTH = 414;
  const LOGICAL_HEIGHT = 896;
  const SCALE = 3;

  const THEMES = {
    light: {
      thread: '#ffffff',
      ink: '#000000',
      muted: '#8a8a8e',
      bubbleSentSms: '#4bdd6f',
      bubbleSentImessage: '#0a7cff',
      sentInk: '#ffffff',
      bubbleReceived: '#e9e9eb',
      receivedInk: '#000000',
      glassBg: 'rgba(255, 255, 255, 0.94)',
      glassBorder: 'rgba(0, 0, 0, 0.07)',
      glassShadow: 'rgba(0, 0, 0, 0.06)',
      badgeBg: '#101010',
      badgeInk: '#ffffff',
      placeholder: '#c3c3c6',
      iconMuted: '#9b9ba0',
      avatarTop: '#a6bde0',
      avatarBottom: '#7885bd',
      signalOff: 'rgba(0, 0, 0, 0.22)',
      batteryEmpty: 'rgba(0, 0, 0, 0.28)',
      batteryFill: '#000000',
      batteryInk: '#ffffff',
    },
    dark: {
      thread: '#000000',
      ink: '#ffffff',
      muted: '#8d8d93',
      bubbleSentSms: '#32d55b',
      bubbleSentImessage: '#0a84ff',
      sentInk: '#ffffff',
      bubbleReceived: '#262628',
      receivedInk: '#ffffff',
      glassBg: 'rgba(33, 33, 35, 0.96)',
      glassBorder: 'rgba(255, 255, 255, 0.08)',
      glassShadow: 'rgba(0, 0, 0, 0.5)',
      badgeBg: '#f2f2f4',
      badgeInk: '#000000',
      placeholder: '#5c5c61',
      iconMuted: '#6c6c71',
      avatarTop: '#554f68',
      avatarBottom: '#322a4b',
      signalOff: 'rgba(255, 255, 255, 0.32)',
      batteryEmpty: 'rgba(255, 255, 255, 0.38)',
      batteryFill: '#ffffff',
      batteryInk: '#000000',
    },
    blue: {
      thread: '#edf6ff',
      ink: '#000000',
      muted: '#8a8a8e',
      bubbleSentSms: '#4bdd6f',
      bubbleSentImessage: '#0a7cff',
      sentInk: '#ffffff',
      bubbleReceived: '#dcecff',
      receivedInk: '#000000',
      glassBg: 'rgba(255, 255, 255, 0.94)',
      glassBorder: 'rgba(0, 0, 0, 0.07)',
      glassShadow: 'rgba(0, 0, 0, 0.06)',
      badgeBg: '#101010',
      badgeInk: '#ffffff',
      placeholder: '#c3c3c6',
      iconMuted: '#9b9ba0',
      avatarTop: '#a6bde0',
      avatarBottom: '#7885bd',
      signalOff: 'rgba(0, 0, 0, 0.22)',
      batteryEmpty: 'rgba(0, 0, 0, 0.28)',
      batteryFill: '#000000',
      batteryInk: '#ffffff',
    },
  };

  function roundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function tokenizeDetectedText(text) {
    const tokens = [];
    String(text).split(/(\d{6,})/).forEach((part, idx) => {
      if (!part) return;
      const isLink = idx % 2 === 1;
      const pieces = part.split(/(\n|\s+)/);
      for (const piece of pieces) {
        if (!piece) continue;
        tokens.push({ text: piece, isLink, isNewline: piece === '\n' });
      }
    });
    return tokens;
  }

  function layoutBubbleLines(ctx, text, maxTextWidth) {
    const tokens = tokenizeDetectedText(text);
    const lines = [[]];

    function pushChunk(segments, str, isLink) {
      if (!str) return;
      const last = segments[segments.length - 1];
      if (last && last.isLink === isLink) {
        last.text += str;
      } else {
        segments.push({ text: str, isLink });
      }
    }

    function lineWidth(segments) {
      return segments.reduce((sum, seg) => sum + ctx.measureText(seg.text).width, 0);
    }

    for (const token of tokens) {
      if (token.isNewline) {
        lines.push([]);
        continue;
      }
      const current = lines[lines.length - 1];
      const curW = lineWidth(current);
      const tokW = ctx.measureText(token.text).width;

      if (current.length === 0 && /^\s+$/.test(token.text)) {
        continue;
      }

      if (curW + tokW <= maxTextWidth) {
        pushChunk(current, token.text, token.isLink);
      } else if (/^\s+$/.test(token.text)) {
        // Wrap at whitespace rather than carrying leading space to next line
        lines.push([]);
      } else if (tokW <= maxTextWidth) {
        lines.push([{ text: token.text, isLink: token.isLink }]);
      } else {
        // Break long unspaced words/numbers across lines
        let buf = '';
        for (const ch of token.text) {
          const nextW = lineWidth(lines[lines.length - 1]) + ctx.measureText(buf + ch).width;
          if (nextW > maxTextWidth && (lines[lines.length - 1].length > 0 || buf.length > 0)) {
            pushChunk(lines[lines.length - 1], buf, token.isLink);
            lines.push([]);
            buf = ch;
          } else {
            buf += ch;
          }
        }
        if (buf) pushChunk(lines[lines.length - 1], buf, token.isLink);
      }
    }

    // Trim trailing whitespace on each line
    return lines.map((segs) => {
      if (segs.length > 0) {
        const last = segs[segs.length - 1];
        last.text = last.text.replace(/\s+$/, '');
        if (!last.text) segs.pop();
      }
      return segs;
    });
  }

  function drawGlassPill(ctx, theme, x, y, w, h, r) {
    ctx.save();
    ctx.shadowColor = theme.glassShadow;
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = theme.glassBg;
    ctx.fill();
    ctx.restore();

    roundedRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = theme.glassBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawStatusBar(ctx, theme, state) {
    ctx.save();
    ctx.fillStyle = theme.ink;
    ctx.font = `600 17px ${SF_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(state.time || '09:41', 34, 29);

    // Signal bars (4 bars)
    const sigX = 313;
    const sigBottom = 35;
    const heights = [4, 6, 8.5, 11];
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i < state.signal ? theme.ink : theme.signalOff;
      roundedRectPath(ctx, sigX + i * 4.6, sigBottom - heights[i], 3, heights[i], 1);
      ctx.fill();
    }

    // Wi-Fi icon (khớp chính xác SVG .wifi-icon 16x12)
    ctx.save();
    ctx.translate(337, 23.25);
    ctx.strokeStyle = theme.ink;
    ctx.fillStyle = theme.ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.1;
    ctx.stroke(new Path2D('M1.3 4.4a9.8 9.8 0 0 1 13.4 0M3.7 6.9a6.3 6.3 0 0 1 8.6 0'));
    const wifiDot = new Path2D('M8 11.4 5.9 9.3a3 3 0 0 1 4.2 0Z');
    ctx.fill(wifiDot);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1;
    ctx.stroke(wifiDot);
    ctx.restore();

    // Battery
    const batX = 360;
    const batY = 23;
    const batW = 26;
    const batH = 12.5;
    roundedRectPath(ctx, batX, batY, batW, batH, 4);
    ctx.fillStyle = theme.batteryEmpty;
    ctx.fill();

    // Battery cap
    ctx.beginPath();
    ctx.moveTo(batX + batW + 1, batY + 4);
    ctx.lineTo(batX + batW + 2.8, batY + 4.8);
    ctx.lineTo(batX + batW + 2.8, batY + 7.7);
    ctx.lineTo(batX + batW + 1, batY + 8.5);
    ctx.closePath();
    ctx.fill();

    const fillW = Math.max(3, (batW * state.battery) / 100);
    roundedRectPath(ctx, batX, batY, fillW, batH, 3.5);
    ctx.fillStyle = state.battery <= 20 ? '#ff3b30' : theme.batteryFill;
    ctx.fill();

    ctx.fillStyle = theme.batteryInk;
    ctx.font = `700 10.5px ${SF_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(state.battery), batX + batW / 2, batY + batH / 2 + 0.5);
    ctx.restore();
  }

  function drawHeader(ctx, theme, state) {
    const headerTop = 46;

    // Back pill + unread badge
    const hasUnread = state.unread > 0;
    let badgeW = 0;
    if (hasUnread) {
      ctx.font = `500 15px ${SF_FONT}`;
      badgeW = Math.max(34, Math.ceil(ctx.measureText(String(state.unread)).width) + 16);
    }
    const backW = hasUnread ? 13 + 11 + 8 + badgeW + 9 : 42;
    const backX = 16;
    const backY = headerTop;
    drawGlassPill(ctx, theme, backX, backY, backW, 42, 21);

    ctx.save();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const chevX = hasUnread ? backX + 13 : backX + 16;
    ctx.moveTo(chevX + 8, backY + 13);
    ctx.lineTo(chevX, backY + 21);
    ctx.lineTo(chevX + 8, backY + 29);
    ctx.stroke();

    if (hasUnread) {
      const bx = backX + 13 + 11 + 8;
      const by = backY + 9.5;
      roundedRectPath(ctx, bx, by, badgeW, 23, 11.5);
      ctx.fillStyle = theme.badgeBg;
      ctx.fill();
      ctx.fillStyle = theme.badgeInk;
      ctx.font = `500 15px ${SF_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(state.unread), bx + badgeW / 2, by + 12);
    }
    ctx.restore();

    // Avatar
    const avSize = 57;
    const avCx = LOGICAL_WIDTH / 2;
    const avCy = headerTop + avSize / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avCx, avCy, avSize / 2, 0, Math.PI * 2);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, headerTop, 0, headerTop + avSize);
    grad.addColorStop(0, theme.avatarTop);
    grad.addColorStop(1, theme.avatarBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(avCx - avSize / 2, headerTop, avSize, avSize);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(avCx, headerTop + avSize * 0.38, avSize * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(avCx, headerTop + avSize * 0.94, avSize * 0.34, avSize * 0.28, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Contact name pill
    ctx.font = `700 17px ${SF_FONT}`;
    let displayName = state.name || '+84';
    const maxNameTextW = 240 - 13 - 11 - 6 - 5;
    if (ctx.measureText(displayName).width > maxNameTextW) {
      while (displayName.length > 1 && ctx.measureText(`${displayName}…`).width > maxNameTextW) {
        displayName = displayName.slice(0, -1);
      }
      displayName = `${displayName}…`;
    }
    const nameTextW = ctx.measureText(displayName).width;
    const pillW = Math.min(240, 13 + nameTextW + 5 + 6 + 11);
    const pillX = (LOGICAL_WIDTH - pillW) / 2;
    const pillY = headerTop + avSize - 6;
    drawGlassPill(ctx, theme, pillX, pillY, pillW, 34, 17);

    ctx.save();
    ctx.fillStyle = theme.ink;
    ctx.font = `700 17px ${SF_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayName, pillX + 13, pillY + 17.5);

    ctx.strokeStyle = theme.iconMuted;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const ncX = pillX + pillW - 15;
    const ncY = pillY + 12.5;
    ctx.beginPath();
    ctx.moveTo(ncX, ncY);
    ctx.lineTo(ncX + 4, ncY + 4.5);
    ctx.lineTo(ncX, ncY + 9);
    ctx.stroke();
    ctx.restore();

    // Service label
    const serviceLabel = state.service === 'imessage' ? 'iMessage' : 'Tin nhắn văn bản • SMS';
    ctx.save();
    ctx.fillStyle = theme.muted;
    ctx.font = `500 12px ${SF_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(serviceLabel, LOGICAL_WIDTH / 2, pillY + 34 + 20);
    ctx.restore();

    return pillY + 34 + 20 + 18;
  }

  function drawBubble(ctx, theme, state, x, y, w, h, direction, hasTail) {
    const bg = direction === 'sent'
      ? (state.service === 'imessage' ? theme.bubbleSentImessage : theme.bubbleSentSms)
      : theme.bubbleReceived;

    ctx.save();
    ctx.fillStyle = bg;
    roundedRectPath(ctx, x, y, w, h, 20);
    ctx.fill();

    if (hasTail) {
      if (direction === 'sent') {
        ctx.beginPath();
        ctx.moveTo(x + w - 12, y + h);
        ctx.quadraticCurveTo(x + w + 2, y + h, x + w + 6.5, y + h + 1);
        ctx.quadraticCurveTo(x + w + 1.5, y + h - 4, x + w - 0.5, y + h - 13);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x + 12, y + h);
        ctx.quadraticCurveTo(x - 2, y + h, x - 6.5, y + h + 1);
        ctx.quadraticCurveTo(x - 1.5, y + h - 4, x + 0.5, y + h - 13);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawComposer(ctx, theme, state, totalHeight) {
    const y = totalHeight - 14 - 42;
    // + button
    drawGlassPill(ctx, theme, 24, y + 1, 40, 40, 20);
    ctx.save();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(44, y + 14);
    ctx.lineTo(44, y + 28);
    ctx.moveTo(37, y + 21);
    ctx.lineTo(51, y + 21);
    ctx.stroke();
    ctx.restore();

    // Composer pill
    const pillX = 24 + 40 + 10;
    const pillW = LOGICAL_WIDTH - 22 - pillX;
    drawGlassPill(ctx, theme, pillX, y, pillW, 42, 21);

    const placeholder = state.service === 'imessage' ? 'iMessage' : 'Tin nhắn văn bản • SMS';
    ctx.save();
    ctx.fillStyle = theme.placeholder;
    ctx.font = `400 17px ${SF_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(placeholder, pillX + 16, y + 21.5);

    // Waveform icon
    const wx = pillX + pillW - 12 - 22;
    const wy = y + 11;
    ctx.strokeStyle = theme.iconMuted;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    const bars = [
      [2.5, 8.5, 11.5],
      [6, 6, 14],
      [9.5, 3.5, 16.5],
      [13, 6.5, 13.5],
      [16.5, 8.5, 11.5],
    ];
    for (const [bx, y1, y2] of bars) {
      ctx.beginPath();
      ctx.moveTo(wx + bx, wy + y1);
      ctx.lineTo(wx + bx, wy + y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const FILENAME_SEQ_KEY = 'fake-imasage-img-seq';

  function formatFilename() {
    let seq = Math.floor(1000 + Math.random() * 9000);
    try {
      const saved = Number.parseInt(global.localStorage?.getItem(FILENAME_SEQ_KEY), 10);
      if (Number.isInteger(saved) && saved >= 1000 && saved <= 9999) {
        seq = saved >= 9999 ? 1000 : saved + 1;
      }
      global.localStorage?.setItem(FILENAME_SEQ_KEY, String(seq));
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
    return `IMG_${seq}.png`;
  }

  function exportToPng(state) {
    const { needsSeparator, separatorParts } = global.ThreadView;
    const theme = THEMES[state.wallpaper] || THEMES.light;

    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');
    mctx.font = `400 17px ${SF_FONT}`;

    const contentAreaW = LOGICAL_WIDTH - 20 - 16; // .messages padding 10 + .message-row padding 8-10
    const maxBubbleW = contentAreaW * 0.78;
    const padX = 13;
    const padTop = 8;
    const padBottom = 9;
    const lineHeight = 22.44; // 17 * 1.32
    const maxTextW = maxBubbleW - padX * 2;

    const layoutItems = [];
    let cursorY = 171; // statusBar (46) + avatar/name pill (85) + service meta (20 + 20)
    const items = state.messages || [];

    items.forEach((item, index) => {
      const prev = items[index - 1];
      const next = items[index + 1];
      const separated = needsSeparator(prev, item);

      if (separated) {
        cursorY += index === 0 ? 0 : 14;
        layoutItems.push({ type: 'separator', y: cursorY, parts: separatorParts(item) });
        cursorY += 16 + 7;
      }

      const grouped = !separated && prev && prev.direction === item.direction;
      const hasTail = !next || next.direction !== item.direction || needsSeparator(item, next);
      if (!separated) {
        cursorY += grouped ? 2 : 8;
      }

      const lines = layoutBubbleLines(mctx, item.text, maxTextW);
      let widestLine = 0;
      for (const segs of lines) {
        const w = segs.reduce((sum, s) => sum + mctx.measureText(s.text).width, 0);
        if (w > widestLine) widestLine = w;
      }
      const bubbleW = Math.max(36, Math.ceil(widestLine) + padX * 2);
      const bubbleH = Math.ceil(lines.length * lineHeight + padTop + padBottom);
      const bubbleX = item.direction === 'sent'
        ? LOGICAL_WIDTH - 20 - bubbleW
        : 20;

      layoutItems.push({
        type: 'bubble',
        x: bubbleX,
        y: cursorY,
        w: bubbleW,
        h: bubbleH,
        direction: item.direction,
        hasTail,
        lines,
      });

      cursorY += bubbleH;
    });

    const last = items[items.length - 1];
    const hasDelivery = state.service === 'imessage' && last && last.direction === 'sent';
    if (hasDelivery) {
      cursorY += 3;
      layoutItems.push({ type: 'delivery', y: cursorY });
      cursorY += 15;
    }

    const headerBottom = 169;
    const composerTop = LOGICAL_HEIGHT - 14 - 42;
    const maxContentBottom = composerTop - 10;
    const scrollOffset = cursorY > maxContentBottom ? maxContentBottom - cursorY : 0;

    const canvas = document.createElement('canvas');
    canvas.width = LOGICAL_WIDTH * SCALE;
    canvas.height = LOGICAL_HEIGHT * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    // Background
    ctx.fillStyle = theme.thread;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Clip messages to the viewport between header and composer
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, headerBottom - 2, LOGICAL_WIDTH, composerTop - 6 - (headerBottom - 2));
    ctx.clip();

    for (const node of layoutItems) {
      const ny = node.y + scrollOffset;
      if (node.type === 'separator') {
        const { time, label, joiner } = node.parts;
        ctx.save();
        ctx.fillStyle = theme.muted;
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';

        const prefix = time ? `${time}${label ? joiner : ''}` : '';
        ctx.font = `400 12px ${SF_FONT}`;
        const prefixW = prefix ? ctx.measureText(prefix).width : 0;
        ctx.font = `500 12px ${SF_FONT}`;
        const labelW = label ? ctx.measureText(label).width : 0;
        let sx = (LOGICAL_WIDTH - (prefixW + labelW)) / 2;

        if (prefix) {
          ctx.font = `400 12px ${SF_FONT}`;
          ctx.fillText(prefix, sx, ny);
          sx += prefixW;
        }
        if (label) {
          ctx.font = `500 12px ${SF_FONT}`;
          ctx.fillText(label, sx, ny);
        }
        ctx.restore();
      } else if (node.type === 'bubble') {
        drawBubble(ctx, theme, state, node.x, ny, node.w, node.h, node.direction, node.hasTail);
        ctx.save();
        const ink = node.direction === 'sent' ? theme.sentInk : theme.receivedInk;
        ctx.fillStyle = ink;
        ctx.strokeStyle = ink;
        ctx.font = `400 17px ${SF_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        node.lines.forEach((segs, lineIdx) => {
          let tx = node.x + padX;
          const ty = ny + padTop + lineIdx * lineHeight + 1.5;
          for (const seg of segs) {
            const w = ctx.measureText(seg.text).width;
            ctx.fillText(seg.text, tx, ty);
            if (seg.isLink) {
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(tx, ty + 19);
              ctx.lineTo(tx + w, ty + 19);
              ctx.stroke();
            }
            tx += w;
          }
        });
        ctx.restore();
      } else if (node.type === 'delivery') {
        ctx.save();
        ctx.fillStyle = theme.muted;
        ctx.font = `500 11px ${SF_FONT}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('Đã gửi', LOGICAL_WIDTH - 22, ny);
        ctx.restore();
      }
    }

    ctx.restore();

    drawStatusBar(ctx, theme, state);
    drawHeader(ctx, theme, state);
    drawComposer(ctx, theme, state, LOGICAL_HEIGHT);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Không thể tạo ảnh PNG'));
          return;
        }
        resolve({
          blob,
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
          filename: formatFilename(),
        });
      }, 'image/png');
    });
  }

  global.ConversationExporter = { exportToPng };
})(window);
