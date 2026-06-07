# Enzyme Immersive Translator

一个本地开发版 Chrome Extension MV3 插件。用户手动点击 popup 的“翻译当前页”后，插件会在普通外文网页中按视口懒加载可读文本，并把简体中文译文插入原文段落下方。

## 本地开发

```bash
npm install
npm run test
npm run typecheck
npm run build
```

常用命令：

- `npm run dev`：启动 Vite，用于调试 popup/options 的 React 页面。
- `npm run test`：运行 Vitest 测试。
- `npm run typecheck`：运行 TypeScript 类型检查。
- `npm run build`：构建 Chrome 可加载的 `dist/` 目录。

## 加载到 Chrome

1. 运行 `npm run build`。
2. 打开 Chrome 的 `chrome://extensions/`。
3. 打开右上角 Developer mode。
4. 点击 Load unpacked，选择本项目生成的 `dist/` 目录。
5. 固定扩展图标，方便打开 popup。

如果修改了 extension 源码，重新运行 `npm run build`，然后在 `chrome://extensions/` 里点击该扩展的 reload。

## 设置翻译服务

打开扩展 popup，点击“打开设置”，在 options 页面管理多个翻译配置。

options 页面内置以下供应商预设：

- `Kimi`：预填 `https://api.moonshot.ai/v1` 和 `kimi-k2.6`。
- `Kimi Code`：预填 `https://api.kimi.com/coding/v1` 和 `kimi-for-coding`。
- `Kimi CN`：预填 `https://api.moonshot.cn/v1` 和 `kimi-k2.6`。
- `GLM`：预填 `https://api.z.ai/api/paas/v4/` 和 `glm-4.6`。
- `OpenAI`：预填 `https://api.openai.com/v1` 和 `gpt-4.1-mini`。
- `DeepL Pro`：预填 `https://api.deepl.com/v2/translate`，不需要填写 `model`。
- `DeepL Free`：预填 `https://api-free.deepl.com/v2/translate`，不需要填写 `model`。
- `DeepLX`：预填 `http://127.0.0.1:1188/translate`，不需要填写 `model`，`apiKey` 可留空；如果 DeepLX 服务配置了 access token，则填入 `apiKey` 后会以 `Authorization: Bearer <token>` 发送。
- `Custom`：用于其它 OpenAI-compatible endpoint。

每个配置可以单独填写名称、备注、`baseURL`、`model` 和 `apiKey`。OpenAI-compatible 配置需要 `model`；DeepL 配置只需要名称、`baseURL` 和 `apiKey`；DeepLX 配置只需要名称和 `baseURL`。点击“测试连接”可以直接验证当前草稿配置，并显示实际请求 URL、HTTP 状态和 provider 返回内容。点击“保存并设为当前”后，Chrome 会请求对应 provider origin 的访问权限。API Key 只保存在本地浏览器扩展存储中。

popup 的“当前配置”下拉框可以快速切换已保存配置。options 页面也提供“清除缓存”。

## 使用方式

1. 打开普通外文网页，例如新闻、博客、文档或论坛帖子。
2. 页面右下角会自动出现状态胶囊。
3. 点击状态胶囊，选择“翻译当前页”。也可以点击扩展图标，在 popup 中点击“翻译当前页”。
4. 滚动到附近的段落会进入翻译队列。

popup 提供“暂停/继续”、“清除译文”和“重试失败”。页面内状态胶囊点击后可展开，支持暂停、隐藏/显示译文、重试失败和清除。

## v1 范围

- 目标语言固定为简体中文。
- 默认采用“原文段落下方插入译文”的双语版式。
- 翻译按视口附近懒加载，不会主动一次性翻完整个长页面。
- 段落译文会缓存到本地 `chrome.storage.local`，缓存 key 与页面 URL、源文本 hash、目标语言和当前 provider 配置相关。
- 跳过输入框、`textarea`、`select`、按钮、可编辑区域、密码字段、代码块、脚本样式内容、不可见内容、过短文本和纯数字/符号文本。
- v1 支持 OpenAI-compatible Chat Completions provider、DeepL Translate API 和 DeepLX。普通网页/文章页优先；不承诺 PDF、Google Docs 或复杂 Web App 的完整兼容。

## 验证说明

自动验证：

```bash
npm run test
npm run typecheck
npm run build
```

手动验证建议：

1. 按上方步骤加载 `dist/`。
2. 保存一个有效的 OpenAI-compatible provider 配置、DeepL 配置或 DeepLX 配置。
3. 如果保存了多个配置，在 popup 的“当前配置”下拉框切换一次。
4. 在英文文章页点击“翻译当前页”。
5. 确认中文译文插入在原文段落下方，滚动后新段落继续懒加载。
6. 点击“暂停/继续”、“隐藏译文/显示译文”、“清除译文”和“重试失败”，确认状态胶囊与 popup 状态同步。

当前 README 只记录本地验证流程；Chrome unpacked extension 的人工加载需要在浏览器中完成。
