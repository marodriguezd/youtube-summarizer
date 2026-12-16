# YouTube Summarizer

用于转录并总结 YouTube 视频的 Telegram 机器人 + CLI。

**流程：** NoteGPT.io → youtube-transcript-api（回退）→ Gemini 3.5 Flash-Lite → Telegram

**语言：** [English](README.md) · [Español](README_ES.md) · [Deutsch](README_DE.md) · [Français](README_FR.md) · [Italiano](README_IT.md) · 中文

摘要默认以西班牙语写成。在 `.env` 中设置 `SUMMARY_LANGUAGE` 可选用 es、en、de、fr、it 或 zh（见[语言](#语言i18n)）。

## 环境要求

- Python 3.14+（解释器由 uv 提供）
- [uv](https://docs.astral.sh/uv/)：`uv sync` 会依据 `pyproject.toml` + `uv.lock` 安装解释器和依赖

## 安装

```bash
# 方式 A：Linux / macOS
./setup.sh

# 方式 B：手动（所有平台）
uv sync
cp .env.example .env
```

## 初始配置

```bash
# 终端界面（推荐，无额外依赖）
uv run python run.py setup --tui

# 图形窗口（tkinter）
uv run python run.py setup --gui

# 或手动编辑 .env
nano .env
```

配置向导会引导你设置：

- `GOOGLE_API_KEY`：[Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN`：[@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD`：[NoteGPT.io](https://notegpt.io)（可选）
- `ALLOWED_CHAT_IDS`：以逗号分隔的 Telegram 聊天 ID（可选，推荐）：设置后，机器人**只**回复这些聊天，别人无法消耗你的 Gemini/NoteGPT 配额。查看自己的 chat ID：先不设置此项启动机器人，给它发一条消息，再在日志中查找 `chat_id=`。

所有凭据都保存在本地 `.env` 文件中，权限为 `600`。

## 使用

### Telegram 机器人

```bash
# 前台运行（Ctrl+C 停止）
uv run python run.py bot

# 后台运行（跨平台）
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# 看门狗：机器人崩溃时自动重启
uv run python run.py forever
```

### CLI（转录 + 摘要）

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o summary.md
```

### 交互菜单

```bash
uv run python run.py
```

## App

同一套总结逻辑还以应用形式发布（`app/`）：一个 TypeScript 核心，配 Tauri 桌面外壳、Capacitor Android 外壳和一个 Web 版本。

- Web：[marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/)（凭据只留在浏览器会话中，不保存任何内容）
- 下载：APK 与桌面安装包在 [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases)（v0.1.0 为预发布版本）
- 构建与架构说明：[app/README.md](app/README.md)

在应用中，NoteGPT 是可选的：没有凭据时会直接走 YouTube 字幕回退，就像机器人在 NoteGPT 失败时那样。

### 截图

**桌面与网页**

![摘要视图](docs/screenshots/desktop-summarize.png)

![历史视图](docs/screenshots/desktop-history.png)

![设置视图](docs/screenshots/desktop-settings.png)

**Android**

![Android 上的摘要视图](docs/screenshots/mobile-summarize.png)

## 语言（i18n）

语言集合是**封闭的**：恰好为 **es、en、de、fr、it、zh**（简体中文）。两个相互独立的偏好：

- `SUMMARY_LANGUAGE`：摘要本身的语言（默认 `es`）。Python 侧（`src/summarizer.py` 中的 `LANGUAGE_NAMES`）和 TypeScript 核心提供的都是这个封闭集合。
- `UI_LANGUAGE`：机器人消息以及配置/CLI 界面的语言（默认 `es`），由 `src/i18n.py` 的目录机制解析，回退顺序为*语言 → en → es → 键名*。

六套目录都是**完整**的：es（源）、en、de、fr、it 和 zh，两侧皆然（`src/i18n.py` 中 135 个键，`app/ui/i18n.ts` 中 29 个 UI 键），并有对等性测试校验六种语言的键和占位符完全一致；回退只在键缺失时起作用。在应用（`app/`）中，一个语言偏好同时决定摘要语言和界面语言。

## 输出格式

总结提示词（`src/summarizer.py` 中的 `SUMMARIZER_PROMPT`）是固定契约，不是设置项：它在 Python 机器人和 TypeScript 核心中逐字节相同，若一侧改动而另一侧未改，护栏测试会失败。它要求 Gemini 生成 **1780 到 1980 个字符**的 Markdown 摘要（为 Discord 每条消息 2000 字符上限的 89–99%），包含要点部分、结论，以及返回视频的链接。

每个回答都会按该区间和必需部分进行校验。若回答未通过，机器人会把失败原因加入请求重试，最多 10 次（`MAX_SUMMARY_ATTEMPTS`）。若没有任何一次通过，它会交付最接近的一次，并附上可见提示说明摘要超出了目标区间，而不是什么都不交付。

要更改输出语言，请设置 `SUMMARY_LANGUAGE`。修改提示词本身属于产品变更：必须同时修改两套实现并重新生成共享的一致性夹具（`python3 app/tools/gen_fixtures.py`），否则护栏会（正确地）拒绝它。

## 隐私

- 视频 URL 会发送到 NoteGPT.io 获取转录（当回退生效时，则发送到 YouTube 的字幕接口）。
- 转录文本会发送到 Google 的 Gemini API 以生成摘要。
- 完成的摘要会发送到 Telegram（机器人），或留在应用中。
- 凭据保存在本地 `.env` 中（权限 `600`）。在应用中，两个密钥保存在系统钥匙串（桌面）或 Android Keystore 中；在 Web 版本中，它们只存在于浏览器会话中。

## 生产环境

### 部署建议

| 场景 | 命令 / 工具 |
|------|-------------|
| Docker | 以 `python run.py forever` 作为 entrypoint |
| systemd | 在服务中运行 `python run.py forever` |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + 每小时执行 `python run.py start` 的 cron |
| Windows（托盘） | `python run.py start` |
| Linux/macOS（CLI） | `./start.sh` |

### 看门狗（自动重启）

```bash
uv run python run.py forever
```

以看门狗方式启动机器人，崩溃时自动重启。
在前台运行。适合用作 Docker entrypoint 或 systemd 服务。

### 日志

```bash
# 查看最近的行
uv run python run.py logs

# 查看完整日志
cat logs/bot.log
```

日志写入 `logs/bot.log`。守护进程会在启动时自行轮转超过 5 MB 的日志，保留 3 份备份；无需配置外部 logrotate。

## 结构

```
src/
├── bot.py           Telegram 机器人（持续轮询）
├── transcriber.py   转录：NoteGPT + youtube-transcript-api
├── summarizer.py    使用 Gemini 3.5 Flash-Lite 生成摘要
├── pipeline.py      统一 CLI
├── config.py        配置管理（.env）
├── i18n.py          消息目录（es、en、de、fr、it、zh）
├── tui.py           终端配置向导
├── gui.py           图形配置向导（tkinter）
└── daemon.py        后台进程管理
run.py               统一入口
app/                 TypeScript 核心 + Tauri/Capacitor 外壳（见 app/README.md）
```

## 许可证

GPL-3.0-only：见 [LICENSE](LICENSE)。
