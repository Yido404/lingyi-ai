const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek（官方，默认）', apiFormat: 'openai', baseUrl: 'https://api.deepseek.com',
    models: ['deepseek-chat', 'deepseek-reasoner'], consoleUrl: 'https://platform.deepseek.com/api_keys'
  },
  openai: {
    label: 'OpenAI（GPT）', apiFormat: 'openai', baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o'], consoleUrl: 'https://platform.openai.com/api-keys'
  },
  anthropic: {
    label: 'Anthropic Claude（原生协议）', apiFormat: 'anthropic', baseUrl: 'https://api.anthropic.com',
    models: ['claude-3-5-haiku-latest', 'claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest'],
    consoleUrl: 'https://console.anthropic.com/settings/keys'
  },
  gemini: {
    label: 'Google Gemini（原生协议）', apiFormat: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com',
    models: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'], consoleUrl: 'https://aistudio.google.com/apikey'
  },
  openrouter: {
    label: 'OpenRouter（多模型聚合）', apiFormat: 'openai', baseUrl: 'https://openrouter.ai/api/v1',
    models: ['google/gemini-2.5-flash', 'deepseek/deepseek-chat-v3-0324', 'anthropic/claude-3.5-haiku'],
    consoleUrl: 'https://openrouter.ai/settings/keys'
  },
  dashscope: {
    label: '阿里云百炼（通义千问）', apiFormat: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-plus', 'qwen-turbo', 'qwen-mt-turbo'], consoleUrl: 'https://bailian.console.aliyun.com/'
  },
  siliconflow: {
    label: '硅基流动（SiliconFlow）', apiFormat: 'openai', baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-7B-Instruct'], consoleUrl: 'https://cloud.siliconflow.cn/account/ak'
  },
  zhipu: {
    label: '智谱 AI（GLM）', apiFormat: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4-flash', 'glm-4-plus'], consoleUrl: 'https://open.bigmodel.cn/usercenter/apikeys'
  },
  moonshot: {
    label: '月之暗面（Kimi）', apiFormat: 'openai', baseUrl: 'https://api.moonshot.cn/v1',
    models: ['moonshot-v1-8k', 'kimi-k2-0711-preview'], consoleUrl: 'https://platform.moonshot.cn/console/api-keys'
  },
  groq: {
    label: 'Groq（极速推理）', apiFormat: 'openai', baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'], consoleUrl: 'https://console.groq.com/keys'
  },
  ollama: {
    label: 'Ollama（本地模型，无需 Key）', apiFormat: 'openai', baseUrl: 'http://localhost:11434/v1',
    models: ['qwen2.5:7b', 'gemma3:4b', 'llama3.2']
  },
  custom: { label: '自定义接口（支持任意中转）', apiFormat: 'openai', baseUrl: '', models: [] }
};

const DEFAULTS = {
  provider: 'deepseek',
  providerConfigs: {},
  apiFormat: 'openai',
  apiKey: '',
  baseUrl: PROVIDERS.deepseek.baseUrl,
  model: PROVIDERS.deepseek.models[0],
  targetLang: 'auto-zh',
  scenario: 'auto',
  style: 'natural',
  customPrompt: '',
  enableSelectionPopup: true,
  pageTranslateMode: 'replace',
  autoTranslatePage: false
};

const form = document.getElementById('settings-form');
const providerSelect = document.getElementById('provider');
const formatSelect = document.getElementById('api-format');
const apiKeyInput = document.getElementById('api-key');
const toggleKeyBtn = document.getElementById('toggle-key');
const baseUrlInput = document.getElementById('base-url');
const modelInput = document.getElementById('model');
const modelSuggestions = document.getElementById('model-suggestions');
const modelChips = document.getElementById('model-chips');
const targetLangSelect = document.getElementById('target-lang');
const scenarioSelect = document.getElementById('scenario');
const styleSelect = document.getElementById('style');
const customPromptWrap = document.getElementById('custom-prompt-wrap');
const customPromptInput = document.getElementById('custom-prompt');
const pageModeSelect = document.getElementById('page-mode');
const enableSelectionInput = document.getElementById('enable-selection');
const autoTranslatePageInput = document.getElementById('auto-translate-page');
const testBtn = document.getElementById('test-btn');
const feedbackEl = document.getElementById('feedback');
let activeProvider = DEFAULTS.provider;
let providerConfigs = {};

for (const [id, preset] of Object.entries(PROVIDERS)) {
  providerSelect.add(new Option(preset.label, id));
}

function readConfig() {
  return {
    apiKey: apiKeyInput.value.trim(), baseUrl: baseUrlInput.value.trim(),
    model: modelInput.value.trim(), apiFormat: formatSelect.value
  };
}

function updateKeyHint() {
  const preset = PROVIDERS[activeProvider];
  const local = isLocalEndpoint(baseUrlInput.value, activeProvider);
  const name = preset.label.split('（')[0];
  document.getElementById('key-label').textContent = `${name} API Key`;
  document.getElementById('key-required').hidden = local;
  apiKeyInput.required = !local;
  apiKeyInput.placeholder = local ? '可留空' : '输入 API Key';
  const hint = document.getElementById('key-hint');
  if (local) {
    hint.textContent = '本地模型无需密钥。如已启用认证，可在此填写。';
  } else if (preset.consoleUrl) {
    const link = document.createElement('a');
    link.href = preset.consoleUrl;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = `前往 ${name} 控制台获取 API Key`;
    hint.replaceChildren(link);
  } else {
    hint.textContent = '请填写接口服务商提供的 API Key，并确认协议格式正确。';
  }
}

function highlightModel() {
  for (const chip of modelChips.children) {
    chip.setAttribute('aria-pressed', String(chip.textContent === modelInput.value.trim()));
  }
}

function showProvider(id, config = providerConfigs[id] || {}) {
  const preset = PROVIDERS[id];
  activeProvider = providerSelect.value = id;
  formatSelect.value = config.apiFormat || preset.apiFormat;
  apiKeyInput.type = 'password';
  toggleKeyBtn.textContent = '显示';
  apiKeyInput.value = config.apiKey || '';
  baseUrlInput.value = config.baseUrl ?? preset.baseUrl;
  modelInput.value = config.model ?? preset.models[0] ?? '';
  modelSuggestions.replaceChildren();
  modelChips.replaceChildren();
  for (const model of preset.models) {
    modelSuggestions.append(new Option(model, model));
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.textContent = model;
    chip.addEventListener('click', () => {
      modelInput.value = model;
      highlightModel();
    });
    modelChips.append(chip);
  }
  highlightModel();
  updateKeyHint();
  feedbackEl.hidden = true;
}

providerSelect.addEventListener('change', () => {
  providerConfigs[activeProvider] = readConfig();
  showProvider(providerSelect.value);
});
baseUrlInput.addEventListener('input', updateKeyHint);
modelInput.addEventListener('input', highlightModel);

function showFeedback(message, type = 'success') {
  feedbackEl.textContent = message;
  feedbackEl.className = `feedback ${type}`;
  feedbackEl.hidden = false;
}

function updateCustomPromptVisibility() {
  customPromptWrap.hidden = styleSelect.value !== 'custom';
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const settings = { ...DEFAULTS, ...stored };

  providerConfigs = { ...settings.providerConfigs };
  const provider = Object.hasOwn(PROVIDERS, settings.provider) ? settings.provider : DEFAULTS.provider;
  showProvider(provider, { ...providerConfigs[provider], ...stored });
  targetLangSelect.value = settings.targetLang;
  scenarioSelect.value = settings.scenario || 'auto';
  styleSelect.value = settings.style;
  customPromptInput.value = settings.customPrompt;
  pageModeSelect.value = settings.pageTranslateMode || 'replace';
  enableSelectionInput.checked = Boolean(settings.enableSelectionPopup);
  autoTranslatePageInput.checked = Boolean(settings.autoTranslatePage);

  updateCustomPromptVisibility();
}

toggleKeyBtn.addEventListener('click', () => {
  const isPassword = apiKeyInput.type === 'password';
  apiKeyInput.type = isPassword ? 'text' : 'password';
  toggleKeyBtn.textContent = isPassword ? '隐藏' : '显示';
});

styleSelect.addEventListener('change', updateCustomPromptVisibility);

function validatedConfig() {
  const config = readConfig();
  config.baseUrl ||= PROVIDERS[activeProvider].baseUrl;
  if (!/^https?:\/\//i.test(config.baseUrl) || !URL.canParse(config.baseUrl)) {
    showFeedback('请填写有效的 HTTP 或 HTTPS 接口地址。', 'error');
    baseUrlInput.focus();
    return;
  }
  if (!config.apiKey && !isLocalEndpoint(config.baseUrl, activeProvider)) {
    showFeedback('尚未配置 API Key，请先在插件设置页填写。', 'error');
    apiKeyInput.focus();
    return;
  }
  if (!config.model) {
    showFeedback('请输入模型 ID。', 'error');
    modelInput.focus();
    return;
  }
  return config;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const config = validatedConfig();
  if (!config) return;
  providerConfigs[activeProvider] = config;
  const payload = {
    provider: activeProvider,
    providerConfigs,
    ...config,
    targetLang: targetLangSelect.value,
    scenario: scenarioSelect.value,
    style: styleSelect.value,
    customPrompt: customPromptInput.value.trim(),
    pageTranslateMode: pageModeSelect.value,
    enableSelectionPopup: enableSelectionInput.checked,
    autoTranslatePage: autoTranslatePageInput.checked
  };

  await chrome.storage.local.set(payload);
  showFeedback('设置已保存！现在可以在网页中使用 AI 翻译了。');
});

testBtn.addEventListener('click', async () => {
  const config = validatedConfig();
  if (!config) return;
  const provider = activeProvider;

  testBtn.disabled = true;
  testBtn.textContent = '正在测试...';
  const startTime = Date.now();

  try {
    const res = await chrome.runtime.sendMessage({
      action: 'testConnection',
      provider,
      ...config
    });
    if (provider !== activeProvider) return;
    const elapsed = Date.now() - startTime;

    if (res?.ok) {
      showFeedback(`连接成功！模型 ${config.model} 响应正常（耗时 ${elapsed} ms）。`);
    } else {
      showFeedback(res?.error || '连接失败，请检查 API Key 或网络。', 'error');
    }
  } catch (err) {
    showFeedback(`测试异常：${err?.message || '未知错误'}`, 'error');
  } finally {
    testBtn.disabled = false;
    testBtn.textContent = '测试 API 连接';
  }
});

loadSettings();
