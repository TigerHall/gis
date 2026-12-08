# 讲解视频 · 配乐与音画卡点规范

> 适用：帧语工坊产出的 HTML 讲解稿（`format: deck`），以及后续所有 OGV / ArcGIS Pro 系列。
> 真源：`blog/media/ep000/deck.html` 里的 `voice-data`（时间与文案）+ 本文件（配乐规则）。
> **配音是唯一时钟，音乐是跟随者**——不要把配音量化到节拍网格上，那会把解说拖成念稿。

---

## 1. 先纠正一个前提

`ep000` 已经有配音：`assets/voice.wav`（88 s 母轨）+ 18 段 `assets/voice/*.mp3`
（`msedge-tts` / `zh-CN-YunyangNeural`），并且有同源 `deck.srt`。
**缺的是 BGM 轨**，不是配音。所以要做的是「加一层并列混音」，不是补配音。

## 2. 当前实现（开箱可用，零版权风险）

`blog/media/ep000/assets/bgm.js` 用 Web Audio **代码合成** BGM，不依赖任何音频文件：

| 参数 | 值 | 说明 |
|---|---|---|
| `bpm` | 96 | 中速科普解说舒适区；一拍 0.625 s |
| `bed` | 0.52 | 句间 / 片头的铺底音量 |
| `duck` | 0.20 | 配音区间压到 20%，保证解说始终在前 |
| `FADE` | 0.18 s | ducking 渐变，避免"抽气感" |
| 段落重音 | `scenes[].start` | 低音 + 上扬 ping，与切镜同一帧 |
| 轻 tick | `cues[].start` | 与 `data-anim` 入场同刻 |
| 子段落重音 | 长段内每 3 句的 `cues[k].start` | 30 s 能力段的"呼吸"，不改画面不改配音 |
| 铺底和弦 | 每 8 拍换一次 | 五声音阶，末段裁到 `total`，不突然切断 |
| 能量曲线 | 由 `scenes[]` 归一化推导 | 片头渐入 → 能力段 build 峰值 → 路径回落 → 片尾收束 |

**1.2.0 三级增益链**（`tone → master → energyGain → userGain → 输出`）：
`master` 只跑 ducking 排程、`energyGain` 只跑能量包络、`userGain` 只吃音量滑块。
三者各跑各的 automation，绝不共用一条 GainNode——共用会让 `setValueAtTime`
互相覆盖，是"配音段 BGM 没压下去"这类 bug 的头号来源。

**审片接口**：`window.__fvBgm.timeline()` 返回全部卡点事件、`model(t)` 返回任意时刻的
ducking 与能量模型值、`state()` 返回真实 GainNode 读数（未启动 AudioContext 时回落模型值）。
审片按毫秒核偏差，不靠耳朵猜。

三条硬约束：① 用 `window.__fv.time` / `.ui().playing` 驱动，`AudioContext.suspend/resume` 跟随，不另起秒表；
② 卡点全部从 `voice-data` 推导，改台词音乐自动跟着改；③ 主题切换重建音色——
浅色用三角波 + 高八度 + 薄 pad，深色用正弦 + 低八度 + 厚 pad，**不换素材**。

## 3. 真实曲目选型（可选，可商用）

默认合成轨适合验证与内部审片。要正式发布、需要更饱满的编制时，把音频文件放进
`blog/media/ep000/assets/bgm/`，并在 `voice-data.bgm.src` 填相对路径即可，
同一套 ducking 与卡点包络照常生效。

以下都是**可商用且只需署名**的器乐曲（无人声，不压解说频段）。发布前请到原站复核当前授权条款。

| 曲目 | 作者 / 来源 | 授权 | 时长 / 速度 | 适合段落 | 署名（复制到简介） |
|---|---|---|---|---|---|
| Documentary Music – Connecting the Dots | Sascha Ende / ende.app | CC BY 4.0 | 3:07 / Moderate | 数据、系统、信息图、因果解释；全片铺底 | `Documentary Music - Connecting the Dots by Sascha Ende — ende.app License: CC BY 4.0 (ende.app/standard-license)` |
| Documentary Music – Signals in the Noise | Sascha Ende / ende.app | CC BY 4.0 | 3:45 / Moderate | 科学 / AI 主题；中频留白，voiceover friendly | `Documentary Music - Signals in the Noise by Sascha Ende — ende.app License: CC BY 4.0 (ende.app/standard-license)` |
| Escape Velocity | Scott Buckley / scottbuckley.com.au | CC BY 4.0 | 约 4:00+ | 官宣片头、能量上扬；自带 0:00/0:48/1:36/2:24/3:12 段落点 | `Escape Velocity by Scott Buckley — https://www.scottbuckley.com.au/ License: CC BY 4.0` |
| Shiny Tech | Kevin MacLeod / incompetech.com | CC BY 3.0 | — / 明快有力 | 产品能力快速展示段 | `Shiny Tech Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 3.0` |
| Pure Attitude | Kevin MacLeod / incompetech.com | CC BY 3.0 | 3:21 / 120 BPM | 节奏驱动的功能罗列段 | `Pure Attitude by Kevin MacLeod — CC BY 3.0` |
| Bensound「Corporate / Cinematic」系列 | bensound.com | 免费版需署名 | — | 企业介绍、科技宣传 | 按站点当页给出的署名文本 |

**选曲判据（三步）**：① 情绪匹配（求知 / 精密 / 向前，不要宏大史诗抢戏）；
② 中频留白——人声在 300 Hz–3 kHz，选 mallet / pluck / pad 类编制，避开密集主旋律；
③ 是否有可剪的段落点，能把片头、转场、片尾对齐到 `scenes[].start`。

**不要做的事**：不要为了"卡点"去裁剪单句配音内部节奏；不要叠两条有调性的曲子；
不要用来源不明的"无版权音乐"合辑（二次上传常被判侵权）。

## 4. 音画卡点规则（100 集通用）

### 4.1 能量曲线（按场景序号归一化推导，不硬编秒数）

`bgm.js` 的 `sceneEnergy(i)` 只依赖场景位置，换集数、换文案都不用改代码：

| 位置 | 能量 | 动效 | 说明 |
|---|---|---|---|
| 片头 `i=0` | 0 s 静 → 1.2 s 渐入到 0.55 | 品牌 pop + 标题 fade-up | 给 1 个段落重音，别铺满 |
| 能力段 `i=1…N-3` | `0.80 + 0.35·k` 逐步 build，峰值 1.15 | 高亮环逐句 pop / 卡片依次入场 | 长段每 3 句补一次子段落重音，避免 30 s 一平到底 |
| 路径 / 选择 `i=N-2` | 回落 0.85 | 两条路径 pop | 给观众"喘口气" |
| 片尾 `i=N-1` | 0.72 → 末句后 fade 到近静 | logo pop + 网址 fade-up | `tail` 内收干净，不循环到底突然切断 |

EP.000 实测：`t=0 → 0.0001`、`t=1.5 → 0.568`、`t=50 → 1.095`（峰值区）、
`t=80 → 0.756`（回落）、`t=87.9 → 0.009`（收束）。

### 4.2 对齐口径

- **段落重音** = `scenes[].start`（误差 0，同一份 JSON 推导）。
- **轻 tick** = `cues[].start`（与 `data-anim` 入场同刻）。
- **子段落重音** = 长段内 `k % 3 === 0` 的 `cues[k].start`，强度 0.24（低于段落重音 0.42）。
- **ducking 包络** = 每个 cue 的 `[start, end]`，配音段压到 `duck`，句间抬回 `bed`。
  排程起点由 `gainAt(from)` 模型值给定，每个 ramp 都显式 `setValueAtTime` 钉住渐变起点；
  **不许**用 `gainNode.gain.value` 当起点（多段之间会串位），也**不许**跳过落在当前时刻之前的起点
  （否则 seek 进句子中途时整句维持 `bed`，解说被音乐盖住）。
- **seek / 回退** = 引擎 `total` 由「末句 end + tail」重算；`bgm.js` 检测到时间跳变 > 0.5 s 会重建排程，卡点不错位。
- 同一时刻只允许 **1 个主导聚焦 + ≤1 个辅助指示**；音乐重音同理，一个段落只给一次。

### 4.3 黑白双主题下动效的对应

| 元素 | 深色 | 浅色 | 原因 |
|---|---|---|---|
| 场景底色 | `--fv-bg: #0A1620` | `#f7f9fc` | 令牌切换，不写死 `data-bg` |
| 主文字 | `#E9F0F3` | `#16211A`（16.9:1） | 白底要深字 |
| 品牌字 / 集号 | `#99CC99`（10.2:1） | `#3A743A`（5.6:1） | `#9c9` 在白底仅 1.8:1，禁止作文字 |
| 指向环 | 暖黄 `#FFB020` | 深绿 `#3A743A` + 白色 hairline + 加粗 | 暖黄在白底对比不足；深绿 1.6 px 压在浅地图上也会发虚 |
| 激活环光效 | 暖黄 glow / 深色 hairline | 深绿实描边 + 白托底 | 只换光效令牌，**不动时序 / 几何 / transform** |
| 标签底 | 深罩 `rgba(6,14,20,.88)` | 白罩 `rgba(255,255,255,.92)` | 压在截图上都读得清 |
| 玻璃卡片 | 蓝调发光边 | 白玻璃 + 柔光 | `dv.css` 已有两套，仅补根变量 |
| BGM 音色 | 正弦 / 低八度 / 厚 pad | 三角波 / 高八度 / 薄 pad | 视觉亮 → 听觉亮 |

**验收口径升级为 2 形态 × 2 主题 = 4 版**（`?format=h|v` × `?theme=dark|light`），
不是横竖两版。同一 `t` 截图深浅版元素 rect 偏移 ≤2 px；浅色指向环线宽 ≥2.5 px；
竖版环全部落在取景窗口内；标签不许塌成单字竖列（绝对定位 + `white-space:normal`
会让 shrink-to-fit 塌到一个汉字宽，已踩过）。

发布层补丁集中在 `blog/media/series/series-publish.css`（产线 `series.css` 一行不改）：
竖版取景实测只到 `fit` 的 x 0–34.1%，画外的环按像素重映射到可见区里**真实存在**的
界面元素，不许凭感觉挪。

## 5. 合规

1. 合成轨：本仓库代码生成，无第三方音频，无需署名。
2. 真实曲目：按上表署名文本写进视频简介或片尾；同时保留授权链接与下载日期。
3. 配音是 AI 合成：`voice-data.engine` 已记录，B 站 / 抖音需按平台要求标注「AI 生成」。
   `deck.html` 片尾已有常驻合规角标：`AI 语音合成 msedge-tts / zh-CN-YunyangNeural`、
   `Web Audio 程序化合成，无第三方素材`、以及指向本文件的授权规范链接。
   **角标属内容层，导出成片保留**；BGM 开关、控制条等审片控件在 `data-mode="export"` 下隐藏。
4. 声纹克隆需本人书面授权；本系列用的是 `msedge-tts` 系统音色，不涉及克隆。

## 6. 复制清单（做新一集时）

```text
1. 复制 media/ep000/ → media/epNNN/，保留 assets/ 相对结构
2. 换 deck.html 的文案 + voice-data，跑 tts.cjs 回写实测时间轴与 SRT
   ⚠️ 能力段控制在 8–15 s / ≤3 句旁白（官宣模板质量门 #1）
3. 按需改 voice-data.bgm 的 bpm / duck / bed / src；能量曲线与卡点自动跟着 scenes[] 走
4. 在 data/episodes.json 追加一条 format:"deck" 的记录（src 用相对链接）
5. 跑 node blog/tools/sync-media.cjs 同步产线 → 发布镜像（幂等；多集时按需扩展脚本）
6. 跑验收：verify-deck.cjs（黑白两版）+ verify-ep000-v2.cjs（音画门 / 4 版）
   + verify-bgm.cjs（混音）+ verify-blog.cjs（全站）+ verify-nav.cjs（顶栏）
7. 四版截图同 t 比对：audit-ep000.cjs 生成 audit-{h,v}-{dark,light}.png
```

## 7. EP.000 按 1.2.0 质量门复审结果

| 门 | 项 | 结果 |
|---|---|---|
| 1 | 节奏：全片 88 s ✓；能力段 8–15 s / ≤3 句 | **未达标**：s3 30.4 s / 6 句、s4 27.8 s / 6 句 |
| 2 | 每屏入场方式 ≤3 种 | 6 个场景全通过 |
| 3 | 卡点：段落重音 6/6、句 tick 18/18，偏差 **0 ms** | 通过；长段补 2 个子段落重音 |
| 4 | ducking | 修复两处包络 bug 后通过，cue 内实测 0.20 |
| 5 | 双主题 × 双形态 4 版 | 通过：横版偏移 0 px、竖版 2 px；浅色环加粗、竖版 6 环全部入画 |
| 6 | 音色对应 | 通过：切主题重建合成音色 |
| 7 | 合规 | 通过：片尾角标 + 授权规范入口 |

**门 1 为什么不改**：拆 s3/s4 需要重写脚本、重跑 18 段 TTS、重出母轨与 SRT，
并重排 6 个高亮环的 `data-at`（"累积点亮不回撤"会断）。用户未提供新文案，
本轮不擅自重录。已用**音乐分段**（每 3 句一次子段落重音）+ 能量 build/回落
给 30 s 长段做听感呼吸。下一集开工时直接按 ≤3 句拆段即可。
