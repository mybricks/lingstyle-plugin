# 安装 Lingstyle Claude Code 插件

需要 Node.js 18 或更高版本和 Claude Code。发布包包含 Skill 和运行网页所需的文件，无需在插件目录中安装依赖。

在 Claude Code 会话中依次运行：

```text
/plugin marketplace add mybricks/lingstyle-plugin
/plugin install lingstyle@lingstyle
```

使用 `/lingstyle:task-first` 或 `/lingstyle:code-review`；Skill 会运行自身目录内的 CLI 并提供浏览器地址。网页通过本地文件展示任务和审查结果，不需要 MCP 或 hooks。

如已有本地发布目录，也可将第一条命令中的仓库地址替换为发布目录的绝对路径。
