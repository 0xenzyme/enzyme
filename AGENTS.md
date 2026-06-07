# Global Codex Instructions

## Project Overview

- 本项目是 `Enzyme Immersive Translator`，一个 Chrome Extension Manifest V3 沉浸式网页双语翻译插件。
- popup/options 使用 React + TypeScript + Vite。
- background/content script 使用 TypeScript，通过 `scripts/build-extension.mjs` 额外打包为 extension 可加载的单文件。
- 构建产物在 `dist/`，不要提交 `dist/`、`node_modules/`、`.superpowers/` 或 `.env*`。

## Commands

- 安装依赖：`npm install`
- 运行测试：`npm run test`
- 类型检查：`npm run typecheck`
- 构建扩展：`npm run build`
- 本地加载：在 Chrome `chrome://extensions/` 中 Load unpacked，选择 `dist/`

## Engineering Rules

- 修改完成前至少运行与改动相关的测试；发布“已完成”前运行 `npm run test`、`npm run typecheck`、`npm run build`。
- API Key 只能保存在本地扩展存储中，不要写入源码、测试快照、README 示例之外的真实配置或 git 历史。
- content script 必须保持隐私边界：跳过输入框、`textarea`、`select`、密码字段、可编辑区域、代码块、脚本样式内容、隐藏内容、过短文本和纯数字/符号文本。
- 插件权限应保持收敛；优先使用 `activeTab`、`scripting`、`storage` 和运行时申请的 provider host permission。

## Superpowers 中文文档规则

- 使用 `superpowers:brainstorming` 写 `docs/superpowers/specs/*.md` 时，默认用中文撰写 spec；使用 `superpowers:writing-plans` 写 `docs/superpowers/plans/*.md` 时，默认用中文撰写 implementation plan。
- 如果用户明确要求英文或其他语言，按用户指定语言输出；否则在中文对话和未指定语言时使用中文。
- 文件名继续使用 ASCII 英文 slug，例如 `YYYY-MM-DD-<topic>-design.md` 和 `YYYY-MM-DD-<feature-name>.md`。
- 文档正文、章节标题、步骤描述、review gate、handoff 话术都应翻译成中文，不要照抄英文模板文本。
- 保留代码、命令、路径、类名、函数名、包名、skill 名称、API 名称、模型名、缩写术语和 Git commit message 的原始英文形式。
- 旧的英文 spec/plan 不需要迁移；本规则只约束之后新生成或重写的 Superpowers 文档。
- `writing-plans` 的结构标签使用中文：`目标`、`架构`、`技术栈`、`任务`、`文件`、`新建`、`修改`、`测试`、`步骤`、`运行`、`预期`、`提交`。
