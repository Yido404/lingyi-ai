(() => {
  if (window.__deepseekTranslatorInitialized) return;
  window.__deepseekTranslatorInitialized = true;

  const HOST_ID = 'deepseek-translator-shadow-host';
  const PAGE_STYLE_ID = 'deepseek-bilingual-page-style';
  const SESSION_STATE_KEY = '__ds_translator_session_state__';
  const LANG_OPTIONS = [
    { value: 'auto-zh', label: '智能互译' },
    { value: 'zh-CN', label: '简体中文' },
    { value: 'zh-TW', label: '繁體中文' },
    { value: 'en', label: 'English' },
    { value: 'ja', label: '日本語' },
    { value: 'ko', label: '한국어' },
    { value: 'fr', label: 'Français' },
    { value: 'de', label: 'Deutsch' },
    { value: 'es', label: 'Español' },
    { value: 'ru', label: 'Русский' }
  ];

  let shadowRoot = null;
  let triggerBtn = null;
  let popupCard = null;
  let toastPill = null;

  let currentPort = null;
  let selectedText = '';
  let selectionContext = '';
  let lastSelectionRect = null;
  let currentLang = 'auto-zh';
  let currentScenario = 'auto';
  let provider = 'deepseek';
  let apiFormat = 'openai';
  let baseUrl = 'https://api.deepseek.com';
  let model = 'deepseek-chat';
  let style = 'natural';
  let customPrompt = '';
  let enableSelectionPopup = true;
  let pageTranslateMode = 'replace'; // 'replace' | 'bilingual'

  // Page translation state
  let pageTranslateActive = false;
  let activeTranslateMode = 'replace';
  let requestSequence = 0;
  let appliedTitle = null;
  const translationCache = new Map();
  const replacedTextNodes = new Map();
  const replacedBlocks = new Map();
  const activeBatchPorts = new Set();
  let handledBlockTextNodes = new WeakSet();
  let appliedValues = new WeakMap();
  let pageRun = null;
  let originalDocTitle = null;
  let domObserver = null;
  let observerTimer = null;
  let routeWatchTimer = null;
  let lastKnownHref = location.href;
  let isMutatingDom = false;

  function saveSessionState(active, mode) {
    try {
      if (active) {
        sessionStorage.setItem(SESSION_STATE_KEY, JSON.stringify({ active: true, mode }));
      } else {
        sessionStorage.removeItem(SESSION_STATE_KEY);
      }
    } catch {
      // Ignore storage errors on restricted pages
    }
  }

  function loadSessionState() {
    try {
      const raw = sessionStorage.getItem(SESSION_STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.active ? parsed : null;
    } catch {
      return null;
    }
  }

  function getPageContext(styles = new Map()) {
    const descEl = document.querySelector('meta[name="description"], meta[property="og:description"]');
    const heading = Array.from(document.querySelectorAll('h1')).find((el) => isVisible(el, styles));
    return {
      host: location.hostname || '',
      siteName: document.querySelector('meta[property="og:site_name"]')?.content.trim() || '',
      lang: document.documentElement.lang || '',
      title: (originalDocTitle || document.title || '').trim(),
      h1: heading?.textContent.trim().slice(0, 80) || '',
      description: descEl?.content.trim().slice(0, 140) || ''
    };
  }

  function getSelectionContext(selection, text) {
    if (!selection?.rangeCount || !text || text.length > 80) return '';
    const anchor = selection.anchorNode;
    const el = anchor?.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
    const block = el?.closest('p,li,blockquote,figcaption,dt,dd,td,th,h1,h2,h3,h4,h5,h6,div,section,article') || el;
    if (!block || block.closest('input,textarea,[contenteditable="true"]')) return '';
    const source = block.textContent;
    const range = selection.getRangeAt(0).cloneRange();
    if (!block.contains(range.startContainer)) return '';
    range.setStart(block, 0);
    range.setEnd(selection.getRangeAt(0).startContainer, selection.getRangeAt(0).startOffset);
    const index = source.indexOf(text, range.toString().length);
    if (index < 0 || source.trim() === text) return '';
    const start = Math.max(0, Math.min(index - Math.floor((200 - text.length) / 2), source.length - 200));
    return source.slice(start, start + 200).trim();
  }

  // Load initial settings
  chrome.storage.local.get(
    ['apiKey', 'provider', 'apiFormat', 'baseUrl', 'model', 'targetLang', 'scenario', 'style', 'customPrompt',
      'enableSelectionPopup', 'pageTranslateMode', 'autoTranslatePage'],
    (res) => {
      if (res.targetLang) currentLang = res.targetLang;
      if (res.scenario) currentScenario = res.scenario;
      provider = res.provider || 'deepseek';
      apiFormat = res.apiFormat || 'openai';
      baseUrl = res.baseUrl || 'https://api.deepseek.com';
      model = res.model || 'deepseek-chat';
      style = res.style || 'natural';
      customPrompt = res.customPrompt || '';
      if (typeof res.enableSelectionPopup === 'boolean') {
        enableSelectionPopup = res.enableSelectionPopup;
      }
      if (res.pageTranslateMode === 'bilingual' || res.pageTranslateMode === 'replace') {
        pageTranslateMode = res.pageTranslateMode;
      }

      const configured = res.apiKey?.trim() || isLocalEndpoint(baseUrl, provider);
      const persisted = loadSessionState();

      if (configured && (persisted || res.autoTranslatePage)) {
        const resumeMode = persisted?.mode || pageTranslateMode;
        setTimeout(() => {
          if (!pageTranslateActive) {
            startPageTranslation(resumeMode);
          }
        }, persisted ? 250 : 600);
      }
    }
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let shouldRetranslate = Boolean(changes.provider || changes.apiFormat || changes.baseUrl ||
      changes.model || changes.style || changes.customPrompt);
    if (changes.provider) provider = changes.provider.newValue || 'deepseek';
    if (changes.apiFormat) apiFormat = changes.apiFormat.newValue || 'openai';
    if (changes.baseUrl) baseUrl = changes.baseUrl.newValue || 'https://api.deepseek.com';
    if (changes.model) model = changes.model.newValue || 'deepseek-chat';
    if (changes.style) style = changes.style.newValue || 'natural';
    if (changes.customPrompt) customPrompt = changes.customPrompt.newValue || '';

    if (changes.targetLang) {
      currentLang = changes.targetLang.newValue || 'auto-zh';
      const select = shadowRoot?.querySelector('#ds-lang-select');
      if (select) select.value = currentLang;
      shouldRetranslate = true;
    }
    if (changes.scenario) {
      currentScenario = changes.scenario.newValue || 'auto';
      shouldRetranslate = true;
    }
    if (typeof changes.enableSelectionPopup?.newValue === 'boolean') {
      enableSelectionPopup = changes.enableSelectionPopup.newValue;
      if (!enableSelectionPopup) hideTrigger();
    }
    if (changes.pageTranslateMode?.newValue) {
      pageTranslateMode = changes.pageTranslateMode.newValue;
    }

    if (shouldRetranslate && pageTranslateActive) {
      const mode = activeTranslateMode;
      clearPageTranslation(false);
      startPageTranslation(mode);
    }
  });

  function ensureShadowUI() {
    if (shadowRoot) return;

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    document.documentElement.appendChild(host);

    shadowRoot = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }

      #ds-trigger {
        position: fixed;
        display: none;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border-radius: 10px;
        border: 1px solid rgba(77, 107, 254, 0.25);
        background: linear-gradient(135deg, #4d6bfe 0%, #3b5bdb 100%);
        color: #fff;
        cursor: pointer;
        box-shadow: 0 4px 14px rgba(77, 107, 254, 0.35);
        pointer-events: auto;
        transition: transform 0.14s ease, box-shadow 0.14s ease;
        padding: 0;
      }
      #ds-trigger:hover {
        transform: translateY(-1px) scale(1.06);
        box-shadow: 0 6px 18px rgba(77, 107, 254, 0.45);
      }

      #ds-card {
        position: fixed;
        display: none;
        flex-direction: column;
        width: 380px;
        max-width: calc(100vw - 24px);
        max-height: 460px;
        background: #ffffff;
        color: #1e293b;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        box-shadow: 0 14px 40px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
        pointer-events: auto;
        overflow: hidden;
        animation: dsFadeIn 0.16s ease-out;
      }
      @keyframes dsFadeIn {
        from { opacity: 0; transform: translateY(6px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      .ds-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 12px;
        background: linear-gradient(90deg, #f8faff 0%, #eef2ff 100%);
        border-bottom: 1px solid #e2e8f0;
        cursor: move;
        user-select: none;
        gap: 8px;
      }
      .ds-brand {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 600;
        color: #1e3a8a;
        white-space: nowrap;
      }
      .ds-brand-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #4d6bfe;
      }
      .ds-header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      #ds-lang-select {
        height: 26px;
        padding: 0 6px;
        font-size: 12px;
        color: #334155;
        background: #fff;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        outline: none;
        cursor: pointer;
      }
      #ds-lang-select:focus {
        border-color: #4d6bfe;
      }
      .ds-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 26px;
        height: 26px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: #64748b;
        cursor: pointer;
        font-size: 15px;
        line-height: 1;
        padding: 0;
        transition: background 0.12s, color 0.12s;
      }
      .ds-icon-btn:hover {
        background: rgba(15, 23, 42, 0.08);
        color: #0f172a;
      }

      .ds-body {
        padding: 12px 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .ds-source {
        font-size: 12px;
        line-height: 1.5;
        color: #64748b;
        background: #f8fafc;
        border-radius: 8px;
        padding: 8px 10px;
        max-height: 76px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .ds-result {
        font-size: 14px;
        line-height: 1.68;
        color: #0f172a;
        white-space: pre-wrap;
        word-break: break-word;
        min-height: 36px;
      }
      .ds-result.ds-error {
        color: #dc2626;
        font-size: 13px;
        background: #fef2f2;
        border: 1px solid #fecaca;
        border-radius: 8px;
        padding: 8px 10px;
      }
      .ds-cursor {
        display: inline-block;
        width: 6px;
        height: 14px;
        margin-left: 2px;
        vertical-align: -2px;
        background: #4d6bfe;
        animation: dsBlink 0.9s infinite;
      }
      @keyframes dsBlink {
        0%, 49% { opacity: 1; }
        50%, 100% { opacity: 0; }
      }

      .ds-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        border-top: 1px solid #f1f5f9;
        background: #fafbfc;
        font-size: 12px;
        color: #94a3b8;
      }
      .ds-footer-btns {
        display: flex;
        gap: 6px;
      }
      .ds-btn {
        height: 26px;
        padding: 0 10px;
        font-size: 12px;
        border-radius: 6px;
        border: 1px solid #e2e8f0;
        background: #fff;
        color: #334155;
        cursor: pointer;
        transition: all 0.12s;
      }
      .ds-btn:hover {
        border-color: #4d6bfe;
        color: #4d6bfe;
        background: #f5f7ff;
      }

      #ds-page-pill {
        position: fixed;
        right: 20px;
        bottom: 20px;
        display: none;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        border-radius: 999px;
        background: #0f172a;
        color: #f8fafc;
        font-size: 13px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.28);
        pointer-events: auto;
      }
      #ds-page-pill button {
        border: none;
        background: rgba(255, 255, 255, 0.16);
        color: #fff;
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 12px;
        cursor: pointer;
      }
      #ds-page-pill button:hover {
        background: rgba(255, 255, 255, 0.28);
      }
    `;
    shadowRoot.appendChild(style);

    // Floating trigger button
    triggerBtn = document.createElement('button');
    triggerBtn.id = 'ds-trigger';
    triggerBtn.title = '使用灵译 AI 翻译';
    triggerBtn.innerHTML = `
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 8l6 6"/>
        <path d="M4 14l6-6 2-3"/>
        <path d="M2 5h12"/>
        <path d="M7 2h1"/>
        <path d="M22 22l-5-10-5 10"/>
        <path d="M14 18h6"/>
      </svg>
    `;
    triggerBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    triggerBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideTrigger();
      openCardAndTranslate(selectedText, lastSelectionRect);
    });
    shadowRoot.appendChild(triggerBtn);

    // Floating translation card
    popupCard = document.createElement('div');
    popupCard.id = 'ds-card';
    const optionsHtml = LANG_OPTIONS.map(
      (opt) => `<option value="${opt.value}">${opt.label}</option>`
    ).join('');
    popupCard.innerHTML = `
      <div class="ds-header" id="ds-drag-handle">
        <div class="ds-brand">
          <span class="ds-brand-dot"></span>
          <span>灵译 AI</span>
        </div>
        <div class="ds-header-actions">
          <select id="ds-lang-select" title="目标语言">${optionsHtml}</select>
          <button class="ds-icon-btn" id="ds-settings-btn" title="插件设置">⚙</button>
          <button class="ds-icon-btn" id="ds-close-btn" title="关闭">✕</button>
        </div>
      </div>
      <div class="ds-body">
        <div class="ds-source" id="ds-source-text"></div>
        <div class="ds-result" id="ds-result-text"></div>
      </div>
      <div class="ds-footer">
        <span id="ds-status-text">就绪</span>
        <div class="ds-footer-btns">
          <button class="ds-btn" id="ds-retry-btn">重新翻译</button>
          <button class="ds-btn" id="ds-copy-btn">复制译文</button>
        </div>
      </div>
    `;
    shadowRoot.appendChild(popupCard);

    // Page translation status pill
    toastPill = document.createElement('div');
    toastPill.id = 'ds-page-pill';
    toastPill.innerHTML = `
      <span id="ds-pill-text">灵译 AI 翻译中...</span>
      <button id="ds-pill-restore">还原原文</button>
    `;
    toastPill.querySelector('#ds-pill-restore').addEventListener('click', () => {
      clearPageTranslation();
    });
    shadowRoot.appendChild(toastPill);

    // Card events
    const langSelect = shadowRoot.querySelector('#ds-lang-select');
    langSelect.value = currentLang;
    langSelect.addEventListener('change', () => {
      currentLang = langSelect.value;
      chrome.storage.local.set({ targetLang: currentLang });
      if (selectedText) {
        startStreamTranslation(selectedText, currentLang);
      }
    });

    shadowRoot.querySelector('#ds-close-btn').addEventListener('click', hideCard);
    shadowRoot.querySelector('#ds-settings-btn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'openOptions' });
    });
    shadowRoot.querySelector('#ds-retry-btn').addEventListener('click', () => {
      if (selectedText) startStreamTranslation(selectedText, currentLang, true);
    });
    shadowRoot.querySelector('#ds-copy-btn').addEventListener('click', async () => {
      const btn = shadowRoot.querySelector('#ds-copy-btn');
      const resultEl = shadowRoot.querySelector('#ds-result-text');
      const text = resultEl.dataset.rawText || resultEl.textContent || '';
      if (!text.trim()) return;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '已复制';
        setTimeout(() => {
          btn.textContent = '复制译文';
        }, 1400);
      } catch {
        btn.textContent = '复制失败';
        setTimeout(() => {
          btn.textContent = '复制译文';
        }, 1400);
      }
    });

    // Enable dragging the card by header
    const dragHandle = shadowRoot.querySelector('#ds-drag-handle');
    let isDragging = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;

    dragHandle.addEventListener('mousedown', (e) => {
      if (e.target.closest('select, button')) return;
      isDragging = true;
      const rect = popupCard.getBoundingClientRect();
      dragOffsetX = e.clientX - rect.left;
      dragOffsetY = e.clientY - rect.top;
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const left = Math.max(8, Math.min(window.innerWidth - popupCard.offsetWidth - 8, e.clientX - dragOffsetX));
      const top = Math.max(8, Math.min(window.innerHeight - popupCard.offsetHeight - 8, e.clientY - dragOffsetY));
      popupCard.style.left = `${left}px`;
      popupCard.style.top = `${top}px`;
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }

  function showTriggerAt(x, y) {
    ensureShadowUI();
    const clampedX = Math.max(8, Math.min(window.innerWidth - 44, x));
    const clampedY = Math.max(8, Math.min(window.innerHeight - 44, y));
    triggerBtn.style.left = `${clampedX}px`;
    triggerBtn.style.top = `${clampedY}px`;
    triggerBtn.style.display = 'flex';
  }

  function hideTrigger() {
    if (triggerBtn) triggerBtn.style.display = 'none';
  }

  function disconnectPort() {
    if (currentPort) {
      try {
        currentPort.disconnect();
      } catch {
        // ignore
      }
      currentPort = null;
    }
  }

  function hideCard() {
    disconnectPort();
    if (popupCard) popupCard.style.display = 'none';
  }

  function openCardAndTranslate(text, rect) {
    ensureShadowUI();
    selectedText = text.trim();
    if (!selectedText) return;

    const sourceEl = shadowRoot.querySelector('#ds-source-text');
    const langSelect = shadowRoot.querySelector('#ds-lang-select');
    sourceEl.textContent = selectedText;
    langSelect.value = currentLang;

    popupCard.style.display = 'flex';

    // Position card near selection rect (clamped to viewport)
    const cardWidth = 380;
    const cardEstHeight = 260;
    let left = (window.innerWidth - cardWidth) / 2;
    let top = 80;

    if (rect) {
      left = Math.max(12, Math.min(window.innerWidth - cardWidth - 12, rect.left));
      if (rect.bottom + 12 + cardEstHeight < window.innerHeight) {
        top = rect.bottom + 10;
      } else {
        top = Math.max(12, rect.top - cardEstHeight - 10);
      }
    }

    popupCard.style.left = `${left}px`;
    popupCard.style.top = `${top}px`;

    startStreamTranslation(selectedText, currentLang);
  }

  function startStreamTranslation(text, targetLang, bypassCache = false) {
    disconnectPort();

    const resultEl = shadowRoot.querySelector('#ds-result-text');
    const statusEl = shadowRoot.querySelector('#ds-status-text');

    resultEl.classList.remove('ds-error');
    resultEl.dataset.rawText = '';
    resultEl.innerHTML = '<span class="ds-cursor"></span>';
    statusEl.textContent = '灵译 AI 翻译中...';

    let accumulated = '';
    const port = chrome.runtime.connect({ name: 'deepseek-translate-stream' });
    currentPort = port;

    port.onMessage.addListener((msg) => {
      if (currentPort !== port) return;

      if (msg.type === 'chunk') {
        accumulated += msg.content;
        resultEl.dataset.rawText = accumulated;
        resultEl.textContent = accumulated;
        const cursor = document.createElement('span');
        cursor.className = 'ds-cursor';
        resultEl.appendChild(cursor);
        statusEl.textContent = '流式输出中...';
      } else if (msg.type === 'done') {
        resultEl.textContent = accumulated || '（无翻译结果）';
        resultEl.dataset.rawText = accumulated;
        statusEl.textContent = '翻译完成';
        disconnectPort();
      } else if (msg.type === 'error') {
        resultEl.classList.add('ds-error');
        resultEl.textContent = msg.message || '翻译失败';
        resultEl.dataset.rawText = '';
        statusEl.textContent = '翻译出错';
        disconnectPort();
      }
    });

    port.onDisconnect.addListener(() => {
      if (currentPort === port) {
        currentPort = null;
        statusEl.textContent = chrome.runtime.lastError?.message || '连接中断，请重新翻译';
        resultEl.textContent = accumulated;
      }
    });

    port.postMessage({
      action: 'translate',
      text,
      selectionContext,
      bypassCache,
      targetLang,
      scenario: currentScenario,
      pageContext: getPageContext()
    });
  }

  // Listen to text selection on page
  document.addEventListener('mouseup', (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    if (path.some((el) => el && el.id === HOST_ID)) return;

    if (!enableSelectionPopup) return;

    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';

      if (!text || text.length < 1 || text.length > 5000) {
        hideTrigger();
        return;
      }

      // Skip selections inside password inputs
      const active = document.activeElement;
      if (active && active.tagName === 'INPUT' && active.type === 'password') {
        hideTrigger();
        return;
      }

      selectedText = text;
      selectionContext = getSelectionContext(sel, text);
      try {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        lastSelectionRect = rect;
        showTriggerAt(rect.right + 6, rect.bottom + 6);
      } catch {
        lastSelectionRect = { left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY };
        showTriggerAt(e.clientX + 8, e.clientY + 8);
      }
    }, 15);
  });

  document.addEventListener('mousedown', (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    if (path.some((el) => el && el.id === HOST_ID)) return;
    hideTrigger();
    if (popupCard && popupCard.style.display !== 'none') {
      hideCard();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideTrigger();
      hideCard();
    }
  });

  // ==========================================
  // Bilingual Full-Page Translation
  // ==========================================
  function ensurePageStyle() {
    if (document.getElementById(PAGE_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = PAGE_STYLE_ID;
    style.textContent = `
      .ds-bilingual-block {
        display: block;
        margin-top: 6px;
        margin-bottom: 4px;
        padding: 6px 10px;
        border-left: 3px solid #4d6bfe;
        background: rgba(77, 107, 254, 0.06);
        border-radius: 0 6px 6px 0;
        font-size: 0.94em;
        line-height: 1.65;
        color: inherit;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .ds-bilingual-block.ds-loading {
        opacity: 0.65;
        font-style: italic;
      }
      .ds-bilingual-block.ds-failed {
        border-left-color: #ef4444;
        background: rgba(239, 68, 68, 0.08);
        color: #dc2626;
        font-size: 0.85em;
      }
    `;
    document.head.appendChild(style);
  }

  function showPagePill(text, showRestore = true) {
    ensureShadowUI();
    toastPill.querySelector('#ds-pill-text').textContent = text;
    toastPill.querySelector('#ds-pill-restore').style.display = showRestore ? 'inline-block' : 'none';
    toastPill.style.display = 'flex';
  }

  function hidePagePill() {
    if (toastPill) toastPill.style.display = 'none';
  }

  const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,dt,dd,td,th';
  const STRUCTURAL = `${BLOCKS},div,ul,ol,table,thead,tbody,tr,section,article,header,footer,nav,aside,pre,form,figure,hr,input,textarea,select,button,iframe,video,audio,canvas,[contenteditable="true"]`;
  const SKIP = `#${HOST_ID},.ds-bilingual-block,script,style,noscript,pre,code,kbd,var,samp,svg,textarea,input,select,option,iframe,canvas,audio,video,[contenteditable="true"],[translate="no"]`;
  const INLINE = 'a,strong,b,em,i,span,u,s,del,ins,mark,small,sub,sup,abbr,cite,q,time';
  const ATOMIC = 'code,kbd,var,samp,svg,img,br,wbr,[translate="no"]';
  const TRADITIONAL = /[體國語學習書門開關閉檔網頁資訊軟設計樣區臺灣萬與為這個來說時會後發現過點擊應該將對於還無當從動簡單轉換測試顯標題譯擇錄進輸據庫實際長見線讀請愛車風廣東話龍漢樂畫碼頭產業務權屬傳連結優儲購買價錢數歡詞彙電腦機環啟號雲載尋幫麼讓備註裡嗎難導瀏覽編輯歷響稱顏認證創刪種別間問驅壓縮複雜專託檢經濟氣圖視變遠驗聲異綠總責親雙類報義運臉隱隨邊準確錯誤選寫識狀態]/;
  const SIMPLIFIED = /[体国语学习书门开关闭档网页资讯软设计样区湾万与为这个来说时会发过点击应该将对于还无当从动简单转换测试显标题译择录进输据库实际长见线读请爱车风广东话龙汉乐画码头产业务权属传连结优储购买价钱数欢词汇电脑机环启讯号云载寻帮么让备注吗难导浏览编辑历响称颜认证创删种别间问题应驱压缩复杂专托检经济气图视变远验声异绿总责亲双类报义运脸隐随边准确错误选写识状态]/;
  const KNOWN_TERMS = /^(?:API|AI|UI|UX|URL|HTTPS?|JSON|HTML|CSS|JS|TS|SDK|PDF|SQL|CPU|GPU|LLM|GPT|CLI|IDE|OS|iOS|macOS|GitHub|DeepSeek|GB|MB|KB|TB|Hz|MHz|GHz|px|ms|kg|km)$/;

  function shouldTranslateString(trimmed) {
    if (!trimmed || trimmed.length > 2500 || !/\p{L}/u.test(trimmed)) return false;
    if (/^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\s)+$/u.test(trimmed)) return false;
    if (/^(?:[a-z][\w+.-]*:\/\/|mailto:|www\.|\.{0,2}\/|[a-z]:\\)\S+$/i.test(trimmed)) return false;
    if (/^(?:[^\s@]+@[^\s@]+\.[^\s@]+|@[\w.-]+|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?)$/i.test(trimmed)) return false;
    if (/^(?:v?\d+(?:\.\d+)+(?:[-+]\w+)?|(?:#|0x)[a-f\d]+|[a-f\d]{16,})$/i.test(trimmed)) return false;
    if (/^(?:[a-zA-Z_$][\w$]*(?:_[\w$]+)+|[\w$]+(?:\.[\w$]+)+(?:\(\))?|[\w$]+\(\))$/.test(trimmed)) return false;
    if (/^[+-]?[\d,.]+\s*(?:[kmgt]?i?b(?:ps)?|[kmbt]|px|em|rem|pt|vh|vw|ms|s|min|h|hz|[kmg]hz|kg|g|mm|cm|km|mph|°[cf]|fps|dpi|mah|kw|w)$/i.test(trimmed)) return false;
    return true;
  }

  function isAlreadyTargetLang(text, lang, explicit = currentLang === 'zh-CN' || currentLang === 'zh-TW') {
    const letters = text.replace(/[^\p{L}]/gu, '');
    if (!letters) return true;
    if (lang === 'en') return /^\p{Script=Latin}+$/u.test(letters);
    if (lang === 'ru') return /^\p{Script=Cyrillic}+$/u.test(letters);
    if (lang === 'ko') return /\p{Script=Hangul}/u.test(letters) && /^[\p{Script=Hangul}\p{Script=Han}]+$/u.test(letters);
    if (lang === 'ja') return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(letters) && /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]+$/u.test(letters);
    if (lang !== 'zh-CN' && lang !== 'zh-TW') return false;
    if (pageRun?.isJapanese) return false;
    if (!/\p{Script=Han}/u.test(letters) || /[^\p{Script=Han}a-zA-Z]/u.test(letters)) return false;
    if (explicit && (lang === 'zh-CN' ? TRADITIONAL : SIMPLIFIED).test(text)) return false;
    let unknown = 0;
    for (const token of text.match(/[A-Za-z]+/g) || []) {
      if (KNOWN_TERMS.test(token)) continue;
      if (!/^[A-Z]{1,4}$/.test(token)) return false;
      unknown += token.length;
    }
    return unknown <= text.length * 0.18;
  }

  function resolvePageTargetLang(sampleTexts) {
    if (currentLang !== 'auto-zh') return currentLang;
    const sample = sampleTexts.slice(0, 60).join(' ').replace(/[A-Za-z]+/g, (word) => KNOWN_TERMS.test(word) ? '' : word);
    const han = (sample.match(/\p{Script=Han}/gu) || []).length;
    const foreign = (sample.match(/\p{L}/gu) || []).length - han;
    const lang = document.documentElement.lang;
    if (lang && (han + foreign < 12 || (han && Math.abs(foreign / han - 0.25) < 0.08))) {
      return /^zh\b/i.test(lang) ? 'en' : 'zh-CN';
    }
    return han && foreign <= han * 0.25 ? 'en' : 'zh-CN';
  }

  function isVisible(el, styles) {
    if (!el) return true;
    if (!styles.has(el)) {
      const computed = window.getComputedStyle(el);
      styles.set(el, computed.display !== 'none' && computed.visibility !== 'hidden' &&
        computed.visibility !== 'collapse' && computed.opacity !== '0' && isVisible(el.parentElement, styles));
    }
    return styles.get(el);
  }

  function textNodes(el) {
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function bilingualText(el, styles) {
    if (el.nodeType === Node.TEXT_NODE) return el.nodeValue;
    if (el.nodeType !== Node.ELEMENT_NODE || el.matches('script,style,svg,.ds-bilingual-block,[translate="no"]') || !isVisible(el, styles)) return '';
    if (el.matches('br')) return '\n';
    if (el.matches('code,kbd,var,samp')) return '`' + el.textContent + '`';
    return Array.from(el.childNodes, (child) => bilingualText(child, styles)).join('');
  }

  function collectDirectTextNodes(root, styles) {
    return textNodes(root).filter((node) => {
      if (handledBlockTextNodes.has(node) || replacedTextNodes.has(node)) return false;
      if (!shouldTranslateString(node.nodeValue.trim())) return false;
      const parent = node.parentElement;
      return parent && !parent.closest(SKIP) && isVisible(parent, styles);
    });
  }

  function inlineBlock(el, styles) {
    if (!el.childElementCount || el.childElementCount > 12 || el.querySelector(STRUCTURAL)) return null;
    const originalChildNodes = Array.from(el.childNodes);
    if (el.childElementCount === 1 && !originalChildNodes.some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim())) return null;
    if (el.textContent.length > 2200 || /<\/?[ix]\d+\b/i.test(el.textContent)) return null;
    const originalTextValues = new Map();
    for (const node of textNodes(el)) {
      if (handledBlockTextNodes.has(node) || replacedTextNodes.has(node) || pageRun.targets.has(node)) return null;
      originalTextValues.set(node, node.nodeValue);
    }
    const slots = new Map();
    let inlineCount = 0;
    let atomicCount = 0;
    let text = '';
    let plain = '';
    for (const child of originalChildNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.nodeValue;
        plain += child.nodeValue;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.matches(ATOMIC) || !child.textContent.trim() || !isVisible(child, styles) || child.matches('[aria-hidden="true"],[role="img"]')) {
          const id = `x${atomicCount++}`;
          slots.set(id, { child });
          text += `<${id}/>`;
        } else {
          if (!child.matches(INLINE) || child.querySelector(`${ATOMIC},script,style`)) return null;
          const nodes = textNodes(child).filter((node) => node.nodeValue.trim());
          if (nodes.length !== 1 || !isVisible(nodes[0].parentElement, styles)) return null;
          const id = `i${inlineCount++}`;
          slots.set(id, { child, node: nodes[0] });
          text += `<${id}>${nodes[0].nodeValue}</${id}>`;
          plain += nodes[0].nodeValue;
        }
      }
    }
    if (!shouldTranslateString(plain.trim())) return null;
    return { el, text: text.trim(), plain, slots, originalChildNodes, originalTextValues, insertedTextNodes: [] };
  }

  function parseInline(text, slots) {
    const parts = [];
    const seen = new Set();
    let offset = 0;
    for (const match of text.matchAll(/<(x\d+)\/>|<(i\d+)>([\s\S]*?)<\/\2>/g)) {
      const gap = text.slice(offset, match.index);
      const id = match[1] || match[2];
      if (/<\/?[ix]\d+\b/i.test(gap) || !slots.has(id) || seen.has(id)) return null;
      if (match[2] && (!match[3].trim() || /<\/?[ix]\d+\b/i.test(match[3]))) return null;
      seen.add(id);
      if (gap) parts.push(gap);
      parts.push({ ...slots.get(id), value: match[3] });
      offset = match.index + match[0].length;
    }
    const tail = text.slice(offset);
    if (seen.size !== slots.size || /<\/?[ix]\d+\b/i.test(tail)) return null;
    if (tail) parts.push(tail);
    return parts;
  }

  function writeText(node, value) {
    appliedValues.set(node, value);
    if (node.nodeValue !== value) node.nodeValue = value;
  }

  function applyDirectTranslation(node, translated) {
    const raw = node.nodeValue;
    replacedTextNodes.set(node, raw);
    writeText(node, raw.match(/^\s*/)[0] + translated + raw.match(/\s*$/)[0]);
  }

  function applyInline(block, parts) {
    const { el, originalChildNodes, insertedTextNodes } = block;
    const direct = originalChildNodes.filter((node) => node.nodeType === Node.TEXT_NODE);
    const order = [];
    replacedBlocks.set(el, block);
    for (const part of parts) {
      if (typeof part === 'string') {
        let node = direct.shift();
        if (!node) {
          node = document.createTextNode('');
          insertedTextNodes.push(node);
          handledBlockTextNodes.add(node);
        }
        writeText(node, part);
        order.push(node);
      } else {
        if (part.node) writeText(part.node, part.value);
        order.push(part.child);
      }
    }
    for (const unused of direct) writeText(unused, '');
    order.push(...direct);
    let cursor = el.firstChild;
    for (const node of order) {
      if (node !== cursor) el.insertBefore(node, cursor);
      cursor = node.nextSibling;
    }
    block.appliedOrder = Array.from(el.childNodes);
  }

  function releaseBlock(block) {
    for (const node of block.originalTextValues.keys()) handledBlockTextNodes.delete(node);
    for (const node of block.insertedTextNodes) handledBlockTextNodes.delete(node);
  }

  function restoreBlock(block) {
    const { el, originalChildNodes, originalTextValues, insertedTextNodes } = block;
    releaseBlock(block);
    for (const node of insertedTextNodes) {
      if (node.parentNode === el && node.nodeValue === appliedValues.get(node)) node.remove();
    }
    if (originalChildNodes.every((node) => node.parentNode === el) && el.childNodes.length === originalChildNodes.length) {
      for (const child of originalChildNodes) el.appendChild(child);
    }
    for (const [node, value] of originalTextValues) {
      if (appliedValues.has(node) && appliedValues.get(node) === node.nodeValue) node.nodeValue = value;
      appliedValues.delete(node);
    }
    replacedBlocks.delete(el);
  }

  function clearPageTranslation(clearSession = true) {
    pageTranslateActive = false;
    pageRun?.lazyObserver?.disconnect();
    pageRun = null;
    for (const port of activeBatchPorts) port.disconnect();
    activeBatchPorts.clear();
    domObserver?.disconnect();
    domObserver = null;
    clearTimeout(observerTimer);
    observerTimer = null;
    clearInterval(routeWatchTimer);
    routeWatchTimer = null;
    if (clearSession) saveSessionState(false);
    isMutatingDom = true;
    try {
      for (const block of replacedBlocks.values()) restoreBlock(block);
      for (const [node, original] of replacedTextNodes) {
        if (node.nodeValue === appliedValues.get(node)) node.nodeValue = original;
      }
      replacedTextNodes.clear();
      handledBlockTextNodes = new WeakSet();
      appliedValues = new WeakMap();
      if (originalDocTitle !== null && document.title === appliedTitle) document.title = originalDocTitle;
      originalDocTitle = null;
      appliedTitle = null;
      document.querySelectorAll('.ds-bilingual-block').forEach((node) => node.remove());
    } finally {
      isMutatingDom = false;
    }
    hidePagePill();
  }

  function showProgress(run) {
    if (run !== pageRun) return;
    const label = activeTranslateMode === 'bilingual' ? '双语对照' : '网页翻译';
    if (run.stopped && run.error) showPagePill(`翻译中止：${run.error}`);
    else if (!run.total) showPagePill('暂无待翻译文本，已保持监听');
    else if (run.running > 0 || run.queue.length > 0) showPagePill(`${label}中 ${run.completed}/${run.total}`);
    else if (run.lazy.size > 0) showPagePill(`${label}（滚动继续） ${run.completed}/${run.total}`);
    else if (run.completed === 0 && run.error) showPagePill(`翻译失败：${run.error}`);
    else showPagePill(`${label}完成 ${run.completed}/${run.total}`);
  }

  function sameChildren(el, order) {
    return el.childNodes.length === order.length && order.every((child, index) => el.childNodes[index] === child);
  }

  function paintGroup(run, group, translation) {
    if (pageRun !== run || run.groups.get(group.key) !== group) return;
    run.groups.delete(group.key);
    const fallback = [];
    isMutatingDom = true;
    try {
      for (const target of group.targets) {
        const { node, el, block, text, distance } = target;
        if (run.targets.get(node) !== target) continue;
        run.targets.delete(node);
        if (block) {
          if (!translation || !el.isConnected || !sameChildren(el, block.originalChildNodes) ||
              [...block.originalTextValues].some(([child, raw]) => child.nodeValue !== raw || !el.contains(child))) {
            releaseBlock(block);
            continue;
          }
          const parts = parseInline(translation, block.slots);
          if (parts) applyInline(block, parts);
          else {
            releaseBlock(block);
            for (const child of block.fallback) fallback.push(directTarget(child, distance));
          }
        } else if (translation && node.isConnected) {
          if (node === document) {
            if (document.title.trim() !== text) continue;
            originalDocTitle = document.title;
            document.title = translation;
            appliedTitle = document.title;
          } else if (node.nodeType === Node.TEXT_NODE) {
            if (node.nodeValue.trim() === text && !el.closest(SKIP)) applyDirectTranslation(node, translation);
          } else if (el.textContent === target.raw && !el.querySelector('.ds-bilingual-block')) {
            const output = document.createElement('span');
            output.className = 'ds-bilingual-block';
            output.textContent = translation;
            run.outputs.set(el, output);
            el.appendChild(output);
          }
        }
      }
    } finally {
      isMutatingDom = false;
    }
    if (translation && !fallback.length) {
      run.completed++;
      translationCache.set(group.key, translation);
      if (translationCache.size > 2000) translationCache.delete(translationCache.keys().next().value);
    } else if (fallback.length) {
      run.total = Math.max(0, run.total - 1);
      runStreamingBatches(run, fallback);
    }
  }

  function openBatch(run, groups) {
    const requestId = ++requestSequence;
    let port;
    let finished = false;
    run.running++;
    function finish(error) {
      if (finished) return;
      finished = true;
      if (port) {
        activeBatchPorts.delete(port);
        port.disconnect();
      }
      if (run !== pageRun) return;
      run.running--;
      if (error) {
        run.error = error;
        if (/API Key|\((?:401|402|403)\)/.test(error)) run.stopped = true;
      }
      for (const group of groups) {
        if (run.groups.get(group.key) === group) paintGroup(run, group, null);
      }
      pump(run);
      showProgress(run);
    }
    try {
      port = chrome.runtime.connect({ name: 'deepseek-batch-stream' });
      activeBatchPorts.add(port);
      port.onDisconnect.addListener(() => finish(chrome.runtime.lastError?.message || '翻译连接中断'));
      port.onMessage.addListener((message) => {
        if (finished || run !== pageRun || message.requestId !== requestId) return;
        if (message.type === 'item') {
          const group = groups[message.index];
          if (group && run.groups.get(group.key) === group && message.text?.trim()) {
            paintGroup(run, group, message.text);
            showProgress(run);
          }
        } else if (message.type === 'done') finish();
        else if (message.type === 'error') finish(message.message || '请求失败');
      });
      port.postMessage({
        action: 'translateBatch', requestId, texts: groups.map((group) => group.text),
        targetLang: run.lang, scenario: currentScenario, pageContext: run.context,
        hasInlineTags: groups.some((group) => group.inline), bypassCache: false
      });
    } catch (error) {
      finish(error.message);
    }
  }

  function pump(run) {
    const concurrency = isReasoningModel(model) || isLocalEndpoint(baseUrl, provider) ? 3 : 6;
    while (run === pageRun && !run.stopped && run.running < concurrency && run.queue.length) {
      openBatch(run, run.queue.shift());
    }
  }

  function enqueue(run, groups) {
    const tiers = [
      { maxItems: 6, maxChars: 450 },
      { maxItems: 14, maxChars: 1200 },
      { maxItems: 24, maxChars: 2000 }
    ];
    let batch;
    let chars = 0;
    let previousTier;
    for (const group of groups.sort((first, second) => first.distance - second.distance)) {
      const tier = tiers[group.distance === 0 ? 0 : group.distance <= run.near ? 1 : 2];
      if (previousTier !== tier || batch.length >= tier.maxItems || chars + group.text.length > tier.maxChars) {
        batch = [];
        run.queue.push(batch);
        chars = 0;
        previousTier = tier;
      }
      batch.push(group);
      chars += group.text.length;
    }
    run.queue.sort((first, second) => first[0].distance - second[0].distance);
    pump(run);
  }

  function observeFar(run, group) {
    if (!run.lazyObserver) {
      run.lazyObserver = new IntersectionObserver((entries) => {
        if (run !== pageRun) return;
        const ready = new Set();
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          for (const waiting of run.lazy.get(entry.target) || []) {
            waiting.distance = Math.max(0, entry.boundingClientRect.top - window.innerHeight, -entry.boundingClientRect.bottom);
            ready.add(waiting);
          }
        }
        for (const waiting of ready) unobserveGroup(run, waiting);
        if (ready.size) enqueue(run, [...ready]);
      }, { rootMargin: '1000px 0px' });
    }
    group.deferred = true;
    for (const { el } of group.targets) {
      if (!run.lazy.has(el)) {
        run.lazy.set(el, new Set());
        run.lazyObserver.observe(el);
      }
      run.lazy.get(el).add(group);
    }
  }

  function unobserveGroup(run, group) {
    group.deferred = false;
    for (const { el } of group.targets) {
      const waiting = run.lazy.get(el);
      if (waiting?.delete(group) && !waiting.size) {
        run.lazyObserver.unobserve(el);
        run.lazy.delete(el);
      }
    }
  }

  function runStreamingBatches(run, targets) {
    const fresh = new Set();
    const cached = [];
    const prefix = JSON.stringify([provider, apiFormat, baseUrl, model, style, customPrompt, currentScenario, run.lang]);
    for (const target of targets) {
      const { text, node, block, distance } = target;
      if (run.targets.has(node)) continue;
      if (isAlreadyTargetLang(block?.plain || text, run.lang)) {
        if (block) releaseBlock(block);
        continue;
      }
      const key = prefix + JSON.stringify([block ? 'inline' : 'plain', text.length <= 28 ? location.hostname : '', text]);
      let group = run.groups.get(key);
      if (!group) {
        group = { key, text, targets: [], distance, inline: Boolean(block) };
        run.groups.set(key, group);
        run.total++;
        if (translationCache.has(key)) cached.push(group);
        else fresh.add(group);
      }
      group.distance = Math.min(group.distance, distance);
      group.targets.push(target);
      run.targets.set(node, target);
      if (group.deferred) {
        if (distance <= run.near) {
          unobserveGroup(run, group);
          fresh.add(group);
        } else observeFar(run, group);
      }
    }
    const ready = [];
    for (const group of fresh) {
      if (fresh.size > 45 && group.distance > run.near && typeof IntersectionObserver !== 'undefined') observeFar(run, group);
      else ready.push(group);
    }
    for (const group of cached) paintGroup(run, group, translationCache.get(group.key));
    enqueue(run, ready);
    showProgress(run);
  }

  function directTarget(node, distance) {
    return { node, el: node.parentElement, text: node.nodeValue.trim(), distance };
  }

  function scanPage(run, roots, initial = false) {
    const styles = new Map();
    const distances = new Map();
    const targets = [];
    const height = window.innerHeight || 800;
    run.near = height * 1.5;
    function measure(el) {
      if (!distances.has(el)) {
        const rect = el.getBoundingClientRect();
        distances.set(el, Math.max(0, rect.top - height, -rect.bottom));
      }
      return distances.get(el);
    }

    for (const root of roots) {
      if (!root?.isConnected || root.closest(SKIP)) continue;
      const candidates = Array.from(root.querySelectorAll(BLOCKS));
      if (root.matches(BLOCKS)) candidates.unshift(root);
      for (const el of candidates) {
        if (run.targets.has(el) || replacedBlocks.has(el) || el.closest(SKIP) || !isVisible(el, styles)) continue;
        if (activeTranslateMode === 'bilingual') {
          if (el.closest('nav,footer') || el.querySelector(`${BLOCKS},.ds-bilingual-block`)) continue;
          const text = bilingualText(el, styles).trim();
          if (shouldTranslateString(text)) targets.push({ el, node: el, text, raw: el.textContent, distance: measure(el) });
        } else {
          const block = inlineBlock(el, styles);
          if (!block) continue;
          block.fallback = collectDirectTextNodes(el, styles);
          for (const node of block.originalTextValues.keys()) handledBlockTextNodes.add(node);
          targets.push({ el, node: el, text: block.text, block, distance: measure(el) });
        }
      }
      if (activeTranslateMode === 'replace') {
        for (const node of collectDirectTextNodes(root, styles)) {
          if (!run.targets.has(node)) targets.push(directTarget(node, measure(node.parentElement)));
        }
      }
    }

    if (initial) {
      run.context = getPageContext(styles);
      const samples = targets.map((target) => target.block?.plain || target.text);
      run.isJapanese = /^ja\b/i.test(run.context.lang) ||
        samples.slice(0, 60).some((text) => /[\u3040-\u30ff]/.test(text));
      run.lang = resolvePageTargetLang(samples);
      const title = document.title.trim();
      if (activeTranslateMode === 'replace' && shouldTranslateString(title)) {
        targets.push({ node: document, el: document.documentElement, text: title, distance: 0 });
      }
      if (activeTranslateMode === 'bilingual') ensurePageStyle();
    }
    if (targets.length || initial) runStreamingBatches(run, targets);
  }

  function startDomObserver(run) {
    const roots = new Set();
    domObserver = new MutationObserver((records) => {
      if (pageRun !== run || isMutatingDom) return;
      for (const record of records) {
        const node = record.target;
        const character = record.type === 'characterData';
        if (character && appliedValues.get(node) === node.nodeValue) continue;
        const el = character ? node.parentElement : node;
        if (!el?.isConnected || el.closest(`#${HOST_ID},.ds-bilingual-block`)) continue;
        const leaf = el.closest(BLOCKS);
        const block = replacedBlocks.get(leaf);
        if (!character && block && node === leaf && sameChildren(leaf, block.appliedOrder)) continue;
        if (!character && !record.removedNodes.length && [...record.addedNodes].every((child) =>
          child.id === HOST_ID || child.classList?.contains('ds-bilingual-block'))) continue;
        if (character) {
          replacedTextNodes.delete(node);
          appliedValues.delete(node);
          run.targets.delete(node);
        }
        if (leaf) {
          const pending = run.targets.get(leaf);
          if (pending?.block) releaseBlock(pending.block);
          run.targets.delete(leaf);
          isMutatingDom = true;
          try {
            if (block) restoreBlock(block);
            const output = run.outputs.get(leaf);
            if (output) {
              run.outputs.delete(leaf);
              output.remove();
            }
          } finally {
            isMutatingDom = false;
          }
          roots.add(leaf);
        } else if (character) roots.add(el);
        else {
          for (const child of record.addedNodes) {
            if (child.nodeType === Node.ELEMENT_NODE) roots.add(child);
            else if (child.nodeType === Node.TEXT_NODE) roots.add(el);
          }
        }
      }
      if (!roots.size || observerTimer !== null) return;
      observerTimer = setTimeout(() => {
        observerTimer = null;
        if (pageRun !== run) return;
        const uniqueRoots = [...roots].filter((root) => {
          for (let parent = root.parentElement; parent; parent = parent.parentElement) {
            if (roots.has(parent)) return false;
          }
          return true;
        });
        roots.clear();
        scanPage(run, uniqueRoots);
      }, 200);
    });
    if (!document.body) return;
    domObserver.observe(document.body, { subtree: true, childList: true, characterData: true });
    lastKnownHref = location.href;
    routeWatchTimer = setInterval(() => {
      if (pageRun !== run || location.href === lastKnownHref) return;
      clearPageTranslation(false);
      startPageTranslation(activeTranslateMode);
    }, 400);
  }

  function handleSpaNavEvent() {
    if (!pageTranslateActive || !pageRun) return;
    if (location.href !== lastKnownHref) {
      clearPageTranslation(false);
      startPageTranslation(activeTranslateMode);
    }
  }
  window.addEventListener('popstate', handleSpaNavEvent);
  window.addEventListener('hashchange', handleSpaNavEvent);

  function startPageTranslation(mode = pageTranslateMode) {
    if (!document.body) return;
    activeTranslateMode = mode === 'bilingual' ? 'bilingual' : 'replace';
    pageTranslateActive = true;
    saveSessionState(true, activeTranslateMode);
    observerTimer = null;
    pageRun = {
      groups: new Map(), targets: new WeakMap(), outputs: new WeakMap(), lazy: new Map(),
      queue: [], running: 0, completed: 0, total: 0
    };
    scanPage(pageRun, [document.body], true);
    startDomObserver(pageRun);
  }

  function togglePageTranslation(modeOverride) {
    const desiredMode = modeOverride || pageTranslateMode;
    if (pageTranslateActive) {
      // If user explicitly switched mode while active, re-translate in new mode
      if (modeOverride && modeOverride !== activeTranslateMode) {
        clearPageTranslation();
        startPageTranslation(desiredMode);
      } else {
        clearPageTranslation();
      }
    } else {
      startPageTranslation(desiredMode);
    }
    return pageTranslateActive;
  }

  // Listen to messages from background & popup
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'translateSelectionFromMenu') {
      const sel = window.getSelection();
      selectionContext = getSelectionContext(sel, (request.text || sel?.toString() || '').trim());
      let rect = null;
      if (sel && sel.rangeCount > 0) {
        rect = sel.getRangeAt(0).getBoundingClientRect();
      }
      hideTrigger();
      openCardAndTranslate(request.text || (sel ? sel.toString() : ''), rect);
      sendResponse({ ok: true });
      return false;
    }

    if (request.action === 'togglePageTranslate') {
      const active = togglePageTranslation(request.mode);
      sendResponse({ ok: true, active, mode: activeTranslateMode });
      return false;
    }

    if (request.action === 'getPageTranslateState') {
      sendResponse({ active: pageTranslateActive, mode: activeTranslateMode });
      return false;
    }

    return false;
  });
})();
