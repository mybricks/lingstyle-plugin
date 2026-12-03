# Lingstyle

Lingstyle 为 Claude Code 和 Codex 分别提供 task-first 和 code-review Skill，通过本地网页展示项目任务和审查结果。

两个插件分别放在 `plugins/claude/` 和 `plugins/codex/`，各自包含 Skill 和运行文件，可以分别调整产物。

仓库根目录的 `.claude-plugin/` 和 `.codex-plugin/` 分别包含对应插件的清单；两个 marketplace 分别加载各自的 Skill 目录。

- [Claude Code 安装说明](CLAUDE.INSTALL.md)
- [Codex 安装说明](CODEX.INSTALL.md)

## Claude Code

在 Claude Code 会话中依次运行：

```text
/plugin marketplace add mybricks/lingstyle-plugin
/plugin install lingstyle@lingstyle
```

详见 [Claude Code 安装说明](CLAUDE.INSTALL.md)。

## Codex

```sh
codex plugin marketplace add mybricks/lingstyle-plugin
codex plugin add lingstyle@lingstyle
```

详见 [Codex 安装说明](CODEX.INSTALL.md)。
