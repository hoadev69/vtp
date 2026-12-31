import React, { useCallback, useEffect, useRef } from 'react';

const DARK_SYNC_STYLE_ID = 'hs-theme-sync';
const DARK_SYNC_CSS = `
html[data-hs-theme="dark"] {
    color-scheme: dark;
    color: #f1f5f9;
    background: #0d1117;
    --ink: #f1f5f9;
    --divider: #2a3342;
    --field-border: #374154;
    --panel-border: #2a3342;
}
html[data-hs-theme="dark"] body {
    color: #f1f5f9;
    background-color: #0d1117;
    background-image: radial-gradient(#263040 0.7px, transparent 0.7px);
}
html[data-hs-theme="dark"] .conversation {
    border-color: #2a3342;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55), 0 4px 14px rgba(0, 0, 0, 0.35);
}
html[data-hs-theme="dark"] .tools-heading h1,
html[data-hs-theme="dark"] .result-toolbar h1,
html[data-hs-theme="dark"] .result-empty h2 {
    color: #f1f5f9;
}
html[data-hs-theme="dark"] .tools-heading p,
html[data-hs-theme="dark"] .tools-note,
html[data-hs-theme="dark"] .result-empty p,
html[data-hs-theme="dark"] .eyebrow,
html[data-hs-theme="dark"] .field-label,
html[data-hs-theme="dark"] .field-hint {
    color: #9aa7b8;
}
html[data-hs-theme="dark"] .customize-button {
    color: #0d1117;
    background: #f1f5f9;
}
html[data-hs-theme="dark"] .customize-button:hover {
    background: #e2e8f0;
}
html[data-hs-theme="dark"] .tool-clear-button {
    color: #9aa7b8;
}
html[data-hs-theme="dark"] .tool-clear-button:hover {
    color: #fca5a5;
    background: #2f1b1e;
}
html[data-hs-theme="dark"] .tool-clear-button.restore-action:hover:not(:disabled) {
    color: #93c5fd;
    background: #172536;
}
html[data-hs-theme="dark"] .result-toolbar a,
html[data-hs-theme="dark"] .result-empty a {
    color: #f1f5f9;
    background: #151a22;
    border-color: #2a3342;
}
html[data-hs-theme="dark"] .settings-dialog {
    color: #f1f5f9;
    background: #151a22;
    border-color: #2a3342;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.65);
}
html[data-hs-theme="dark"] .settings-dialog::backdrop {
    background: rgba(0, 0, 0, 0.72);
}
html[data-hs-theme="dark"] .close-button {
    color: #b6c2d2;
    background: #212835;
}
html[data-hs-theme="dark"] .text-field,
html[data-hs-theme="dark"] .share-image-button,
html[data-hs-theme="dark"] .picker-cancel-button,
html[data-hs-theme="dark"] .preset-chip,
html[data-hs-theme="dark"] .tp-num-box,
html[data-hs-theme="dark"] .dp-select,
html[data-hs-theme="dark"] .dp-nav-button {
    color: #f1f5f9;
    background: #1c222d;
    border-color: #374154;
}
html[data-hs-theme="dark"] .export-preview-wrap {
    background: #0d1117;
    border-color: #2a3342;
}
html[data-hs-theme="dark"] .direction-picker span {
    color: #b6c2d2;
    background: #1c222d;
    border-color: #374154;
}
html[data-hs-theme="dark"] .direction-picker input:checked + span {
    color: #60a5fa;
    background: #162638;
    border-color: #3b82f6;
}
html[data-hs-theme="dark"] .delete-message-button {
    color: #f87171;
}
`;

export default function FakeImasagePage({ theme = 'light' }) {
    const iframeRef = useRef(null);

    const syncThemeToIframe = useCallback(nextTheme => {
        const iframe = iframeRef.current;
        if (!iframe) return;
        let doc;
        try {
            doc = iframe.contentDocument;
        } catch {
            return;
        }
        if (!doc?.documentElement || !doc.head) return;

        let styleEl = doc.getElementById(DARK_SYNC_STYLE_ID);
        if (!styleEl) {
            styleEl = doc.createElement('style');
            styleEl.id = DARK_SYNC_STYLE_ID;
            styleEl.textContent = DARK_SYNC_CSS;
            doc.head.appendChild(styleEl);
        }

        const resolved = nextTheme === 'dark' ? 'dark' : 'light';
        doc.documentElement.dataset.hsTheme = resolved;

        const conversation = doc.getElementById('result-conversation') || doc.querySelector('.conversation');
        if (conversation) {
            const currentWallpaper = conversation.getAttribute('data-wallpaper');
            if (currentWallpaper === 'light' || currentWallpaper === 'dark' || !currentWallpaper) {
                conversation.setAttribute('data-wallpaper', resolved);
            }
        }

        const wallpaperSelect = doc.getElementById('setting-wallpaper');
        if (wallpaperSelect && (wallpaperSelect.value === 'light' || wallpaperSelect.value === 'dark')) {
            wallpaperSelect.value = resolved;
        }
    }, []);

    useEffect(() => {
        syncThemeToIframe(theme);
    }, [theme, syncThemeToIframe]);

    return (
        <iframe
            ref={iframeRef}
            className="hs-app-frame"
            onLoad={() => syncThemeToIframe(theme)}
            src="/apps/fake-imasage/index.html"
            title="Tin nhắn — Messages Studio"
        />
    );
}
