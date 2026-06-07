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

打开扩展 popup，点击“打开设置”，在 options 页面填写：

- `baseURL`：OpenAI-compatible API 根路径，例如 `https://api.openai.com/v1`。
- `model`：模型名，例如 `gpt-4.1-mini`。
- `apiKey`：你的 provider API Key。

点击“保存设置”后，Chrome 会请求对应 provider origin 的访问权限。API Key 只保存在本地浏览器扩展存储中。options 页面也提供“清除缓存”。

## 使用方式

1. 打开普通外文网页，例如新闻、博客、文档或论坛帖子。
2. 点击扩展图标。
3. 点击“翻译当前页”。
4. 页面右下角会出现状态胶囊，滚动到附近的段落会进入翻译队列。

popup 提供“暂停/继续”、“清除译文”和“重试失败”。页面内状态胶囊点击后可展开，支持暂停、隐藏/显示译文、重试失败和清除。

## v1 范围

- 目标语言固定为简体中文。
- 默认采用“原文段落下方插入译文”的双语版式。
- 翻译按视口附近懒加载，不会主动一次性翻完整个长页面。
- 段落译文会缓存到本地 `chrome.storage.local`，缓存 key 与页面 URL、源文本 hash、目标语言和 model 相关。
- 跳过输入框、`textarea`、`select`、按钮、可编辑区域、密码字段、代码块、脚本样式内容、不可见内容、过短文本和纯数字/符号文本。
- v1 优先支持普通网页/文章页；不承诺 PDF、Google Docs 或复杂 Web App 的完整兼容。

## 验证说明

自动验证：

```bash
npm run test
npm run typecheck
npm run build
```

手动验证建议：

1. 按上方步骤加载 `dist/`。
2. 保存一个有效的 OpenAI-compatible provider 配置。
3. 在英文文章页点击“翻译当前页”。
4. 确认中文译文插入在原文段落下方，滚动后新段落继续懒加载。
5. 点击“暂停/继续”、“隐藏译文/显示译文”、“清除译文”和“重试失败”，确认状态胶囊与 popup 状态同步。

当前 README 只记录本地验证流程；Chrome unpacked extension 的人工加载需要在浏览器中完成。
