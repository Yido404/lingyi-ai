# 灵译 AI（Chrome 多模型浏览器翻译插件）

基于 Chrome Extension Manifest V3 开发的零依赖、轻量高速多模型 AI 翻译扩展，原生兼容 **OpenAI 兼容接口**、**Anthropic Messages** 与 **Google Gemini** 三大协议，支持 DeepSeek、OpenAI、Claude、Gemini、OpenRouter、通义千问、硅基流动、智谱 GLM、Kimi、Groq、本地 Ollama 及任意自定义中转接口。

## 核心特性

- **多服务商与多协议原生兼容**：内置 12 个常用 AI 服务商预设，支持自由输入任意模型 ID 并自动记忆各服务商独立配置；搭配 Ollama 等本地接口可免 API Key 离线使用。
- **极速流式整页翻译**：支持「直接替换原文」与「双语对照」双模式，采用流式批量逐条上屏、视口优先、超长页面滚动懒加载与本地内存 + IndexedDB 双层持久化缓存，首屏快、二次访问零延迟。
- **行内标签保真整句翻译**：翻译包含链接、加粗、行内代码（`<code>`）的段落时整句重排语序，不破坏原有链接点击与代码格式，并支持一键无损还原原文。
- **划词流式翻译与语境消歧**：选中网页任意文本即刻浮现翻译按钮与可拖拽流式卡片，短词自动携带周边上下文消歧，支持 7 种情景模式与自定义风格提示词。
- **同页不掉翻译**：支持 SPA 路由切换追踪、防前端框架回写与单标签页刷新自动续翻，快捷键 `Alt + T` 一键开关。
- **隐私优先**：无后端服务器、无广告、无数据采集，所有密钥与译文缓存仅保存在本地浏览器中（详见 [隐私政策 / Privacy Policy](./PRIVACY.md)）。

## 安装步骤（Chrome / Edge）

1. 克隆或下载本仓库到本地：
   ```bash
   git clone https://github.com/Yido404/lingyi-ai.git
   ```
2. 打开浏览器地址栏，输入 `chrome://extensions/`（Edge 为 `edge://extensions/`）。
3. 打开右上角的 **开发者模式（Developer mode）**。
4. 点击左上角的 **加载已解压的扩展程序（Load unpacked）**，选择克隆下来的项目文件夹。
5. 点击扩展图标进入 **⚙ 设置**，选择 AI 服务商并填写 API Key（本地 Ollama 可留空），点击「测试 API 连接」确认通过后保存即可使用。
