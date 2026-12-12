const openOptionsBtn = document.getElementById('open-options');
const goConfigBtn = document.getElementById('go-config-btn');
const keyWarning = document.getElementById('key-warning');
const modelTag = document.getElementById('model-tag');
const targetLangSelect = document.getElementById('target-lang');
const pageModeSelect = document.getElementById('page-mode');
const scenarioSelect = document.getElementById('scenario');
const pageTranslateBtn = document.getElementById('page-translate-btn');
const statusTip = document.getElementById('status-tip');

function openSettings() {
  chrome.runtime.openOptionsPage();
}

openOptionsBtn.addEventListener('click', openSettings);
goConfigBtn.addEventListener('click', openSettings);

async function init() {
  const settings = await chrome.storage.local.get([
    'provider',
    'apiFormat',
    'baseUrl',
    'apiKey',
    'model',
    'targetLang',
    'scenario',
    'pageTranslateMode'
  ]);
  keyWarning.hidden = Boolean(settings.apiKey?.trim()) || isLocalEndpoint(settings.baseUrl, settings.provider);
  modelTag.textContent = settings.model || 'deepseek-chat';
  modelTag.title = `${settings.provider || 'deepseek'} · ${settings.apiFormat || 'openai'} · ${modelTag.textContent}`;
  if (settings.targetLang) {
    targetLangSelect.value = settings.targetLang;
  }
  if (settings.scenario) {
    scenarioSelect.value = settings.scenario;
  }
  if (settings.pageTranslateMode) {
    pageModeSelect.value = settings.pageTranslateMode;
  }

  updatePageBtn(false);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
      const res = await chrome.tabs.sendMessage(tab.id, { action: 'getPageTranslateState' });
      updatePageBtn(Boolean(res?.active));
    } else {
      pageTranslateBtn.disabled = true;
      pageTranslateBtn.textContent = '当前页面不支持网页翻译';
    }
  } catch {
    // Content script not available on this tab
  }
}

function updatePageBtn(active) {
  if (active) {
    pageTranslateBtn.classList.add('active');
    pageTranslateBtn.textContent = '还原当前网页原文';
  } else {
    pageTranslateBtn.classList.remove('active');
    pageTranslateBtn.textContent =
      pageModeSelect.value === 'bilingual' ? '双语对照翻译当前网页' : '直接翻译当前网页';
  }
}

targetLangSelect.addEventListener('change', () => {
  chrome.storage.local.set({ targetLang: targetLangSelect.value });
});

scenarioSelect.addEventListener('change', () => {
  chrome.storage.local.set({ scenario: scenarioSelect.value });
});

pageModeSelect.addEventListener('change', () => {
  chrome.storage.local.set({ pageTranslateMode: pageModeSelect.value });
  if (!pageTranslateBtn.classList.contains('active')) {
    updatePageBtn(false);
  }
});

pageTranslateBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const res = await chrome.tabs.sendMessage(tab.id, {
      action: 'togglePageTranslate',
      mode: pageModeSelect.value
    });
    statusTip.classList.remove('error');
    updatePageBtn(Boolean(res?.active));
  } catch {
    statusTip.classList.add('error');
    statusTip.textContent = '当前页面无法注入翻译（请刷新网页后重试）';
  }
});

init();
