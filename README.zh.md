<div align="center">

<img src="build/icon.png" width="96" alt="Cadencia 图标" />

# Cadencia

**用对话指挥 Claude 剪辑的桌面视频编辑器。**

真正的时间线、动态字幕、调色、变速曲线、人脸跟踪、多机位、系列视频，以及社区共享的剪辑风格。一切都在你自己的电脑上本地运行。

[![Release](https://img.shields.io/github/v/release/Brokenwatch24/cadencia?label=release&color=f2766a)](https://github.com/Brokenwatch24/cadencia/releases)
[![License: FSL-1.1-ALv2](https://img.shields.io/badge/license-FSL--1.1--ALv2-b48cf2)](LICENSE.md)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0c0b0e)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-7fd6a4)](CONTRIBUTING.md)

[English](README.md) · [Español](README.es.md) · **中文**

[安装](#安装) · [功能](#你可以做什么) · [社区风格](#社区风格) · [参与贡献](CONTRIBUTING.md)

<img src="docs/capturas/editor.png" alt="Cadencia 编辑器：竖屏短视频、字幕、B-roll 和 Claude 面板" />

</div>

---

## Cadencia 是什么？

Cadencia 是一款介于 CapCut（剪映国际版）和 DaVinci Resolve 之间的视频编辑器，不同之处在于：**你可以用日常语言让 Claude 帮你修改**。在时间线上选中一段，然后输入例如"让这段更有节奏感""加上卡拉 OK 风格的字幕"或"删掉静音部分"。Claude 会直接在你手动编辑的同一条时间线上修改。它做的改动会以紫色显示，直到你确认为止，也可以一键撤销。

- **本地且私密。** 你的视频不会离开你的电脑。语音转写、抠像和跟踪都在本机运行。
- **使用你的 Claude 订阅。** Cadencia 通过 [Claude Code](https://docs.claude.com/en/docs/claude-code/overview) 与 Claude 通信，无需 API 密钥。
- **完整的编辑器。** 剪切、修剪、关键帧、转场、蒙版、LUT、变速、多机位……不只是一个聊天框。
- **可分享的风格。** 把一个视频的"观感"（字体、字幕、调色、转场、缩放）保存为 `.estilo` 文件，并分享给社区。
- **支持多种语言。** 界面提供英语（默认）、西班牙语和中文，可在顶部栏切换。Claude 会用你选择的语言回复。

> 这是一个年轻的项目，仍在积极开发中。目前支持 **Windows**；macOS 和 Linux 已列入[路线图](#路线图)。

## 你可以做什么

| | |
|---|---|
| <img src="docs/capturas/texto.png" alt="通过文字稿剪辑视频" /> | **通过文字稿剪辑。** 语音会自动转写。在文字稿里删掉词语，视频就会被剪掉；一次性去除静音和口头禅。 |
| <img src="docs/capturas/color.png" alt="带色轮和曲线的调色面板" /> | **专业调色。** 预设风格（青橙、暖色、哑光……）、阴影/中间调/高光色轮、主曲线和 RGB 曲线、`.cube` LUT（D-Log M 等）以及绿幕或蓝幕抠像。预览和导出效果完全一致。 |
| <img src="docs/capturas/movimiento.png" alt="带变速曲线的运动面板" /> | **运动。** 可编辑曲线的变速（加速时声音不会变成"花栗鼠音"）、防抖、人脸跟踪（远处的人脸也可以）用于文字、贴纸和蒙版，以及按音频同步的多机位。 |
| <img src="docs/capturas/titulos.png" alt="动画标题模板和贴纸" /> | **标题和贴纸。** 动画模板（冲击、下三分之一字幕条、霓虹、打字机、倒计时、订阅……）、48 个持续运动的贴纸，以及 25 种以上内置字体。 |
| <img src="docs/capturas/efectos.png" alt="带蒙版的效果面板" /> | **效果和 AI 抠像。** 暗角、颗粒、锐化、黑白、柔边蒙版，无需绿幕即可去除或虚化背景（MediaPipe，在你的电脑上运行）。 |
| <img src="docs/capturas/series.png" alt="系列页面及其各集" /> | **系列。** 创建一个系列，设定它的视觉风格、指南（语气、结构、固定元素）和类型：**由 Claude 生成**（无需拍摄：动态背景、文字、信息图、生成的配音和音乐）或**使用你的素材**。之后只需写下新一集的主题，Claude 就会按照系列设定和上一集的结构把它制作出来。 |
| <img src="docs/capturas/opciones.png" alt="预览 Claude 生成的多个方案" /> | **多个方案可选。** 同一个修改可以要 1 到 4 个版本（"更有节奏感""换个背景"、整集视频……）。Claude 会分别准备每个版本，你用箭头逐个预览，选中喜欢的应用，其余的会被丢弃。 |
| <img src="docs/capturas/audio.png" alt="音频面板" /> | **音频。** 人声降噪、响度标准化、说话时音乐自动压低、踩点剪辑，连接你的 ElevenLabs 密钥后还能生成音乐、配音和音效。 |

<p align="center"><img src="docs/capturas/infografias.png" alt="动态信息图：卡片、计数器、列表和结尾" /></p>

**动态信息图：** 计数器、柱状图、列表、进度环、引用、图标卡片、对比和动态背景。可以在*标题*面板中插入，也可以让 Claude 来创建，并像普通文字一样编辑（字体、颜色、位置、动画）。

**用 Blender 做 3D：** 如果你安装了 [Blender](https://www.blender.org)（免费），Cadencia 会在后台调用它，把 3D 模型（`.glb`、`.gltf`、`.obj`、`.fbx`、`.stl`、`.usdz`、`.blend`……）和 3D 标题放进你的视频，背景透明，可以叠加在你的素材上。你可以在*生成 → 3D*中选择入场、运动和灯光，也可以直接让 Claude 来做："让这个模型在角落里旋转""用我的名字做一个镀铬 3D 标志"。Claude 还可以用 Python 为 Blender 编写完整的 3D 场景，或者渲染你的 `.blend` 文件。

**此外：**
- 支持 9:16、16:9、1:1 和 4:5 画幅，附带 TikTok、Reels 和 Shorts 安全区。
- 如果你有 NVIDIA 显卡，导出时使用 GPU 加速（NVENC）。
- 完整的历史记录，支持撤销和重做：你的每一处修改和 Claude 的每一处修改都有记录。

## 安装

### 1. 需要准备的软件

| 软件 | 用途 | 安装方式 |
|---|---|---|
| [Node.js](https://nodejs.org) 20 或更高版本 | 运行 Cadencia | `winget install OpenJS.NodeJS.LTS` |
| [Git](https://git-scm.com) | 下载和更新 Cadencia | `winget install Git.Git` |
| [FFmpeg](https://ffmpeg.org) | 处理视频和音频 | `winget install Gyan.FFmpeg` |
| [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) | 通过对话剪辑（使用你的 Claude 订阅） | `npm install -g @anthropic-ai/claude-code`，然后运行 `claude` 登录 |
| [Python](https://www.python.org) 3.10 – 3.12 *（可选）* | 本地语音转写、AI 抠像和跟踪 | `winget install Python.Python.3.12` |
| [Blender](https://www.blender.org) 4.2 或更高版本 *（可选）* | 3D 模型、3D 标题和 3D 场景 | `winget install BlenderFoundation.Blender`（Steam 版也可以） |

安装完成后，关闭并重新打开终端，让 Windows 能找到它们。

### 2. 下载并安装 Cadencia

```powershell
git clone https://github.com/Brokenwatch24/cadencia.git
cd cadencia
npm install
```

可选，但推荐：

```powershell
npm run setup:whisper   # 本地语音转写（字幕和通过文字稿剪辑）
npm run setup:fondo     # 抠像、人脸和人物跟踪
```

### 3. 打开应用

```powershell
npm run app
```

第一次启动时会构建界面，需要几秒钟。如果想像其他程序一样方便地打开：

```powershell
npm run acceso-directo   # 在桌面和开始菜单中创建"Cadencia"快捷方式
```

### 更新

Cadencia 会自动更新。每次打开时，它都会检查是否有[新版本](https://github.com/Brokenwatch24/cadencia/releases)，并询问你是否安装。同意后，它会下载更新、安装所需内容并重启。你也可以用 `git pull` 和 `npm install` 手动更新。

## 用 Claude 剪辑

在右侧面板里写下你想要的效果。如果先在时间线上选中一段范围或文字稿的一部分，Claude 只会处理那一部分。

> "删掉静音和口头禅" · "每行 3 个词的字幕，当前词高亮为黄色" · "他说'最重要的是'时缓慢推近" · "她讲到旅行时插入日落的 B-roll" · "让 🔥 表情跟随他的脸"

*发送*按钮旁的 **1 2 3 4** 选择器决定你要几个方案：选择多于一个时，Claude 会在项目副本中准备多个版本，你看过之后再决定应用哪一个。

Claude 使用和界面相同的工具来编辑，这些工具以 [MCP](https://modelcontextprotocol.io) 服务器的形式提供：`cut_ranges`、`add_text`、`add_graphic`、`render_3d_model`、`add_zoom`、`color_grade`、`speed_ramp`、`follow`、`multicam`、`apply_style` 等等。因此它做的一切都可以手动微调或撤销。

## 社区风格

<img src="docs/capturas/estilos.png" alt="带在线社区的风格面板" width="720" />

**风格**（`.estilo`）保存视频的外观：文字字体和颜色、字幕、调色、转场和缩放。**它绝不会包含你的视频或密钥。**

- **使用别人的风格：** *风格*面板 → *在线社区*。风格来自本仓库的 [`comunidad/estilos`](comunidad/estilos) 文件夹。可以整体应用或只应用部分，也可以保存到"我的风格"。
- **发布你的风格：** 在*风格*面板中点击*创建*保存项目的外观，然后点击地球按钮。GitHub 会打开并自动写好文件，你只需点击 *Propose changes*。审核通过后，所有人都能看到。
- **只分享给你的团队：** 连接一个共享文件夹（Google Drive、Dropbox、OneDrive 或网络文件夹）。

更多细节见 [comunidad/README.md](comunidad/README.md)（英文）。

## 键盘快捷键

| 快捷键 | 操作 | 快捷键 | 操作 |
|---|---|---|---|
| `空格` | 播放 / 暂停 | `Ctrl` `B` | 在播放头处分割 |
| `←` `→` | 上一帧 / 下一帧 | `Del` | 删除片段 |
| `Home` `End` | 跳到开头 / 结尾 | `Ctrl` `Z` / `Ctrl` `Y` | 撤销 / 重做 |
| `+` `-` | 放大 / 缩小时间线 | `Ctrl` `C` `X` `V` `D` | 复制、剪切、粘贴、创建副本 |
| `1` – `9` | 切换机位（多机位） | `Ctrl` `K` | 给 Claude 发消息 |
| `F11` | 全屏 | `F5` | 重新加载界面 |

## 技术构成

| 部分 | 技术 |
|---|---|
| 桌面应用 | Electron |
| 界面 | React + Vite + TypeScript（`src/`） |
| 预览和导出 | [Remotion](https://www.remotion.dev)（预览和渲染使用同一套代码） |
| 本地服务器 | Express + WebSocket（`server/`）：项目、素材、FFmpeg、导出以及与 Claude Code 的连接 |
| 项目模型 | 一个 JSON 文档，配合界面和 Claude 共用的纯函数操作（`shared/ops.ts`） |
| 本地 AI | faster-whisper（语音转写）和 MediaPipe（分割、人脸） |

开发者指南见 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。

## 路线图

- [ ] 一体化 `.exe` 安装程序（无需手动安装 Node、FFmpeg 或 Python）
- [ ] macOS 和 Linux
- [ ] 为较长的 4K 项目自动生成代理文件
- [ ] 物体跟踪（不只是人物）
- [ ] 带预览的在线风格库
- [x] 英语、西班牙语和中文界面
- [x] 系列、可预览的多方案和动态信息图
- [x] 用 Blender 制作 3D 模型、标题和场景
- [ ] 更多语言（葡萄牙语、法语……）：[如何翻译](CONTRIBUTING.md#translating-the-ui)

想参与其中某一项？请查看[未关闭的 issue](https://github.com/Brokenwatch24/cadencia/issues)。

## 参与贡献

任何帮助都很有价值：报告错误、提出想法、发布风格、改进文档或提交代码。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）和[行为准则](CODE_OF_CONDUCT.md)。欢迎用中文提交 issue 和参与讨论。

## 许可证

Cadencia 使用 **[Functional Source License 1.1（FSL-1.1-ALv2）](LICENSE.md)**：

- ✅ 你可以免费使用，包括用于商业视频制作和公司内部工作。
- ✅ 你可以阅读、修改和分享代码，并贡献改进。
- ❌ 你不能用它来构建或销售与 Cadencia 竞争的产品或服务。
- 🔓 每个版本在发布两年后都会转为 **Apache 2.0**（完全开放）。

Cadencia 使用了 **[Remotion](https://www.remotion.dev)**，它有自己的许可证：个人和不超过 3 人的公司可免费使用，更大的组织需要购买 [Remotion 公司许可证](https://www.remotion.dev/license)。

Cadencia 是一个独立项目，与 Anthropic 或文中提到的任何品牌均无关联。"Claude" 是 Anthropic 的商标。

> 本文为英文 [README](README.md) 的翻译；如有出入，以英文版为准。
