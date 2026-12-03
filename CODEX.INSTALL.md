# 安装 Lingstyle Codex 插件

需要 Node.js 18 或更高版本。发布包包含 Skill 和运行网页所需的文件。

```sh
codex plugin marketplace add mybricks/lingstyle-plugin
codex plugin add lingstyle@lingstyle
codex plugin list
```

在项目中使用 task-first 或 code-review Skill；Skill 会运行自身目录内的 CLI 并提供浏览器地址。网页通过本地文件展示任务和审查结果，不需要 MCP 或 hooks。

如果之前安装了旧的 `lingstyle-git` marketplace，它与新的 `lingstyle` 是两个注册项；更新配置时请留意避免同时启用重复的插件。
