# 灵译 AI — 隐私政策（Privacy Policy）

> **最后更新日期**：2026-12-13  
> **适用产品**：灵译 AI（Chrome 浏览器扩展）

---

## 中文版

### 1. 我们不收集任何个人数据
**灵译 AI** 是一款纯本地运行的开源浏览器翻译扩展。开发者**不运营任何后端服务器**，不会收集、存储、出售或向任何第三方分析/广告平台传输您的个人身份信息、浏览历史或 API 密钥。

### 2. 数据在本地的存储方式
以下信息仅保存在您的浏览器本地存储中，随时可在扩展设置或浏览器清除数据时删除：
- **用户配置与 API 密钥**（`chrome.storage.local`）：包括您选择的 AI 服务商、协议格式、自定义接口地址（Base URL）、API Key、模型名称与翻译偏好。
- **本地译文缓存**（浏览器 `IndexedDB`）：仅用于缓存近期翻译结果以加快重复页面访问速度（自动过期清理）。
- **单标签页翻译状态**（`sessionStorage`）：仅用于同标签页刷新或 SPA 路由切换时保持翻译开启状态，关闭标签页后自动清除。

### 3. 翻译数据的传输说明
仅当您主动触发翻译（例如划词点击翻译、使用右键菜单、点击「翻译当前网页」、按快捷键 `Alt + T`，或主动开启「自动翻译新网页」）时，扩展才会将待翻译的网页文本片段及基本页面语境（域名、标题、简介、主标题）直接从您的浏览器发送至**您自行配置的 AI 接口地址**（例如 DeepSeek、OpenAI、Anthropic、Google Gemini、本地 Ollama 或您指定的自定义接口）。
- 您的 API 密钥仅作为鉴权请求头直接发送至您所选的 API 服务商。
- 待译文本的处理与保留规则受您所选用 AI 服务商自身的隐私政策约束；如使用本地模型（如 Ollama），所有数据均保留在您本机，不经过任何外部网络。

### 4. 权限说明
- `storage`：在本地保存您的 API 配置与翻译偏好。
- `contextMenus`：提供右键快捷翻译选中文本及整页翻译菜单。
- `activeTab`：在点击扩展图标或快捷键时获取当前标签页状态并触发翻译。
- `http://*/*` 与 `https://*/*`：用于在您访问的任意网页中注入翻译界面并向您配置的任意云端或本地 AI 接口发起翻译请求。

### 5. 联系我们
如对本隐私政策有任何疑问，请通过本仓库 Issues 或扩展商店页面的开发者支持邮箱联系我们。

---

## English Version

### 1. Zero Data Collection by the Developer
**灵译 AI (LingYi AI)** operates entirely locally within your browser. The developer operates **no backend servers** and does not collect, store, sell, or share your personal information, browsing history, or API keys with any analytics, advertising, or third-party tracking service.

### 2. Local Storage
All extension data is stored exclusively in your browser:
- **Settings & API Keys** (`chrome.storage.local`): Your selected AI provider, API protocol, custom Base URL, API key, model ID, and translation preferences.
- **Translation Cache** (`IndexedDB`): Temporarily caches translated text locally to speed up repeated visits (automatically expires and evicts old entries).
- **Tab Session State** (`sessionStorage`): Remembers whether page translation is active across reloads or SPA navigation in the same tab, and is cleared when the tab closes.

### 3. Data Transmission for Translation
Only when you trigger translation (via text selection, context menu, popup button, `Alt + T` shortcut, or when you explicitly enable auto-translation), the extension sends the text to be translated—along with minimal page context (hostname, title, heading, meta description)—directly from your browser to **the AI API endpoint you configured** (such as DeepSeek, OpenAI, Anthropic, Google Gemini, local Ollama, or a custom endpoint).
- Your API key is sent solely to your chosen API endpoint for authentication.
- External API providers process requests under their own privacy policies. When using a local model (e.g. Ollama on `localhost`), no data leaves your device.

### 4. Permissions
- `storage`: Stores your configuration and preferences locally.
- `contextMenus`: Adds right-click menu items to translate selected text or the current page.
- `activeTab`: Reads the active tab state and triggers translation when invoked via popup or keyboard shortcut.
- `http://*/*` and `https://*/*`: Required to translate webpages you visit and to connect to user-configured cloud or local AI API endpoints.

### 5. Contact
If you have questions about this Privacy Policy, please open an issue in this repository or contact the developer via the support email listed on the Chrome Web Store page.
