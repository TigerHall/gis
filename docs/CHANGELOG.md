# 更新记录

## 2026-12-22 — v3.9.8：移除旧静态 PBDB 图层与 26 MB gz 数据

- `assets/geo-config.js` 删除隐藏旧图层 `{ name:'古生物学 PBDB', file:'PBDB.geojson', hidden:true }`，并删除 `assets/geojson/PBDB.geojson.gz`（26 MB）；PBDB 数据统一由「古生物 → 古生物采集点 (PBDB)」动态 API 图层提供。
- 同步 `about.html`、`README.md`、`docs/static-vector-help.md` 清单；`service-worker.js` `CACHE_NAME` `v3.9.7 → v3.9.8`（避免旧缓存仍引用已删文件）。

## 2026-12-22 — v3.9.7：修复 PBDB 弹窗「📋 详情」按钮取不到属性

- `assets/pbdb-api-layer.js`：`render()` 给每个 `circleMarker` 挂标准 `m.feature = f`；全局 popup「📋 详情」按钮从 `popup._source.feature` 读取属性、借 `_featureCache` 反查图层，点位态可正常打开 17 字段要素详情面板（聚合态亦显示聚合属性）。
- `service-worker.js`：`CACHE_NAME` `v3.9.6 → v3.9.7`。

## 2026-12-22 — v3.9.6：PBDB 古生物采集点接入 PostGIS 动态 API 图层

> 后端 `https://api.dupal.cn/api/pbdb/collections`（230,985 条，PostGIS 3.4）已上线；前端不再加载整份 GeoJSON，改为按当前视野 + 缩放级别实时请求。API 地址仅出现在 `assets/geo-config.js` 一处。

### 起因 / 为什么要改

- PBDB 全量数据约 293 MB，静态预载不现实；后端提供只读 GeoJSON API（`bbox`/`zoom`/`limit`，`zoom<6` 自动网格聚合，`zoom≥6` 返回单点），前端需要一套配置驱动的按需图层适配器。

### 实现

- 新增 `assets/pbdb-api-layer.js`（`PBDBApiLayer`，无构建依赖）：`L.canvas()` 渲染；聚合点半径 `max(5,min(28,3+log10(count+1)*7))`、`color:#0b5`、`fillOpacity:0.25`，点位半径 4、`color:#f04`、`fillOpacity:0.7`；250ms 防抖 + `AbortController` + 8s 超时 + `lastKey` 去重（失败清空允许重试）；429 提示「请求过于频繁」并冷却 60s；渲染异常与网络失败分离，失败保留旧图层；弹窗按字段表渲染、空值不显示、所有值 HTML 转义（历史 `lithology_1` 带引号）。
- `assets/geo-config.js` ③ 段新增「古生物」组与 `{ name:'古生物采集点 (PBDB)', apiType:'pbdb', api:'https://api.dupal.cn/api/pbdb/collections', ... }`；全站 API 地址唯一真源。
- `assets/geojsonloader.js` 新增 `apiLayerMap` / `apiConfigMap`，按 `apiType` 分流生命周期：`loadGeoJSONLayer` → `enable()`、`removeGeoJSONLayer` → `disable()`（含中断在途请求）、`applyLayerOpacity` / `reloadLayerWithNewMode` → `setOpacity()` / `setStyle()`、`downloadLayerGeoJson` → 按当前视野 `zoom≥6&cluster=0&limit=20000` 导出 `PBDB_YYYYMMDD.geojson`（`meta.truncated` 提示仅导出前 N 条）。点位模式写入 `featureCache[checkboxId]` 供 `feature-panel` 使用；视野数据不写 IDB 搜索索引，聚合态清缓存。设置弹窗在 `zoom<6` 禁用字段着色/字段筛选并提示放大到 6 级以上。
- `index.html` 在 `geojsonloader.js` 前引入适配器；`service-worker.js` 预缓存新脚本、显式跳过 `/api/pbdb/`、`CACHE_NAME` `v3.9.5 → v3.9.6`；`assets/geojsonloader.css` 新增 `.pbdb-popup` 窄屏样式。

### 关键坑

| 问题 | 根因 | 修法 |
|---|---|---|
| API 回调报 `fireLoadedCallback is not defined` | 该函数原本嵌套在 `loadGeoJSONLayer` 函数体内 | 提升到 `waitForMap` 作用域 |
| 字段分色点了无效 | `GeoUtils.getFieldColorPalette` 只读已填充的调色板，动态图层从未生成过 | 改用 `GeoUtils.getFeatureColorByField(p, field, idx)` 自动生成 |

### 验证

Edge + Playwright 本地实测 21 项主验收 + 3 项补充全部通过：z=3 全球 207 个绿色聚合点（`limit=1500`）；z=5 中国 231 个聚合点；连续 8 次移动合并为 1 个请求、最大在途 1；z=7 中国 1164 个红色点位并注册进 `featureCache`；弹窗字段齐全、`lithology_1` 引号转义为 `&quot;`；透明度 0.85→0.5 后聚合/点位 `fillOpacity` 同步为 0.125/0.35；z<6 字段着色禁用并提示、z≥6 选 `environment` 分色生效；下载 `PBDB_20261222.geojson`（1164 features）；取消勾选后 0 新请求；断网失败提示 + 恢复后重试成功；429 冷却 60s 期间仅 1 次请求；跨 180°/世界副本 bbox 直接交 API；快速拖动缩放 20 次无重复图层；390px 窄屏 popup 宽 198px；刷新后按现有逻辑恢复勾选；SW 缓存中无 `/api/pbdb/` 条目。

### 变更文件

- `assets/pbdb-api-layer.js`（新增）
- `assets/geo-config.js`
- `assets/geojsonloader.js`
- `assets/geojsonloader.css`
- `index.html`
- `service-worker.js`（`CACHE_NAME` v3.9.5 → v3.9.6）
- `docs/static-vector-help.md`
- `docs/CHANGELOG.md`

---

## 2026-10-27 — v3.9.3：语音输入 + 输入框重做（浮层）；出图点大小/聚类对齐屏幕；出图模板

> 改 `assets/ai-chat.js` / `assets/ai-chat.css` / `assets/map-export.js` / `assets/map-export-ui.js` / `assets/map-export.css`。

### 一、AI 输入框：一个框说完（照 DeepSeek）

| 项目 | 改前 | 改后 |
|---|---|---|
| 结构 | 「思考 / 联网」在输入框**上面**独立一行，textarea 自己一圈边框 | **一个圆角框**：上文字区、下工具条 |
| 工具条 | 无（开关在框外） | 左：🧠 思考 · 🌐 联网 · 🎤 语音（可横滑，绝不换行）；右：↑ 发送 |
| 发送键 | 文字按钮「发送」挂在文字右侧，窄屏会换行 | 圆形图标键，钉在框内右下 |
| 自动增高 | 上限 120px，删字不回落 | 40→148px，**先归零再量**（删字正常回落）；窄屏上限 104px |
| 位置 | 占一条独立横带，上方一条分割线 | **浮层**（`position:absolute`）压在对话上方，**不画分割线**；顶部渐变淡出 |
| 描边 | 输入框外一圈 `--c-border` | 静止态**不画框线**（`--c-bg-alt` 底色 + 投影表达浮起）；focus / 录音才出现彩色描边 |
| 最后一条消息 | 天然不被挡 | 由 `ResizeObserver` 把浮层高度写成消息区 `padding-bottom`（+10px 间隙），输入框长高时同步长 |

- 三个开关都是 `aria-pressed` 胶囊（不是原生 checkbox）：这么矮的一行里原生勾选框会把文字挤成两行。
- 浮层模式下**消息区必须自己让位**：`_syncComposerPad()` 用 `ResizeObserver` 观察浮层高度，
  实测桌面 104px→留白 114px、输入 7 行后浮层 212px→留白 222px，最后一条始终完整（gap 10px）；
  窄屏同理（浮层 100→164px，留白跟到 174px）。
- 窄屏上限改由 **CSS `max-height`** 决定（媒体查询 104px），JS 读 `getComputedStyle().maxHeight`：
  写死 148 会导致「内容超了但不显示滚动条」，用户看着字被切掉却滚不动。
- 窄屏（≤420px）自动收成图标，保证三个胶囊 + 发送键挤得下。

### 二、语音输入（两个入口，都可用）

| 入口 | 语义 |
|---|---|
| 点 🎤 | **开关**：点一下开始，一直录到再点一下 |
| 按住输入框 ~0.4s | **按住说话**：松手即停（触屏不绑 —— 长按文本框会弹原生选择菜单抢手势） |

- 边识别边写进输入框（`interimResults`），松手只留终稿；松手太快还没定稿时**保留最后一段临时结果**，
  不让「说到一半的话消失」。
- 录音态三处同步：框变红 + 左上角「正在聆听」徽标 + 🎤 高亮；发送 / 关面板会先取消识别
  （否则异步收尾会把刚发出去的话写回输入框）。
- 错误说人话：`network`（Chrome 走 Google 云端，国内常失败）提示换 Edge；`not-allowed` 提示去地址栏授权。
- 浏览器不支持时 🎤 置灰并在 `title` 里说明（Safari 旧版 / Firefox 没有 SpeechRecognition）。

### 三、内置 Key 作废

- 原来明文写在 `ai-chat.js` 里的 `sk-…` 已泄露并失效，**已删空**（`DEFAULT_API_KEY = ""`）。
- 没 Key 时：本地直通（矢量搜索 / 地名表 / 天地图）照旧可用；要调模型的请求直接拦下，
  在对话里给出「去哪生成 Key」的链接 + 打开 Key 行。
- 错误码翻成人话：401「Key 无效或已失效」、402「余额不足」、429「请求太频繁」。

### 四、矢量属性分析：前端算统计，只给模型摘要

新增两个工具（`describe_layer` / `query_features`）：

| 工具 | 给模型什么 | 不给什么 |
|---|---|---|
| `describe_layer` | 要素数、几何类型、外包框、**每个字段** 的类型 / 缺失率 / 唯一值数 / 数值 min-max-均值-中位数-标准差 / 分类字段 Top 值 | 原始要素行 |
| `query_features` | 按条件取 **≤5 行**（可指定字段、值截断 60 字） | 整层属性 |

- 字段类型自动判定：数值（允许千分位）/ 日期（`2024-03`、`2024年3月`）/ 分类（唯一值 ≤24 或占比 ≤5%）/ 文本。
- 方差用**总体方差**并在结果里注明；中位数用 ≤4000 抽样。
- 超过 6 万行等距抽样，结果里写明「统计基于多少行」，避免把抽样均值当全量真值。
- 提示词同步改了：分析属性先 `describe_layer`，**不许**要求用户贴数据。

### 五、出图：点要素大小 / 聚类与屏幕对齐（真 Bug）

根因有三条，都会让「出图的点和看到的不一样」：

| 根因 | 表现 | 修法 |
|---|---|---|
| 只认 `<svg>` / `<img>` 子节点 | `.station-dot` 圆点匹配不上 → 掉进「半径 3px 红点」兜底（屏幕 20px） | 新增 `dot` 语义：量 dot 的尺寸/填充/描边，照屏幕画 |
| 只按 `L.Marker` 图层对象收集 | 藏在 `WorldCopyGroup` / `markerClusterGroup` 里的点一个都收不到 | 改成**直接扫 markerPane 的真实 DOM**，屏幕有什么就描什么 |
| Canvas 点层自己套一套规则 | 图标被 stretch 成 `iconSize²`；无图标时画 `iconSize/2` 圆（屏幕是半径 8）；**永不聚类** | 直接复用屏幕算好的绘制单元 `layer._lastClusters`，半径/描边/计数文字逐项照抄 |

验收（1261×841 视野、两份点图层同框）：出图与屏幕的红三角/聚合气泡**位置、尺寸、计数逐个一致**；
`report.frame` 与 `map.getBounds()` 差 < 0.01°（构图不变量仍成立）。

### 六、出图模板与图面样式

「模板」只描述**图面语言**，不锁死任何参数，套完仍可逐项微调（改完标记为「自定义」）：

| 模板 | 指北针 | 图例 | 格网 | 图框 | 附带 |
|---|---|---|---|---|---|
| 论文 `paper` | 双环黑白指针 | 白底细框 | 实线 | 双线（外粗内细） | 四边经纬度标注 |
| 报告 `report` | 罗盘玫瑰 | 色条式 | 虚线 | 单线 | 左+下标注 |
| 汇报 `slide` | 细箭头 | 无底 | 不画线 | 无图框 | 适合截图进 PPT |
| 野外 `field` | 十字准星 | 无底 | 点线 | 单线 | 强调位置感 |

- 4 个样式轴都可单独指定：`northArrowStyle`(classic/compact/compass/cross)、
  `legendStyle`(card/plain/swatch)、`graticuleStyle`(solid/dashed/dotted/none)、`frameStyle`(double/single)。
- 新增一种样式 = 往 `STYLE_ENUM` 加取值 + 在对应 `draw*` 加一个分支，**不为某个模板写单独代码**。
- 出图面板新增「模板」分区（4 个按钮 + 4 个下拉 + 一句当前状态）；AI 出图工具也支持
  `template` 与四个 `*Style` 参数。

## 2026-10-20 — v3.9.1：投点支持「点集转线 / 转面」；手机端 AI 面板收窄 + 点地图自动收起

> 改 `assets/pointdrop.js` / `assets/pointdrop.css` / `assets/ai-chat.js` / `assets/ai-chat.css`。

### 一、手机端 AI 面板：不再占掉 72% 高度，点地图就让位

| 项目 | 改前 | 改后 |
|---|---|---|
| 面板高度（≤520px 宽） | `72vh` 固定 | `clamp(240px, 56dvh, 430px)`，390×780 实测占屏 **55%** |
| 中等宽度（520~760px） | 沿用 `min(620px, 78vh)` | `min(520px, 62vh)` |
| 头 / 输入区 / 气泡内边距 | 桌面一档到底 | 窄屏各收紧一档，把高度还给消息区 |
| 点地图 | 面板纹丝不动 | **窄屏自动收起**（宽屏不变，桌面边看答案边点图是正常用法） |

- 高度用 `dvh`（动态视口）并保留 `vh` 兜底：地址栏收起/展开时不会露白或溢出。
- 「点地图收起」走 `close({keepRequest:true})`：**不中断在途请求**。
  用户点地图往往就是想看地图上的结果，答案继续流式写进消息区，重新打开即可看到。
- 判定条件：`(max-width: 760px), (max-height: 520px)`；监听在首次 `open()` 与启动时各绑一次，
  地图实例被重建（2D/3D 切换）后会自动重绑。

### 二、点集 → 线 / 面（投点编辑器新增折叠区）

一次只生成 **一个** 图层，图层里可以有多条线 / 多个面：

| 控件 | 作用 |
|---|---|
| **分组**（多选） | 区分「哪些点连成同一条线 / 同一个面」——按所选字段的**组合值**分区；不选 = 全部点合成一条 |
| **排序** | 组内点的先后顺序；首项「`# 表格行序`」= 直接按表格里的行序，也可选任意字段 |
| **降序** | 排序方向 |
| **闭合线** | 首尾相接（仅转线有效；面本身必须闭合，自动补首点） |
| **➡ 转线 / △ 转面** | 线需 ≥2 点、面需 ≥3 点，点数不足的分组会被跳过并在提示里报数量 |

- 属性：分组字段原样带出 + `Name`（用分组值当标签，图层列表/弹窗才有意义）+ `点数`，
  线另加 `长度_km`、面另加 `面积_km²`（球面公式，与测量工具的 `calculatePolygonArea` 同源）。
- 排序用 `localeCompare(..., {numeric:true})`：`A2 < A10`，纯数字字段按数值比。

### 三、顺手修掉一个真 Bug：粘贴框二次解析会清空字段名

`onPasteInput` 解析完会把提示文字**回写进同一个 textarea**，而它挂在 `input` 事件上 ——
用户接着在框里敲一个字，就会拿这段提示文字再解析一遍：数据行解析不出（长度不足被跳过），
但 `pointDropCols` 已在前面被重新赋值成 `[]` → **数据还在、字段（列）全没了**，
列值也跟着丢（转线转面时表现为「分组看着选了字段、结果全归到一组」）。

修法：先把数据行切出来，**确认 `rawRows.length > 0` 再动 `pointDropCols`**；
没有数据行就直接 `return`，保持原状。

## 2026-10-18 — v3.9.0：出图经纬网按像素自动选间隔（不再落到 1°）

> 只改 `assets/map-export.js`。

### 一、症状：网格线密成一片、刻度像梳齿、标注跳着走

- 一张 100° 宽的图里画出 **101 条经线**、51 条纬线，图框刻度挤成一排；
- 图外标注是 **61°E / 69°E / 77°E** 这种「每 8° 一个」的跳号，纬度是 20/26/32/38/43/48。
- 根因：间隔原来照搬 `Leaflet.Graticule.js` 的 `zoomInterval` 表，而**表是按整数 zoom 分档的**
  （`{start:4,end:4,interval:10}` …）。本项目开了 `zoomSnap:0`（无级缩放），zoom 常是 `4.3`
  这种小数 → **每一档都命中不了** → 落到兜底的 `1`。标注跳号则是 1° 的格子太密，
  `minGap` 兜底把它们一格隔一格地丢掉了。

### 二、修法：按「像素密度」反挑整齐度数，三处共用

`pickGraticuleIntervals(o, VW, VH, ptPx)` 一次算好，`drawGraticule`（网格线）、
`drawFrame`（图框刻度 + 图框外标注）共用同一个值 —— 线、刻度、标注必然对齐。

| 项目 | 规则 |
|---|---|
| 候选梯子 | `0.1 0.2 0.5 1 2 2.5 5 10 15 20 30 45 60 90 180` |
| 经度阈值 | 相邻标注 ≥ **4.0 字宽**（8pt 字要容下「180°E」约 2.5 字宽） |
| 纬度阈值 | 相邻标注 ≥ **2.2 字高**；像素/度取**最靠赤道那条边**（墨卡托那里最挤） |
| 两轴统一 | 两轴度数相差 ≤ 1 档**且都能排下 ≥ 3 条线**时用同一个（格网才像「网」） |

于是间隔随纸面大小/dpi/视野自适应，且**与 dpi 无关**（阈值按 pt 折算）：

| 视野 | 纸面 | 结果 |
|---|---|---|
| 全球 | 2008×1248 @300dpi | 30° / 30°（12 条经线） |
| 东亚 | 同上 | 10° / 10° |
| 东经 120° 附近 | 同上 | 2° / 2° |
| 舟山一带 | 同上 | 0.2° / 0.2° |
| 竖版 1200×1800 | 120mm | 10° / 10° |
| 长条 3000×700 | 240mm | 15° / 10°（短边保 4 条纬线，不强行统一） |
| 缩略预览 322×200 | 170mm | 15° / 15°，字不重叠 |

### 三、顺手修掉的两处

- **次刻度**：半格 < 16px 时不再画（以前间隔密时会退化成梳齿）。
- **缩略预览左右标注被裁**：`PAD` 现在同时受「3.2 个标注字宽」约束（`fs` 有 9px 下限，
  小图时按 pt 算的留白会小于字宽），322px 预览里「15°N」不再只剩「5°N」。
- `report.graticuleIntervalDeg` 从数字改成 `{ lng, lat }`；`report.frameTicks` 增加
  `intervalLng / intervalLat / dropped`（`dropped` 正常恒为 0，可作为回归断言）。

## 2026-10-18 — v3.8.0：「安装到桌面」进入操作选项 + 安装状态与开关同源 + 没装就每次提醒

> 改 `pwa-install.js` / `app.js` / `main.css` / `ai-chat.js` / `service-worker.js`。

### 一、「操作 → 安装到桌面」开关（与「鼠标坐标」等开关同一套机制）

| 状态 | 开关 | 徽标 | 拨动它 |
|---|---|---|---|
| 未安装 | 关 | `未安装`（灰） | 发起安装：有 `beforeinstallprompt` 走浏览器原生弹窗；没有则弹出图文步骤并**回弹到关**（不假装装好了） |
| 已安装 | 开 | `已安装`（绿） | 禁用（浏览器没有卸载 PWA 的接口），想卸载请用浏览器菜单 |

- 真值**不是存储**，而是 `OGVInstall.isInstalled()`（standalone / `appinstalled` / 历史标记 / `getInstalledRelatedApps()`）。
  存储里的 `dupal_toggle_pwaInstall` 只是镜像，供排查。
- 装好那一刻开关自己变开：`pwa-install.js` 用 `onChange` 广播状态，面板订阅后重算 —— 不轮询。
- AI 的 `list_options` / `set_option` 也能读能拨；读名字时会剔除「未安装」这类状态文字，模型看到的是「安装到桌面」。
- 「不再提示」只关**自动弹窗**，不影响这里的手动安装。

### 二、没装就每次进入都提醒

- 去掉「14 天冷却 / 最多 3 次」：现在只要没装就每次进入提醒一次（实测 6.0~6.3s），
  分享深链进来 2.5s。
- 「以后再说」/ ✕ / Esc 改成**只压本次页面加载**（内存标记，刷新即失效）——
  下次进来照旧提醒。彻底清静请点「不再提示」（永久）。
- 从后台切回前台仍保留 10 分钟间隔，避免切来切去反复弹。

### 三、顺手修掉两个会连带整片开关失灵的偶发崩溃

- `legendToggle`：图例插件没加载时 `L.control.legend` 不存在 → `enable()` 抛错；
  而 `initToggle` 的恢复循环是**串行**的，一抛后面所有开关都不初始化。已加前置判断并回退开关。
- `geomenToggle.disable`：插件没加载时 `map.pm` 不存在 → `map.pm.removeControls()` 抛错，同上。已加判空。

## 2026-10-17 — v3.7.0：AI 双开关 + 历史对话（IDB）+ 论文级图廓 + PWA「不再提示」

> 新增 `assets/ogv-chatstore.js`（历史会话 IDB）；
> 改 `ai-chat.js` / `ai-chat.css` / `map-export.js` / `map-export-ui.js` / `map-export.css` /
> `pwa-install.js` / `geo-utils.js` / `index.html` / `service-worker.js`。

### 一、AI 输入框下方两颗开关（对齐 DeepSeek 官网的交互）

| 开关 | 关（默认） | 开 |
|---|---|---|
| 🧠 深度思考 | `thinking:{type:"disabled"}`，响应快 | `thinking:{type:"enabled"}`，模型先推理再动手（慢几秒） |
| 🌐 联网搜索 | 工具集里**剔除** `web_search`/`web_fetch`，「定位失败自动联网」也不发生 | 两个联网工具可用；`locate` 第四级兜底生效 |

- 状态存 `ogv_ai_web_search` / `ogv_ai_thinking`（`"true"`/`"false"`），跨标签页一致。
- ⚠️ 踩坑：`OGVStorage.getBool` 只把字符串 `"true"` 当真。第一版写 `"1"`，
  表现是「点了开关、`open()` 一读存储就被重置成关」——开关看着点了却没生效。
- 思考模式开启时官方要求每轮回传 `reasoning_content`：`_askModel` 里是
  `messages.push(msg)`（整条 assistant 消息入栈），链路天然成立。已用真 API 验证
  （开思考 + 工具调用 4.5s 完成，无 400）。

### 二、历史对话：写入 IndexedDB，左侧抽屉可查看

- 新增 `assets/ogv-chatstore.js`（`window.OGVChatStore`）：`sessions` 表，
  keyPath `id`，索引 `updatedAt`；`list/get/put/patch/del/clear` 全部返回 Promise 且**永不 reject**
  （打不开 IDB 的隐私模式自动降级到 localStorage，调用方无感）。
- 面板头部 `☰` 打开抽屉：`＋ 开启新对话` + 按 `置顶 / 今天 / 昨天 / 7 天内 / 更早` 分组，
  每项 hover 出现 `📌 置顶` / `🗑 删除`。
- 标题取首条用户消息前 28 字；每次 `_msgs` 变动 400ms 防抖落盘，
  关闭面板 / `pagehide` / 切后台时立刻 flush（最后一句不会丢在防抖窗口里）。
- 旧版单会话（`ogv_ai_sessions`）首次加载自动迁成一条 IDB 记录后删键。

### 三、出图：论文级图框、刻度、图外经纬度（本轮最大改动）

之前的装饰是「压在图上的一层 UI」：没有图框、经纬度用白底胶囊压在边缘、
字号按屏幕像素算（170mm@300dpi 的图上图例正文只有 12px ≈ 1mm 高，印出来看不清）。

| 项 | 之前 | 现在 |
|---|---|---|
| 图框 | 无 | 外粗内细双线框，四边向内刻度（主刻度对齐经纬线、次刻度在半格） |
| 经纬度 | 白底胶囊压在图上 | 写在**图框外**，Times 衬线 8pt，可选 四边 / 左+下 / 不标 |
| 图注编号 | 无 | `(a)` 之类，11pt，图例自动下移避让 |
| 指北针 | 实心红三角 + 圆底 + 无衬线 N（像 App 图标） | 细双环 + 半黑半白指针 + 衬线 N |
| 比例尺 | 圆角白卡 + 无衬线数字 | 直角条 + 三个向上刻度 + 数字分列 0/中/末，单位外置 |
| 图例 | 圆角卡片 + 无衬线 | 直角细边 + 标题分隔线 + 符号列严格对齐，衬线字（中文落宋体） |

- **字号改用「印刷单位」**：`ptPx = 有效dpi / 72`（有效 dpi = 画布像素 ÷ 纸面英寸）。
  这条让预览缩略图与大图**严格等比**，也让 1200dpi 出的图在纸上是正常的 8pt 字。
  ⚠️ 用声明 dpi 会炸：预览是「同样纸面、更少像素」（170mm → 322px = 48dpi），
  按 300dpi 算，8pt 的字在缩略图上占 10% 宽（实测图例盖满半张图）。
- **图廓留白按 pt 算**（`8pt × 3.6`）：留白要容得下最长的纬度标注「25°N」。
  第一版按「纸宽 2.6%」算，300dpi 下 `25°N` 被纸边裁成 `5°N`。
- 内容区（`VW×VH`）与纸面（`W×H`）分离：`zoom` 反算、`shiftX/Y`、`scaleFactor`、`frame`
  全部改用 `VW/VH`，绘制前 `translate(PAD,PAD)` + `clip` 到内容区。
  验收锚点仍是 `report.frame ≈ map.getBounds()`（实测横向差 0.015°）。
- ⚠️ 踩坑：纬度标注循环用 `y - lastY < minGap` 判间距，而纬度是**从南往北**遍历（y 递减）
  → 除第一个外全部被判「太密」跳过，症状是「只标了一个纬度」。已改 `Math.abs`。

### 四、PWA 安装提醒：没装就一直提醒，但可以永久关掉

- 去掉「最多弹 3 次」，改成**硬状态判断**：没装就每次进入提醒一次；
  从后台切回前台（间隔 > 10 分钟）补一次。
- 新增「**不再提示**」：`neverAsk=true`，**永久不弹**（连设置里的手动唤起也不弹）。
  「以后再说」仍是 14 天冷却。
- 已装判定三重：`display-mode: standalone` / `appinstalled` 事件 / `matchMedia` 变化监听。

### 五、「测试中」标记

出图面板与 AI 面板标题后各加一枚黄色 `测试中` 徽标（浅色 5.3:1 / 深色 5:1）。

### 六、回归数据（Playwright，真 Key）

| 项 | 结果 |
|---|---|
| `OGVChatStore.kind` | `idb` |
| 本地直通「舟山」→ 历史 | 1 条会话、2 条消息、分组「今天」✓；新建后空态、切回恢复 ✓ |
| 思考开关 → 请求体 | `thinking:{type:"enabled"}`；关时 `disabled` ✓ |
| 联网开关 → 工具集 | 开：含 `web_search/web_fetch`；关：不含 ✓ |
| 真 API（开思考 + 开图层） | 4.5s 完成，无 400，`errors: []` |
| 论文级出图（2008×1248 @300dpi） | 图框 13×7 刻度、图例 ✓、822 要素、15 标签、35/35 瓦片、`warnings: []` |
| `report.frame` vs `map.getBounds()` | west 89.502 / east 154.498 vs 89.517 / 154.512（差 0.015°） |
| PWA | 三键齐全；点「不再提示」→ `neverAsk:true`，再唤起不弹 ✓ |

## 2026-10-17 — v3.6.0：接入 DeepSeek 联网搜索（本地查不到就上网）+ 模型校正为 V4.1-Flash

> 新增 `assets/ogv-websearch.js`（DeepSeek Search / Fetch 封装）；
> 改 `ai-chat.js` / `ai-chat.css` / `geojsonloader.js` / `main.css` / `index.html` / `service-worker.js`。

### 一、四级兜底：本地查不到，就联网

问「某个地方在哪」和问「某个东西是什么」，从来不是一件事。以前只有前三级：

| 级 | 来源 | 能给什么 | 回答不了什么 |
|---|---|---|---|
| ① | 站点矢量 | 高亮要素 + 属性弹窗 | 只有本站收录的板块/洋中脊/站位 |
| ② | 内置地名表 | 常用海区，离线可用 | curated 之外一律没有 |
| ③ | 天地图地名 | 行政区 / POI + 坐标 | 只回答「在哪」，不回答「为什么」「多少」 |
| **④ 新** | **DeepSeek 网页搜索** | **标题 / 链接 / 摘要 / 站点 / 日期 / 权威性** | **没有坐标** |

- 第 ④ 级只在**前三级全空**或**模型判断这是知识题**时出现。
- 它故意返回 `ok:false` + `web[]`，并在提示里写死「图上没有这个名字，不许说已定位」——
  联网搜索给不了坐标，如果让它 `ok:true`，模型十有八九会顺口说「已定位到 X」，而地图根本没动。
- 回答里的来源渲染成可点链接：`[站点名](url)` → 带下划线的绿色锚点（新窗口打开）。

### 二、AI 助手新增两个工具

| 工具 | 作用 |
|---|---|
| `web_search(query, count?)` | 联网搜索，支持 `site:` / `-site:` / `"精确短语"` / `lang:zh` / `after:2025` 等语法 |
| `web_fetch(url)` | 抓单页正文（Markdown）。摘要不够、要具体数值/原文时才用，正文超 12000 字截断 |

配套的省钱闸：内存 LRU 40 条 + 同一 query 在途合并；只把 `summary`（~700 字）喂给模型；
计费按**成功请求次数**（5 元 / 1000 次，失败与空结果不计），每账号 5 QPS。

### 三、顺带修掉一个答非所问

「马里亚纳海沟最大深度是多少」——里面有地名。旧逻辑把整句丢给天地图，POI 一命中就
回一句「已定位到马里亚纳海沟」，问题本身没答。现在加了**提问意图拦截**：
带「多少 / 什么 / 怎么 / 哪里 / ？…」的句子直接交给模型（它可以先定位再联网，两件事一起办）。

### 四、搜索框也接上了第四级

搜索无结果时，空态从两颗按钮变三颗，新增 **「🌐 让 AI 联网查「…」」**（独占一行、绿色描边）。
点它 → 收起搜索下拉 → 打开 AI 面板 → 填入原查询 → 直接发送。不点就不会产生任何搜索费用。

### 五、模型校正

| 项 | 旧 | 新 |
|---|---|---|
| model | `deepseek-chat`（上一代命名） | **`deepseek-flash` = DeepSeek-V4.1-Flash-1017** |
| 思考模式 | 未声明（V4 默认开启） | 显式 `thinking:{"type":"disabled"}` |
| 覆盖方式 | 改代码 | `window.OGV_AI_MODEL`（如换 `deepseek-v4-pro`） |

关思考的两个理由：① 地图操作靠工具不靠长思考，开了纯变慢；② 官方规定带 `tools` 的请求
**每一轮都必须回传 `reasoning_content`**，漏传直接 400 —— 关掉之后这条陷阱不会触发。

### 六、实测

| 场景 | 结果 |
|---|---|
| `OGVWeb.search("马里亚纳海沟 最大深度")` | 4 条结果（科普中国等），约 1.3s |
| `_locate("热液喷口黑烟囱形成机制")` | `ok:false` + `web:5`，提示「图上没有这个名字」 |
| `web_fetch(.../guides/search/)` | 6402 字正文；同一 query 再搜 `cached:true` |
| 端到端「洋中脊热液喷口形成机制」 | 8.0s，回答含 3 条真实来源（中科院 / 科普中国 / JGR） |
| 端到端「马里亚纳海沟最大深度」 | 10935 m ± 6 m（NOAA 修正值），5 条来源 |
| 控制台 | `errors: []` |

---

## 2026-10-17 — v3.5.0：出图预览实时跟随 + 出图分辨率（300/1200/自定义）+ AI 悬浮球与地名兜底 + PWA 安装提醒

> 改 `map-export-ui.js` / `map-export.css` / `ai-chat.js` / `ai-chat.css` / `app.js` /
> `geojsonloader.js` / `index.html` / `service-worker.js`；
> 新增 `assets/ogv-geocode.js`（天地图地名检索 / 逆编码）、`assets/pwa-install.js`（安装提醒）。

### 一、出图预览实时跟随（原来是死的）

| 以前 | 现在 |
|---|---|
| 只有「改参数」才重渲染预览 | 拖地图 / 缩放大 / 换底图 / 开关覆盖层 / 开关矢量图层，预览**自己变** |

接的四个源（都带防抖 + **静默**，不盖「渲染中」遮罩，拖图时不闪）：

- `moveend` / `zoomend` —— 构图变了
- `baselayerchange` / `overlayadd` / `overlayremove` —— 底图与覆盖层
- `layeradd` / `layerremove` —— **矢量图层懒加载完成那一刻**。只挂 checkbox 的
  `change` 没用：勾选只是开始下载 gzip，`addLayer` 时数据才真的画上去，
  否则预览抓到的还是空图层
- 面板里 checkbox 的 `change`（捕获阶段，`<details>` 里的也抓得到）

### 二、出图分辨率

| 项 | 旧 | 新 |
|---|---|---|
| 默认 dpi | 150（打印发虚） | **300**（论文/印刷底线） |
| 档位 | 96 / 150 / 300 / 600 | 96 / 150 / 300 / 600 / **1200** |
| 自定义 | 无 | 数字输入框，30~2400 任意值 |
| 像素上限 | 宽高**分别** `min(6000)` | 单边 16384 + 面积 160M，**等比**缩放 |

`min(6000)` 那版有个隐蔽 bug：宽高被压成**不同比例**（图会变形），而且 1200dpi
一律被静默削到 6000px 宽 —— 等于设了没用。现在超限时按同一个 `s` 等比压，
并在提示行写明「已按浏览器画布上限压到 W×H（实际约 N dpi）」。
A4 横版 1200dpi = 14031×9921（139M px）正好塞得下。

旧存档里的 `dpi:150` 会一次性迁到 300（`_v` 版本标记，只迁「没自己调过」的）。

### 三、AI 助手：悬浮球 + 快捷键 + 更多工具

| 项 | 做法 |
|---|---|
| 入口 | 新增右下角**悬浮球**（`L.Control`，自动排在图层控件上方），「地图设置 → AI 悬浮球」可关 |
| 快捷键 | **Ctrl / ⌘ + K** 唤起并聚焦输入框（Ctrl+E 出图、Ctrl+F 搜索已占用） |
| 地名定位 | 新增 `locate`：**站点矢量 → 内置地名表 → 天地图** 三级兜底，并直接跳过去 |
| 地名检索 | `geocode`（列候选不跳转）、`reverse_geocode`（经纬度→地名/行政区） |
| 改设置 | `list_options` / `set_option`：读 `#toggleBody` 的 22 个开关，走真实 `change` 事件（持久化 + 副作用 + 快捷区同步都发生） |
| 调视野 | `zoom_map`（原地放大/缩小） |
| 上下文 | 每轮请求把「当前地图状态」（中心/zoom/经度跨度/底图/已开图层）拼到最后一条用户消息后，模型不用先花一轮 `get_map_state` |

`search_features` 的 0 命中提示也改了：从「先 toggle_layer 再搜」改成「直接用 locate」——
因为站点矢量只覆盖领域数据（板块/洋中脊/站位），地名大多要靠天地图。

### 四、地名查询：矢量没有就自动查天地图

- 新增 `assets/ogv-geocode.js`：`OGVGeo.search / reverse / ready`，全站唯一出口，
  带 LRU 缓存（同一个「南海」会被搜索框、AI、出图反复问）。
- **搜索框**：本地矢量 0 命中时**自动**接天地图（520ms 防抖），标题写
  「矢量数据无匹配 · 以下为天地图地名」；原来的「搜索地名」按钮保留作重试。
- AI 输入框同理：0 命中 → 自动查地名 → 单条直接飞过去，多条列候选卡片（点击定位），
  一条都没找到才交给模型。

⚠️ 两个坑记在这里：
1. **`mapBound` 必须钳在 [-180,-90,180,90]** —— 地图在世界副本态下 `getBounds()`
   会给出 west=-190 / east=380，天地图直接 400，一条都不返回；
2. 天地图这个 key 是「浏览器端」权限类型，**服务端 curl 一定会报 301012**，
   联调只能用浏览器。

### 五、首次进入提醒安装 PWA

`assets/pwa-install.js`：默认 6s 后弹；**分享深链进来（`#focus/`、`?search=` 等）2.5s 就弹**
——这类访客最值得引导「装到桌面下次一点就开」。

- 已装（standalone / `appinstalled`）→ 永不打扰
- 点「以后再说」→ 静默 14 天，且最多主动弹 3 次
- 有 `beforeinstallprompt` → 一键真安装；iOS / 不支持的环境 → 给「分享 → 添加到主屏幕」步骤，不假装能一键装
- 出图 / AI 面板开着时自动延后，不抢右下角

### 六、回归

| 项 | 结果 |
|---|---|
| 预览跟随开关图层（火山） | 2.0s 后画面变化 ✓ |
| 预览跟随视野 | ✓ |
| 1200dpi 提示 | `2008×1194`（300）→ `8031×4775`（1200）✓ |
| 自定义 450dpi | `3012×1791` ✓ |
| `locate("舟山")`（矢量里没有） | `by:"tianditu"`，落到 29.9882,122.2032 ✓ |
| `reverse_geocode(30,122.1)` | 「浙江省舟山市定海区…」✓ |
| `set_option("显示标签")` | 开关真的翻转 ✓ |
| Ctrl+K | 面板打开且焦点在输入框 ✓ |
| PWA 提醒 / 关闭 | 弹出、写入 `dismissedAt` ✓ |
| 控制台错误 | 0 ✓ |


## 2026-10-17 — v3.4.3：出图「只剩要素、没有底图」根因修复 + AI 助手联网出图闭环

> 改 `assets/map-export.js` / `assets/map-export-ui.js` / `assets/ai-chat.js`。
> 起因：用户出图（欧亚构造图）出现「上方一条横贯紫色平板 + 没有底图」。
> 排查结论：**平板带是世界副本 + 极冠环的正常投影**（已由构图护栏 + 警告收口），
> **没有底图是真 bug**，见下。

### 一、ETOPO / ETOPO_2022 出图整幅空白（报成功、实际一张没画）

| 环节 | 旧代码 | 后果 |
|---|---|---|
| 求纬度像素 | `latToY(clampLat(b.getNorth().lat), …)` | `getNorth()` 返回**数字**不是 LatLng，`.lat` = `undefined` → `NaN` |
| 画图 | `ctx.drawImage(im, x, NaN, w, h)` | **静默什么都不画**（canvas 不报错） |
| 上报 | `return {ok:1, fail:0, total:1}` | 报告显示「底图成功」，用户只看到白底 + 矢量 |

**修法**：`b.getNorth()/getSouth()` 直接取数字，并显式 `Number()`；
`report.base.ok` 现在真的有像素落下来才算成功。

顺带修掉同一函数里的两处**副本选择**错误（此前没人发现，因为 NaN 已经把所有影像吞掉了）：

| 项 | 旧 | 新 |
|---|---|---|
| 中心落在哪一份副本 | `Math.round((center-left)/w)` | `Math.floor(…)`（偏移的整数部分才是副本序号） |
| 画几份 | 只画 1 份 | 逐份试 `k-1…k+1`，只画与画布相交的（视野 > 一圈时也不会缺） |

### 二、底图失败不再「静默白图」

| 情形 | 以前 | 现在 |
|---|---|---|
| 瓦片全部失败（OSM 实测 12/12） | warnings 空 | 「12/12 张瓦片全部加载失败（跨域/防盗链/网络）」 |
| 影像图加载失败 | 静默 | 「影像图整幅加载失败：<原因>」 |
| 底图没有静态瓦片地址（Esri 历史影像） | 静默 | 「没有可静态请求的瓦片地址（动态服务），不含这张底图」 |
| 部分失败 ≥30% | 静默 | 「有 n/N 张瓦片没取到，画面可能残缺」 |

### 三、AI 助手（`ai-chat.js`）

| 项 | 改动 |
|---|---|
| 预览 ≠ 成品 | `_previewExport` 以前直接把模型给的参数丢给 `MapExport.render`，`preset:"a4w"` 只是 UI 概念 → 纸面还是默认 170mm。新增 `MapExport.resolveOpts()`（与 `exportNow` 同一套合并：先落 preset 字段、再叠用户面板设置、**不改面板状态**），预览与导出从此同源 |
| 出图拿不到构图信息 | `export_image` 以前立刻回「已开始」。现在**等渲染完**，返回 `{file,width,height,frame,zoom,warnings}`，模型据此说明「这张图盖了哪些经纬度 / 有没有世界副本」 |
| 步骤不够用 | tool-calling 轮数 5 → 8；触顶不再甩「已停下」，而是追加一轮**不带工具**的收尾，让模型讲清「做了什么、还差什么」 |
| 世界副本护栏失效 | `fitBounds` 默认带缩放动画，动画期间 `map.getBounds()` 是中间态 → 护栏判定「没超一圈」直接跳过。改为 `animate:false` 瞬时到位 + `moveend` 后再复检一次（懒加载可能 10s 后才 fitBounds） |

## 2026-10-06 — v3.4.0：出图坐标系统一（修跨180°条纹）+ 经纬网/标签入图 + 预览限高

> 版本号 `v3.3.2` → **`v3.4.0`**。改 `map-export.js` / `map-export-ui.js` / `map-export.css`，
> 另新增 `docs/REFERENCES.md` 的「主要参考平台」章节（GeoLibre）。

### 一、跨 180° 的矢量渲染错误（条纹 + 错位）—— 根因是坐标系混用

用户用**默认参数**导出时，180° 附近出现密集水平条纹与整块错位。根因不是环绕逻辑，
而是**两套世界坐标混用**：

| 位置 | 旧代码 | 问题 |
|---|---|---|
| `project()` | 瓦片级世界坐标（**不含** `upscale`） | 与底图不同尺度 |
| `drawXYZ()` 贴瓦片 | `col × TILE × upscale`（**含** `upscale`） | 与矢量不同尺度 |

两者**只在 `upscale === 1` 时碰巧一致** —— 也就是显式传整数 `zoom` 时正常；
一旦走引擎的 zoom 反算（`upscale` 必为 1~2 之间的小数），底图与矢量就按不同比例摆放。

> 这也解释了为什么之前的自动化测试没抓到：测试都显式传了 `zoom`。
> **教训：测试要覆盖用户实际走的默认路径，不能只测自己方便构造的入参。**

**修法**：定义唯一口径 **画布坐标 = 瓦片像素 × S**（`S = upscale`），
`project` / 底图 / WMS / 影像 / 矢量全部只用这一套。

顺带修掉两个**同源**的错误（同样是只有 `upscale≠1` 才暴露）：

| 项 | 旧（错） | 新（对） |
|---|---|---|
| `metersPerPx` | `× upscale` —— 量纲反了 | `÷ S` |
| `scaleFactor`（线宽/字号） | `= upscale` | `= W / 屏宽` |

**验收**：新增 `report.frame`（出图覆盖的真实经纬范围），用 Leaflet 的
`map.getBounds()` 做**真值**比对。6 组「中心 × 纸面 × dpi」组合横向偏差全部 ≤0.032%
（纯像素取整）。代码里也写明了这个不变量：
`zoomNeeded = zoomNow + log2(W/屏宽)` ⇒ 画布与屏幕覆盖同一地理范围，
所以出图的 `west/east` 必须等于 `map.getBounds()`。

### 二、经纬度与要素标签入图

| 新增 | 做法 |
|---|---|
| **经纬网 + 边缘经纬度标注** | 间隔表**照搬** `Leaflet.Graticule.js` 的 `zoomInterval`（z2→40°、z3→20°、z4→10°、z5-7→5°、z8+→1°），保证「图上有的导出也有」。⚠️ 间隔按**屏幕 zoom** 取而非内部瓦片级 —— 画布与屏幕同范围，密度就该一致 |
| **要素标签** | 从 DOM 读**当前真正可见**的标签：点要素取 `.station-label`（跳过 `.hidden` 的），线/面取永久 tooltip。再用 `k = W / 屏宽` 线性映射到画布 |

为什么标签要读 DOM 而不是从图层数据重建（两条都是踩过的理由）：

1. **低缩放时标签会被隐藏**（`.station-label.hidden`）—— 只有 DOM 知道当前该不该显示，
   读 DOM 才叫「和显示的效果一样」；
2. **线/面标签的位置由 Leaflet 自己算**（多边形取形心、线沿线取点），
   重建等于把它那套逻辑抄一遍，还抄不准。

经纬网刻意**不走 `project()`**：那里的 `normLng` 会把 200° 折回 -160°，
而低缩放+大幅面时画布会覆盖一个以上世界宽度，必须按未归一化经度算 x
才能正确重复出多份网格。

### 三、中台预览过高（整页预设时把选项全挤出可视区）

「整页」210×297mm 按比例算出来预览高达 **594px**，下面尺寸/内容/装饰选项全看不见。

- **CSS 上限写在 canvas 自己身上**（`max-height: min(190px, 28vh)`）。
  ⚠️ 不能写成 `.mep-preview-box { max-height }` + canvas `max-height:100%` ——
  auto 高度的父元素上，子元素的百分比 `max-height` 会解析成 `none`（循环引用），**完全不起作用**。
- 预览渲染尺寸同样装进 420×200 的盒子（原来竖版会渲染 594px 高，纯属浪费）。
  缩略**不影响构图**：引擎的 zoom 反算保证任何宽度都覆盖屏幕同一地理范围。

实测 5 个预设：预览盒高全部 ≤192px（原 594px），底部「下载图片」按钮始终可见。

### 四、GeoLibre 作为首要参考平台（用户指定）

`docs/REFERENCES.md` 新增「主要参考平台」章节，完整拆解了 GeoLibre 的
**Print Layout**（出图排版）并标注哪些可直接借鉴、哪些我们已有、哪些不必做。
另附一条 CORS 佐证：GeoLibre 官方文档明确「无 CORS 头的图层在桌面端正常、
浏览器里必然空白」，与我们实测 31 个底图的结论一致。

### 五、回归

- 6 组尺寸/中心组合的坐标偏差 ≤0.032%；跨 180° 横纹跳变 0 次（修复前 3 次）
- 经纬网开关：灰线像素 9051 → 126（关）；间隔 z2/z4/z6 = 40°/10°/5°
- 标签开关：68/19/15 条 → 0（关）
- 5 个纸面预设下底部按钮均可见
- 无 JS 报错

## 2026-10-06 — v3.3.2：出图五项修正（跨180°环绕 / DPI 模型 / 装饰默认关 / setLineDash / zoomFor）

> 版本号 `v3.3.1` → **`v3.3.2`**。只改 `map-export.js` / `map-export-ui.js` / `map-export.css`。

### 一、矢量没有跨 180° 经线环绕

**根因**：`project()` 直接把经度折算成世界坐标，跨 180° 的几何（俄国远东、
南极半岛、太平洋板块）会绕远路横穿整个图幅，或整块跑到画布外。

**修法**（两步，复刻屏幕上的 `worldCopyJump`）：

1. **反环绕**：逐点选「离上一个点最近的 ±360° 副本」
   （`unwrapLatLngs()`），让跨 180° 的几何内部不再横穿世界。
2. **整体偏移**：算整块几何与画布 [0,W] 的交集，凡相交的副本都画
   （`offsetRange()` + `traceShifted()`）。线与面都走这条；点取 −1/0/+1 副本。

实测（白底只画矢量，按画布左/中/右分区数非白色像素）：

| 视野中心 | 左区 | 中区 | 右区 |
|---|---|---|---|
| 20°N,170°E | 3569 色 | 1483 色 | 2643 色 |
| 0°,179°E | 4474 色 | 3829 色 | 3049 色 |
| 30°S,170°W | 2356 色 | 2457 色 | 255 色 |

修复前中心 170°E 时右区 **0 色**（阿拉斯加整块丢失）。

### 二、「px 增加 10 倍」并不是 dpi 上升

之前把 `width/height` 当自由像素数，调大只等于**把瓦片拉伸放大**，地面分辨率
一动不动 —— 真正决定清晰度的是 zoom。

改成**用户只填「纸面 mm + dpi」，zoom 由引擎反算**：

```
zoomNeeded = zoomFloat(纸面尺寸 → 世界像素)   ← 保证地面真实分辨率
zoomTile   = floor(zoomNeeded)                ← 瓦片服务只认整数级
upscale    = 2^(zoomNeeded - zoomTile)         ← 残余精度，瓦片按此放大铺
```

实测同一视野（170°E）：

| 纸宽 | dpi | 瓦片级 | 输出像素 | 地面 m/px |
|---|---|---|---|---|
| 85mm | 96 | z0 | 321×416 | 239431 |
| 170mm | 150 | z2 | 1004×650 | 46805 |
| 247mm | 300 | z3 | 2917×1299 | 33996 |
| 247mm | 600 | z4 | 5835×2598 | **17001** |

「dpi 96→600」地面精度真的提升 14 倍，不是拉伸。

UI 同步改：**纸宽 mm + 纸高 mm + dpi 按钮组（96/150/300/600）**，删掉原来的
像素宽高输入与「清晰度档位」下拉。提示行只报**瓦片级 + 输出像素 + 地面覆盖范围**
（如 `z3 · 2917×1299 px · 地面覆盖 14508 km × 8988 km`）——
不给「≈300 dpi」当主信息，那东西只有配了物理尺寸才有意义。

### 三、比例尺 / 指北针 / 版权署名默认关

`DEFAULTS` 里三项改 `false`。科研出图常自行添加，默认开反而多余。
版权署名开关保留（用户之前明确要求可关），面板仍提示「公开发表建议标注来源」。

### 四、切天地图报 `setLineDash … cannot be converted to a sequence`

**根因**：Leaflet 的 `options.dashArray` 是**字符串**（`"4,2"`），
`ctx.setLineDash` 只接受数组 → 抛错，整张预览失败。
天地图/ArcGIS 底图自带的注记边线就带 dashArray，所以**一切换底图就炸**。

新增 `toDashArray()` 归一（字符串/数组/null 都吃），并在收集阶段就转成数组。
调用点也加 `&& p.dashArray.length` 兜底空数组。

### 五、增加标题报 `state.zoomFor is not a function`

**根因**：`state` 有两处 `Object.assign({}, DEFAULTS)` 赋值
（`:56` 初始 + `:233` 恢复默认），第二次会把挂在 `state` 上的
`state.zoomFor` 方法**整个覆盖掉** → 一点标题（触发 `buildOpts`）就炸。

新 UI 已重写（DPI 模型下不再需要 `zoomFor` 这个派生字段），该问题随之消失；
`state` 也只保留纯数据字段，不再混方法。

### 六、顺带修掉的两个同源 bug（实测才发现）

| 现象 | 根因 | 修法 |
|---|---|---|
| ArcGIS 出图底图选错、覆盖层不出现 | `ArcGIS-海洋` 是 LayerGroup，实测含 **3 个子层** `[天地图世界境界 ibo_w, Ocean_Base, Ocean_Reference]`，且 ibo_w **排第一**（`attachBoundary:true`）→ `tileLayers[0]` 选中覆盖层当底图 | 收瓦片层时先剔除 `overlays/moreOverlays` 里的对象 |
| GEBCO WMS 出一张空白图 | 声明 `srs=EPSG:3857` 却传**度数** bbox → 服务端当成米，落在原点一小块 → 回 3.7KB 空白图，而 `loadImage` 是**成功**的（report 显示 `1/1`，图里什么都没有） | 改 `srs=EPSG:4326`；bbox 超出 ±180 时折回（WMS 只认半球范围） |

> `GEBCO` 的 `1/1` 一直不代表「图有内容」—— 这个坑在 v3.3.0/v3.3.1 就存在。
> 现在 `report.base` 直接给出 `wmsErr`，失败原因可见。

另外两个健壮性改进：
- **GEBCO WMS 服务端本来就慢**：实测小 bbox(378×416) 20s、双倍 54s。超时从 40s
  放到 120s，并加**屏幕瓦片回退**（复用地图当前已加载的 WMS 瓦片拼图）——
  至少能给出「你在地图上看到的」，而不是一张空白图。实测 GEBCO 由 `0/1` 变 `1/1`。
- **`loadImage` 改用 `fetch → Blob → createImageBitmap`**：原来 `new Image()` 对
  GEBCO 那种「无扩展名 + 长 query」的 URL 会**永久挂起**（既不 onload 也不 onerror，
  只能等 timeout），而同一 URL 用 fetch 能正常拿到 371KB PNG。
  同时能识别「服务端返回 XML 错误串」而 PNG magic 不匹配的情况。

### 七、回归

跨几何类型逐层出图全部有内容；31 个底图切换零报错；ArcGIS 底图 12/12 + 覆盖层 1/1；
跨 180° 三个视野都正常；填标题/改 dpi 不报错；无 JS 报错。出图成品：
`.workbuddy/artifacts/out/v332-full.png`（跨 180° + 面填充 + 图例 + 底图）。

## 2026-10-06 — v3.3.1：修出图两个真 bug（面要素丢失 + 换底图报错）

> 版本号 `v3.3.0` → **`v3.3.1`**。只改 `map-export.js` / `map-export-ui.js`。

### 一、导出图里没有矢量要素（面要素全丢）

**根因**：`L.Polygon` **继承自** `L.Polyline`（Leaflet 1.9.x）。我原来写的判断是
`layer instanceof L.Path && !(layer instanceof L.Polyline)` 意图挑出「面」，
但**所有面都继承自 Polyline，这个条件永远为假** → 面全部掉进线分支，
只描边不填充，视觉上就是「导出图里没有面要素」。

```js
// ❌ 修复前：面要素一个都进不来
if (layer instanceof L.Path && !(layer instanceof L.Polyline)) { /* 面 */ }
// ✅ 修复后：先判 Polygon（它是 Polyline 的子类）
if (layer instanceof L.Polygon || layer instanceof L.Rectangle) { /* 面 */ }
```

顺带修的三处：

- **点击热区被当成真线**。线要素会额外挂一条透明宽线承载点击
  （`geojsonloader.js:1273`，`opacity:0` + `_isHitLayer:true`）。
  不排除会**数出双倍要素**、并画出看不见的粗线。现在 `_isHitLayer` 直接跳过
  （实测 176 条被正确排除）。
- **多环嵌套判断错**。`1全球洋壳` 的 `getLatLngs()` 长度 48、`ll[0]` 是**长度 1
  的数组**（MultiPolygon 被套了一层）。按「看 `ll[0][0]` 有没有 lat」判层级会把它
  误判成空环 → 面还是画不出来。改成**递归摊平到叶子为 latlng 序列为止**，
  任意嵌套都成立。
- **内环没挖空**。原来每个环各自 `fill()` 一次，内环（湖泊/飞地）被当独立面填一遍。
  现在所有环进**同一个 path** 再 `fill("evenodd")`。
  为此 `tracePath()` 不再自己 `beginPath()`，由调用方决定。

另外 `L.CircleMarker` / `L.Rectangle` 之前没单独处理，现在各走各的分支。

### 二、换底图后报 `Cannot read properties of undefined (reading 'length')`

**根因**：`drawXYZ()` 要用 `desc.subdomains.length` 算 `{s}` 子域，而
**`describeOverlays()` 产出的对象漏了 `subdomains` 字段**（只有
`describeBasemap()` 设了）。天地图的世界境界 `ibo_w`、地名标注 `cva_w`
正是走覆盖层这条路 → 一切换底图就炸。

两处都改：

- `describeOverlays()` 补上 `subdomains: layer.options.subdomains || "abc"`
- `drawXYZ()` 开头兜底 `if (!desc || !desc.url) return {skipped:true}`，
  并把 `desc.subdomains` 提成局部变量 —— 底图与覆盖层共用同一个 `drawXYZ`，
  任何一侧漏字段都不该把整张图带崩

实测：**31 个底图逐个切换（覆盖层全开）零报错**。

### 三、顺带修：线宽/字号缩放系数原来是错的

原来用 `scaleFactor = W / 1400` 估算，导致**图幅一改宽，所有线的粗细就跟着变**，
且与地图上看到的完全不对应。改成按真实缩放比：

```js
scaleFactor = 2^(出图zoom - 当前地图zoom)
```

出图每高一级，同一要素的屏幕像素宽度就该翻倍 —— 这样「图上看到的粗细」与
「导出的粗细」视觉比例一致。UI 预览里写死的 `scaleFactor: 420/1400` 一并去掉
（否则预览与大图粗细不符）。

### 四、回归验证

跨几何类型逐层出图（白底看是否真有像素）：

| 图层 | 类型 | 结果 |
|---|---|---|
| 1全球洋壳 GlobalOceanicCrust | 面（多环） | ✅ 要素 1 |
| 2大洋域 OceanDomian | 面 | ✅ 要素 4 |
| 4洋中脊作用域 RidgeDomain | 面（带洞） | ✅ 要素 71 |
| 大陆板块 plate_cont | 面 | ✅ 要素 167 |
| 洋中脊和转换断层 MOR&TF | 线 | ✅ 要素 176 |
| 海沟 Trench | 线 | ✅ 要素 101 |
| 大西洋断裂带 Atlantic_FZ | 线 | ✅ 要素 103 |
| 火山 volcanos | 点（多图标） | ✅ 要素 227 |
| 热点 hotspots | 点 | ✅ 要素 98 |
| 热液喷口 HydrothermalVents | 点 | ✅ 要素 146 |

> `Atlantic_FZ` / `hotspots` 初次测出 0 像素，是**测试视野没罩到数据**
> （前者只分布在南大西洋 lng -21~6）——移到其实际位置后正常。不是 bug。

## 2026-10-06 — v3.3.0：出图重做 —— 论文级出图 + 悬浮出图中台

> 版本号 `v3.2.0` → **`v3.3.0`**。新增 `map-export.js` / `map-export-ui.js` / `map-export.css`
> （三者均已进 SW 预缓存），改 `app.js` / `index.html` / `geo-utils.js` / `service-worker.js`。

### 一、先纠一个误判：问题**不是 CORS**

原判断是「底图瓦片不对 = 跨域污染 canvas」。**实测 31 个底图逐个验证后推翻了它**：

| 检测项 | 结果 |
|---|---|
| 会污染 canvas 的底图 | **0 个** |
| `crossOrigin` 覆盖 | 天地图/ArcGIS/GEBCO/EMODnet/Macrostrat/GIBS 全带（`basemap-manager.js:105/115/139/147`） |

**真凶是「没等瓦片加载完就截图」**。旧实现 `app.js:957-958` 只
`requestAnimationFrame` 两帧，而 WMS 底图（GEBCO 系列 13 个）单瓦片要几百 ms ~ 数秒。
同一底图两种时机的对比是决定性的：

| 时机 | 导出图颜色数 |
|---|---|
| 立刻导出（旧行为） | **11 色**（≈纯色，瓦片全丢） |
| 等瓦片 load + decode 完 | **2863 色**（正常） |

这也解释了为什么问题长期没暴露：ArcGIS / 天地图走缓存命中，看着正常；
一换到 WMS 底图就大面积丢瓦片。

### 二、三个硬伤

1. **输出分辨率被窗口锁死** —— 两条路径都没传 `width`/`height`（`app.js:959-962`），
   出不了比屏幕大的图。
2. **桌面端根本不用 html-to-image**，走 `getDisplayMedia` 抓屏裁剪
   （`app.js:1025-1117`），要用户手选授权区域，且无矢量质量保证。
3. **零设置项** —— 全程只用 `showToast`，分辨率/格式/图例/比例尺一个都不能设。

### 三、新引擎：按目标分辨率重新取图，不是截屏

`assets/map-export.js`（`window.MapExport`）。核心思路：**不复用屏幕上已有的
`<img>`**（那些只覆盖当前 zoom），而是按出图的目标 zoom / 尺寸重新向瓦片服务请求。

按底图类型分流：

| 类型 | 做法 |
|---|---|
| **XYZ**（天地图/ArcGIS/OSM/Macrostrat/GIBS） | 按 zoom 的瓦片矩阵手工拼，支持跨 180° 环绕；ArcGIS 的「底图+注记层」两层叠画 |
| **WMS**（GEBCO/EMODnet） | 单次 `GetMap` 要整幅，天然就是目标分辨率 |
| **本地整幅影像**（ETOPO 等） | 按其经纬范围对齐缩放绘制 |

矢量要素读 Leaflet 内部几何 → canvas 路径重绘（不走 DOM 快照：DOM 快照对
`L.divIcon` / `Leaflet.MarkersCanvas` 不可靠，也无法高分辨率）。

**实测能力**：同一视野出 800×500 / 2008×1255 / 4000×2500 均正常，
4000×2500 产 25MB PNG，耗时个位数毫秒级（瓦片并发加载）。

### 四、悬浮出图中台

`assets/map-export-ui.js` + `map-export.css`。**非模态右侧浮层**，可边调参数边看地图。

- 实时预览（缩略图，防抖 420ms），改参数即重渲染
- 尺寸预设：屏幕 1× / 论文单栏(85mm) / 双栏(170mm) / A4 横版 / 高清 2× / 自定义
- 清晰度：相对当前地图 zoom 提升 −1 ~ +3 级
- 内容开关：底图 / 矢量要素 / 覆盖层，**各自独立透明度滑杆**
- 图面元素：图例（可加标题）、比例尺、指北针、图标题、副标题、**版权署名（默认开，可关）**
- 格式 PNG / JPEG，背景色 白 / 黑 / 透明
- 提示行给「**图幅地面覆盖 ≈ 9488 km × 5670 km（z5）· 按 170mm 宽印刷 ≈ 300 dpi**」
  —— dpi 只有在声明了物理尺寸时才有意义，故不给单独报 dpi
- 设置存 `OGVStorage`（`KEY.EXPORT_OPTIONS`），重开保留

> **版权署名为什么默认开、但允许关**：天地图 / ArcGIS / OSM 的服务条款都要求在图上
> 标注来源，所以默认勾选并放在显眼位置。实测确认关掉后 `report.attributions` 变空、
> 图上不再绘制。但**关闭后需自行在图注或正文中标注数据来源** —— 期刊审稿也可能要求，
> 面板里已就此给出提示。

### 五、踩到并修掉的坑（都是实测撞出来的，不是推测）

1. **认底图不能只读配置名**。`map.eachLayer` 拿「第一个 TileLayer」会拿到
   *覆盖层*（天地图世界境界 `ibo_w`）而不是底图 —— 实测 ArcGIS-海洋 下
   `describeBasemap()` 返回的是天地图境界。改为：拿 `baseLayers` 的图层对象
   与 map 上实际挂着的图层**求交集**。
2. **ArcGIS-海洋 是 LayerGroup**（底图 + 注记层），本身不是 TileLayer；
   `ETOPO` 的子层是 **ImageOverlay** 不是 TileLayer（只收 TileLayer 会返回 null → 出图空白）。
3. **ETOPO 跨 180° 复制 3 份**（bounds `-540..180` / `-180..180` / `180..900`），
   取第一份会横移一个世界 → 出图纯白。必须**按视野中心经度选那份**
   （中心 125° 落在中间那份）。修前 `renderColors=1`，修后 `2267`。
4. **WMS 不能只往 `_url` 后面拼 bbox** —— Leaflet 的 `TileLayer.WMS` 是按单瓦片
   bbox 逐个请求的，`_url` 只是服务地址，缺 `request/service/layers/srs` 会返回异常 XML。
   改成自己拼完整 GetMap。
5. **图例与图标题重叠**。`drawTitle` 改为返回占用高度，图例据此下移。
6. **dpi 公式方向搞反了**：写成 `dpi = 0.0254 / mpp`（那其实是「每英寸多少米」），
   z5 下算出 `0 dpi`、949 万 mm。改正后只报「地面覆盖 + 声明物理尺寸后的 dpi」。
7. **新 UI 不要用 `--c-text-dim`**（#999 浅色 2.85:1 / #777 深色 4.22:1，未达 AA）。
   提示行改 `--c-text-alt`，实测 5.74:1 / 8.13:1。

### 六、验证

无头 Chrome 实测：4 类底图全部出图成功（天地图 24/24 瓦片、ArcGIS 24/24 + 注记层、
GEBCO WMS 1/1、ETOPO 1/1）；装饰开关逐项验证（全关时各区域 1 色 = 什么都没画）；
底图透明度 0/0.5/1 生效；Ctrl+E 打开中台；真实下载 PNG 4.3MB / JPEG 522KB，
magic bytes 正确；设置持久化正常；无 JS 报错。
中台 22 项对比度检查**全部过 WCAG AA**（浅色 + 深色），26 个可聚焦元素，
复选框可键盘访问。窄屏（480px）自动改为贴底全宽。

旧实现保留为 `window._exportMapImageLegacy()` 备查。

## 2026-10-06 — v3.2.0：图层组支持小分组（通用能力）+ 地质站位组重整

> 版本号 `v3.1.2` → **`v3.2.0`**。改动落在 `geojsonloader.js` / `geo-utils.js` /
> `main.css` / `geo-config.js`，前三个都在 SW 预缓存清单里，故照例 bump。

### 一、图层组可以挂小分组了（通用能力，不是只为地质站位写的）

**需求**：「地质站位」这一个组里要塞 4 个小分组（IODP / 大西洋 / 太平洋 / 印度洋），
所以先把它做成**任何图层组都能用**的通用功能。

**做法**（`geo-config.js` 新增 `subgroups` 字段，与 group 同构）：

```js
{ groupName: "地质站位", subgroups: [
    { groupName: "IODP 钻探计划", layers: [ ... ] },
    { groupName: "太平洋", subgroups: [          // ← 可再嵌套
        { groupName: "洋中脊", layers: [ ... ] },
        { groupName: "洋盆",   layers: [ ... ] },
    ]},
]}
```

- **无限层级**：`buildSubgroup()` 递归渲染，subgroup 自己还能再挂 subgroups。
- **不写 subgroups 的组，行为与之前完全一致** —— 引擎走的是同一条
  `buildLayerItem()`，只是多了一层可选的容器。
- **状态/全选天然复用**：小分组的 DOM 沿用 `.layer-group` + `.group-select-all` +
  `.group-status` 结构，既有那几个选择器（都是后代选择器 `querySelectorAll`）
  自动覆盖嵌套层级，不用为嵌套再写一套同步逻辑。
- **搜索能按小分组名命中**：注册时 `groupName` 记的是**完整路径**
  （`地质站位 › 印度洋`），所以搜「印度洋」「洋中脊」都能找到组内图层。
- 修了两处**假设只有一层**的老逻辑：
  - `expandToLayerGroup()` 原用 `closest("details.layer-group")` 只展开最近一层 →
    改成逐级向上把整条链展开（否则勾选里层图层时父级还折叠着）。
  - `updateLayerItemStatus()` 同理，`closest()` 改成逐级向上，父组状态点才会跟着刷新。
  - Ctrl/Cmd+点 summary 的「全部收起/展开」判据改为只看**顶层组**
    （`:not(.layer-subgroup)`），否则展开过某个小分组会让「全部收起」看起来像「全部展开」。
- `geo-utils.js` 的 `getLayerPopupConfig()` 原本只扫 `group.layers` 一层，
  改成递归收集 —— 否则小分组里图层的 `popup.hideFields` 会失效。

**视觉**（`main.css`）：小分组去掉卡片外框、缩进一级、名字用次级文字色，
与顶层的视觉权重拉开，层级一眼可辨。浅色/深色下关键文字对比度实测
5.27:1 / 7.64:1，均过 WCAG AA。

### 二、地质站位组重整 + 22 个新图层

原来的组是 11 个图层平铺，现在按**计划 / 区域**重整为 4 个小分组：

| 小分组 | 内容 |
|--------|------|
| IODP 钻探计划 | DSDP、ODP、IODP03-13、IODP13-26（原有 4 个） |
| 大西洋 | 大西洋中脊 MAR、东大西洋、西大西洋（3 个新增） |
| 太平洋 | ├ 洋中脊（6 个）<br>└ 洋盆（8 个） |
| 印度洋 | 3 个新增 + NWIR / SWIR / SEIR / SEIR_offaxis / RedSea（原有 5 个） |

- 22 个新数据源（太平洋 14 / 大西洋 3 / 印度洋 3 + 三叶虫、恐龙）已按
  `!gzjson.ps1` 的口径压成 `.geojson.gz` 放进 `assets/geojson/`。
  源文件名含空格与中文（如 `01 Juan de Fuca Ridge.geojson`），入库时统一改成
  ASCII 安全名（`pac_JdF_Ridge.geojson` 等），配置里引用的就是新名。
- 点数据统一 `labelField: "Name"`，并用 `popup.hideFields` 屏蔽 ArcGIS 导出的
  残留列（`_featureIndex` / `_fileName`），弹窗只留站位号 + 题名 + 同位素比值。
- 「三叶虫化石产地」（17421 点）与「恐龙化石产地」（11004 点）按属性判定为
  陆地数据，从「地质站位」移到**陆地地理信息**组；两者均超 3000 点，
  引擎自动走 Canvas 渲染（`useCanvasRenderer`），不会有 DOM 压力。
  弹窗另屏蔽了 `coll_id` / 经纬度 / 古地理坐标 / 精度等冗余列。
- `PBDB`、`Boucot` 两个无关图层仍保持隐藏。

### 三、验证

无头 Chrome 实测：81 个可见图层全部渲染且与配置数一致；小分组全选/全不选正常、
父组状态点正确转为 indeterminate、不波及其他组；第二层嵌套的 Hawaii(1052 点)、
JdF Ridge(265 点) 实测加载成功且状态沿「洋盆 → 太平洋 → 地质站位」逐级点亮；
搜索「印度洋」「洋中脊」「三叶虫」均正确命中。无 JS 报错。

## 2026-09-27 — v3.1.2：常用功能快捷区替换「更多底图 / 识别粘贴」为文档入口

> 版本号 `v3.1.1` → **`v3.1.2`**。改动落在 `app.js`（SW 预缓存），故照例 bump。

**需求**：把新做好的「功能详解」(`docs/features.html`) 与「介绍」(`docs/intro.html`)
放进常用功能快捷区，替换掉原来的「更多底图」和「识别粘贴」两个入口。

**做法**（数据驱动，改 `assets/app.js` 的 `TOGGLE_GROUPS`）：

- 新增两个 `type: "button"`、`quick: true` 的动作项：`功能详解`(📖) 与 `介绍`(ℹ️)，
  归入「操作」分组；点击经 `ACTION_HANDLERS` 调用 `window.open()` 在新标签打开对应文档。
- `更多底图`、`识别粘贴` 仅去掉 `quick: true` —— 从快捷区移除，但**仍保留在「地图设置」
  里作为开关**（功能不丢失，只是不再占用常用功能这一屏）。
- 快捷区仍是「地图设置」的快捷方式，非第二份设置；本次为 1:1 槽位替换，常用功能总数不变。

## 2026-09-20 — v3.0.10：底图控件新增「无底图」+ 极地视图去掉版权条

> 版本号 `v3.0.9` → **`v3.0.10`**。改动落在 `basemap-manager.js` / `cesium-viewer.js` /
> `main.css` / `geo-config.js`，前三个都在 SW 预缓存清单里，故照例 bump。

### 一、底图单选新增「无底图」：一键清空底图，只留要素

**需求**：底图控件里加一个「无底图」选项，选上后所有底图卸掉、地图留空白，方便
专心看矢量要素。

![选中「无底图」：底图全部卸掉，只剩板块面与境界线](shots/basemap-none-map.png)

**做法**（`BASEMAP_CONFIG.noneLabel`，默认 `"无底图"`）：

- 它是**伪底图** —— 一个空的 `L.layerGroup([])`，混在 `allBaseLayers` 里交给
  Leaflet 的图层控件。控件底图区是**单选**，选中它 Leaflet 自己就把上一张底图移除，
  不需要我们手动遍历卸载。
- 位置固定在列表**最末**：`getVisibleBaseLayers()` 在「默认子集 / 更多底图」过滤**之后**
  追加，所以开不开「更多底图」它都在最后一项。
- 选中的状态落到 `body.basemap-none`（`syncNoneState()`，在 `rebuildLayerCtrl()` 与
  `baselayerchange` 里各同步一次）。`main.css` 据此把 `#map` 背景从 Leaflet 默认的
  `#ddd` 换成主题色 `--c-bg` —— 浅色主题是白，深色主题是深底，不会突兀地亮一块。
- **记忆照常生效**：它就是一个普通底图名，走 `OGVStorage` 的 `KEY.BASEMAP`，
  刷新后仍是「无底图」。
- **3D 同步**：`BasemapManager` 导出 `noneName`，`CesiumViewer.syncBasemap()` 认这个
  名字就**不铺影像**（`imageryLayers` 里只留用户勾选的覆盖层），地球只余
  `globe.baseColor`，要素照常渲染。
- 配置里把 `noneLabel` 传空字符串即可**隐藏该项**，引擎侧无硬编码。

**验证**（无头浏览器 7 项）：控件最后一项确为「无底图」；选中后底图瓦片 `img` 由 84 → 0
（剩下的 28 个属于用户勾选的覆盖层「天地图全球境界」，本该保留）；`body.basemap-none`
为真、`#map` 背景为主题色；16 条矢量 `path` 照常渲染；刷新后记忆为「无底图」；
切回「ArcGIS-海洋」瓦片恢复；3D 下 `imageryLayers` 只剩覆盖层、基底层归零。

### 二、极地视图右下角版权条默认不显示

`POLAR_CONFIG.showAttribution`（默认 `false`）→ `Leaflet.PolarView.js` 的
`attributionControl: !!cfg.showAttribution`。极地视图是独立 `L.Proj.CRS` 的第二张地图，
默认底图是 GIBS，右下角那条版权文字对使用没有帮助，默认关掉；需要时改配置即可开回。

### 三、关于 Cesium 南北极「空洞」：查清了，但不做垫图

极区看着是个洞（像素直接露星空），曾按「用极区底图垫在下面」的思路试了三条路线，**全部无效**：

| 垫图方案 | 极区近黑像素占比 |
| --- | --- |
| 不加任何垫图（仅单层底图） | **0%**（Cesium 会把基底层边缘瓦片拉伸盖住极点） |
| 极冠条带（`SingleTileImageryProvider`，20°~90°） | 97.8% |
| 覆盖全球的单张等经纬图（同上 provider，±90°） | 97.8% |
| 手写「任何瓦片都返回同一张图」的 provider | 100% |

**根因不在影像，在地表**：没配 ion token 时的默认地形 ArcGIS World Elevation 3D
也是 Web Mercator 瓦片（矩形上限 ±85.0511°）。转储 `globe._surface._tilesToRender`，
相机停在 89.5°N 时视锥内纬度 >80° 的地块只有一个 `L1 lat[0,85.05]`，**极点附近一个地块
都不存在**；换成覆盖 ±90° 的 `EllipsoidTerrainProvider` 后立刻出现 112 个
`lat[84.37,90]` 地块。而且只要在底图之下多加一层影像，Cesium 原本「把基底层边缘瓦片
拉伸盖住极点」的兜底也会一起失效（0% → 100%）。

结论与后续两条可行路径（给 Cesium ion token / 进极区切椭球地形）已写成注释留在
`cesium-viewer.js` 的 `syncBasemap()` 上方，本次**不做处理**。

## 2026-09-19（c）— v3.0.9：修「极区板块填充被抹掉」+ 缩放读数收敛到 1 位小数

> 版本号 `v3.0.8` → **`v3.0.9`**。改到的 `geo-utils.js` / `Leaflet.MousePosition.js`
> 都在 SW 预缓存清单里，而浏览器本地已经跑过 v3.0.8 —— `CACHE_NAME` 不变就继续吐旧文件
> （普通刷新看不到修复），故按例外规则再 bump 一次。

### 一、极区板块填充被整块抹掉（`geo-utils.js`）

**症状**：大陆板块 / 大洋板块这类全球面图层，在南北极附近渲染错误 ——
北极顶上出现一条**横贯全宽的纯色平板带**，南极冠干脆**没有任何板块填充**。
主视图（EPSG:3857）和极地视图都受影响，只是主视图看得最明显。

![修复前：北极顶部一条横贯全宽的平板带](shots/plate-polar-band-before.png)
![修复后：底图纹理一路连续到世界顶边](shots/plate-polar-band-after.png)

**根因**：`GeoUtils.fixAntimeridian()` 的「经度展开」把**极冠环**搞坏了。

极冠环是按「沿 ±180° 切开」写的，靠一段横躺在极点上的顶点把环闭合：

```
… (-179.999,-89.999) → (-110,-89.999) → (179.999,-89.999) → (179.999,-88.730) …
```

Web Mercator 把 `|lat| > 85.0511287798` 钳到 ±85.051，那一段于是**正好躺在地图上下边上
横贯一整圈** —— 环就着地图边闭合，极冠被完整填充。

而 `fixAntimeridian` 会把它「展开」：`-110 → 179.999` 是 290° 跳变，被折算成 **-70°**，
极点横移段于是被折叠成原地往返的零面积尖刺；环改成走一条**横贯地图的弦**闭合，
SVG 按非零环绕填充时**自我抵消** → 极冠整块消失。

**修法**：`fixRingCoords()` 开头判一下，含 `|lat| ≥ 87` 顶点的环**原样返回、不展开**。

```js
const POLAR_RING_LAT = 87;   // 取在「真正的极冠」与「格陵兰最北 83.6°」之间
for (let k = 0; k < coords.length; k++) {
  const c = coords[k];
  if (c && Math.abs(c[1]) >= POLAR_RING_LAT) return coords;
}
```

极冠环本来就已在 ±180° 处切开，不存在需要展开的跳变，跳过它对其它几何零影响。

**证据（单环 A/B，`.workbuddy/artifacts/ring-ab.js`）**：把 plate16 南极冠那条 913 点环
单独放进一张最小 Leaflet 页面对照 —— 用「点在填充内」判定 6 个采样点
（南极点 / 罗斯海 / 威德尔海 / 南大洋 / …）：

| 环的写法 | 南极 6 点命中 | 北冰洋板块 6 点命中 |
|---|---|---|
| **原样（修后）** | **6** | **3** |
| 展开（修前） | 1 | 1 |
| 极点吸附到 ±clamp | 1 | 1 |
| 展开 + 矩形裁剪（Sutherland–Hodgman） | 1 | 1 |

**验证（`.workbuddy/artifacts/probe-latscan.js`）**：沿纬线逐 10° 经度扫 plate16 单层的
「覆盖该点的面数」，修前南极 −68°~−86° **全为 0**，修后**全为 1**；北极不变。

![修复后：南极冠已被板块填充覆盖](shots/plate-south-cap-after.png)

另：世界副本（`L.WorldWrap`）不受影响 —— 平移两个世界后板块仍完整渲染，控制台 0 错误。

### 二、缩放读数收敛到 1 位小数（`Leaflet.MousePosition.js`）

无级缩放（`zoomSnap:0`）下 `getZoom()` 是 `3.4713…` 这种长小数，直接拼进读数里
抖着眼花。统一 `(Math.round(z*10)/10).toFixed(1)`，读数变成 `缩放: 3.5`。

顺带修掉一处老 bug：原先的闸门写成 `&& this._currentZoom`，把 **z0 当成假值** ——
缩到最小时整段读数会消失；改成 `!= null`。

## 2026-09-19（b）— v3.0.8：新增「极地投影视图」（EPSG:3413 / 3031）

> 版本号 `v3.0.7` → **`v3.0.8`**。本轮改的 `Leaflet.PolarView.js` / `geo-config.js` /
> `polar-view.css` 都在 SW 预缓存清单里，而本地联调时浏览器已经跑过 v3.0.7 ——
> `CACHE_NAME` 不变就会继续吐旧文件（普通刷新看不到修复），故按例外规则再 bump 一次。

### 是什么

面板「显示」分类新增开关 **极地投影视图**（`polarToggle`🧊）。打开后主地图整体换成一张
独立的 `L.Proj.CRS` 地图：北极 **EPSG:3413**、南极 **EPSG:3031**（极球面立体投影）。
视野默认**以极点为中心**（z1，约覆盖纬度 60° 以上）—— 极地立体投影的原点就是极点，
所以屏幕上是完整 360°、不需要裁切。顶部控制条可切半球 / 切底图 / 返回主视图，
与 3D 视图互相关闭。

底图 4 个，**默认 GIBS**：

| 底图 | 来源 | 说明 |
|---|---|---|
| GIBS-海陆阴影水深 | `gibs.earthdata.nasa.gov/wmts/epsg{epsg}/best/{layer}/default/500m/{z}/{y}/{x}.jpeg` | **默认**；512px 瓦片 |
| GIBS-真彩影像 | 同上，`BlueMarble_NextGeneration` | |
| GIBS-地形阴影 | 同上，`BlueMarble_ShadedRelief` | |
| GEBCO2025-水深地形 | `assets/xyz/gebco_{epsg}.jpg` | 离线预烘整幅影像（官方 WMS 不支持极地 SRS） |

数据图层**不重灌**：按面板里当前勾选的 `layer_*` 重建一份挂在极地地图上；
改勾选走 `document` change 委托 + 180ms 防抖重建。跨 180° 的线在极地下是**一条连续线**
（`L.WorldWrap.periodProjected()` 为 0 → 世界副本自动关闭，坐标永远是 -180~180）。

### 三个坑（都是实测定位，彼此无因果关系）

#### 坑一：给瓦片层设 `bounds` → 一块瓦片都不出

第一版用「正方形四边采样」算了个经纬度包络框塞进 `tileLayer.options.bounds`，
想拦住网格外的瓦片请求。结果 `tileTotal: 0`。

**根因是几何的：极点在正方形内部，不在四条边上。** 只采样四条边得到的是纬度
38.8°~52.6° 的「环带」，而视口里靠近极点的瓦片纬度是 60°~90° → 与环带不相交 →
Leaflet `_isValidTile()` 末尾的 `overlaps()` 对每一块都返回 false。

| | `_isValidTile({2,2,2})` | DOM 里 `img.leaflet-tile` | 已加载 |
|---|---|---|---|
| 带 `options.bounds = modeEnvelope()` | `false` | **0** | 0 |
| 去掉（`options.bounds = null`） | `true` | 8 | **8** |

而这个 `bounds` 本来就是多余的：CRS 自己给了 `bounds` → `crs.infinite = false` →
Leaflet 用 `getPixelWorldBounds()` 推出 `_globalTileRange`；极地 CRS 没有
`wrapLng` / `wrapLat`，矩阵之外的 x/y 一律被拒。实测 `globalTileRange = (0,0)-(7,7)`，
正好等于 GIBS「500m」矩阵 level 2 的 8×8 —— 白名单由 CRS 免费提供，不需要再包一层。

#### 坑二：`map.getBounds()` 在极地下退化成一条纬度线 → 点要素全被裁掉

极点居中时**视口四角到极点的距离完全相等**，而 Leaflet 只取两个对角点：

```js
getBounds: function () {
  var t = this.getPixelBounds();
  return new LatLngBounds(this.unproject(t.getBottomLeft()), this.unproject(t.getTopRight()));
}
```

→ 两角纬度相同 → 返回高度为 0 的环带。后果是**所有**用 `getBounds()` 做视口裁剪的地方
整批丢要素：`MarkerClusterGroup._getExpandedVisibleBounds`、`MarkersCanvas` 的 RBush
视口查询、大图层视口过滤。而且它调的是 `.pad(1)`（按比例放大），对 0 高度毫无作用 ——
没法靠 pad 兜。症状是「底图好、线也在，就是点要素一个都不显示」。

**修法**：在**地图实例层**换掉 `getBounds`（`Leaflet.PolarView.js` `patchBounds()`）——
沿视口矩形按 5×5 网格在**像素空间**采样取真实经纬度极值；极点落在视口内时纬度极值取
±90、经度显式写 -180~180（绕满一圈时 `LatLngBounds` 表达不了「整圈」）。一处修好，
所有下游自动正确。

**不变量验证**（`.workbuddy/artifacts/probe-polar-bounds.js`：全球 2°×5° 网格 6408 点，
逐点比对 `getBounds().contains()` 与「容器坐标是否落在视口矩形内」）：

| 场景 | 网格点在矩形内 | bounds 内 | 漏（可见却被裁） | 多（不可见却保留） |
|---|---|---|---|---|
| 北极 · 极点居中 z1 | 784 | 1080 | **0** | 286 |
| 北极 · z3 | 178 | 216 | **0** | 34 |
| 南极 · 极点居中 z2 | 380 | 504 | **0** | 124 |

「漏 = 0」是必须成立的那一条（静默裁掉可见数据最难发现）；「多」是极冠用经纬度盒子
表示时的固有外接误差，只影响一点裁剪精度，不丢数据。

#### 坑三：`resolutions` 比 `maxZoom` 少一项 → 放大到 maxZoom 附近直接抛异常

配置写了 `maxZoom: 6`，但 `resolutions` 只有 6 项（索引 0..5）。proj4leaflet 的
`scale(z)` 就是 `_scales[z]`，表里没有的层级返回 `undefined` → Leaflet `getZoomScale()`
拿它做除法得 NaN → `_pxBoundsToTileRange()` 算出非有限范围 →
`Error: Attempted to load an infinite number of tiles`。因为 `zoomSnap: 0` 会插值到
`_scales[z + 1]`，所以不只是「最大那级不能用」，而是**滚轮滑到 z5.5 就崩**。

两处一起修：`resolutions` 补到 7 项；引擎侧加 `maxZoomFor(mode)` 取
`min(cfg.maxZoom, resolutions.length - 1)` 并在被夹时告警，兜住配置写错。

### 实测

全层级扫描（`.workbuddy/artifacts/verify-polar-tiles.js`，两个半球 × 8 个层级）：

| zoom | 实际 m/px | URL 层级 | 瓦片数 | 已加载 |
|---|---|---|---|---|
| 0 | 8192 | 0 | 4 | 4 |
| 1 | 4096 | 1 | 8 | 8 |
| 2 | 2048 | 2 | 8 | 8 |
| 3 | 1024 | 3 | 8 | 8 |
| 4 | 512 | 4 | 8 | 8 |
| 5 | 256 | 4 | 8 | 8 |
| 5.5 | 171 | 4 | 8 | 8 |
| 6 | 128 | 4 | 8 | 8 |

**URL 层级严格等于 zoom（0..4），z5 / z5.5 / z6 正确复用 level 4**（`maxNativeZoom: 4`
生效）—— GIBS 对 z5/z6 直接返回 400，所以这一条是硬的。GIBS 响应统计：
`epsg3413` 成功 37 / 失败 0，`epsg3031` 成功 36 / 失败 0。

另：`probe-gibs-matrices.js` 从 GIBS 能力文档读出极地共 `1km/500m/250m/31.25m` 四套矩阵，
而三个 BlueMarble 图层**只挂了 `500m`**（level 0 = 2×2 → level 4 = 32×32，512px 瓦片，
原点 (-4194304, 4194304)，逐级分辨率减半）→ 没有更细的原生层，`maxNativeZoom: 4` 是上限。

**GEBCO 离线影像是本轮顺带修好的**：烘焙脚本 `make-polar-gebco.js` 里
`c.width = SW`（源图尺寸）之后直接 `putImageData(out, 0, 0)`（out 是 1024×1024）。
`putImageData` **不会改变画布尺寸、也不缩放**，是 1:1 覆盖写 —— 1024 行里只有前 222 行
落进画布，导出的 JPEG 是条被压扁的窄带（1536×222），而脚本自报的还是 "1024x1024"。
改成先 `c.width = c.height = p.out` 再 `putImageData`；并在主流程里**从 JPEG 字节流
读真实宽高**（`jpegSize()`）与自报值对账，避免这类「假通过」再溜过去。

### 验证

- `.workbuddy/artifacts/verify-polar-view.js` —— 主回归：打开 / 切半球 / 切底图 / 关闭复原、
  跨 180° 线是单条连续路径（`d="M651 -27L481 121L401 163L273 351"`，8 个坐标）、
  `normalizeLng(456) = 96`、`wrapPeriod = 0`、关闭后主视图仍是 `EPSG:3857` / 105 瓦片。
- `.workbuddy/artifacts/verify-polar-interaction.js` —— 面板开关在极地视图里仍可点，且
  `.layer-panel`（`z-index: 1666`）确实盖在地图之上；改勾选 → 极地重建（图层 1 → 2 → 1、
  要素 12 → 20 → 8）；GEBCO 影像**真的解码**（`naturalWidth = 1024×1024`，
  不是只有 `<img>` 元素）。
- 全部脚本控制台错误 **0**。

### 变更文件

- `assets/Leaflet.PolarView.js`（**新**，约 900 行）
- `assets/polar-view.css`（**新**）
- `assets/xyz/gebco_3413.jpg` / `assets/xyz/gebco_3031.jpg`（**新**，离线预烘极地影像）
- `assets/geo-config.js`（新增 ①-4 段 `POLAR_CONFIG`；`resolutions` 补到 7 项）
- `assets/geo-utils.js`（存储键 `POLAR_MODE` / `POLAR_BASEMAP`）
- `index.html`（引入 css/js、新增 `#polarView` 容器）
- `assets/app.js`（`polarToggle` 开关；与 `view3dToggle` 互斥）
- `assets/geojsonloader.js`（抽出 `_ogvTrackPopups` 供极地地图复用弹窗扩展按钮）
- `service-worker.js`（`CACHE_NAME` `v3.0.7` → **`v3.0.8`**；登记新静态资源）

### 截图（弹窗内点击可放大）

| 北极 · GIBS（默认） | 南极 · GEBCO 离线影像 |
|---|---|
| ![北极](shots/polar-gibs-north.jpg) | ![南极](shots/polar-gebco-south.jpg) |

### 待定

- GEBCO 离线影像的源图只有 1536×222（约 26 km/px），烘成 1024²（8192 m/px）后放大偏糊。
  想更清晰可把 4326 源按纬度切成多条带分别取图再拼（切 4 条 → 约 6.5 km/px）。
- Cesium 3D 的极点俯视预设未做；`cesium-viewer.js:415/423` 里 `Math.cos(lat)` 在极点
  除零的问题也还没修。

---

## 2026-09-19 — v3.0.7：世界副本从数据层下移到渲染层

> 版本号 `v3.0.6` → **`v3.0.7`**。改了 `geojsonloader.js` / `Leaflet.MarkersCanvas.js` /
> `app.js` / `index.html`，新增 `Leaflet.WorldWrap.js`，均属 SW 预缓存资源。

### 起因

`Leaflet.WorldWrap.js` 顶部记的四个代价，全都在真机上出现过：

1. 内存 ×3 —— 45 万点图层尤其致命，最后只能写「点数 > 3000 就不做副本」的妥协
   （`geojsonloader.js` 的 `totalPoints <= 3000` 阈值），于是大图层**平移过去点就消失**；
2. 副本要素混进搜索索引 / 属性表 → 重复计数；
3. 点击副本弹出的坐标是被平移过的值（**456°**），不是真实经纬度；
4. 份数写死 3，与「屏幕上此刻能看到几个世界」无关。

实测锚点（浏览器实测）：`getBounds()` 在平移 2000 / 4000px 后 w 527→1230、e 879→1582
（**不 wrap、线性增长**）；`contains([0, -170])` 返回 `false` → 「点消失」的直接根因；
跨 180° 的线（170E→170W）渲染跨度 **968px**（世界宽 1024px），20° 的线被拉成横跨全球。

### 修复

把「世界副本」从**数据概念**（深拷贝 + 平移 ±360°）下移到**渲染概念**（渲染时整数 k·360°）。
正本数据只存 1 份、坐标永远是 -180~180，副本份数按当前视口算、无上限，行为与瓦片同构：

- **Canvas 点层**（`Leaflet.MarkersCanvas.js` v2.0）：`_redraw` 内按可见 k 循环
  「查询 + 绘制」，零内存增长 → 大图层的副本不再受点数阈值限制；
- **SVG / Canvas 线面**：投影后把 `_rings` 复制 k 份并整体平移像素，`_rawPxBounds` 一并扩展。
  因为 `_parts` 由 `_rings` 裁剪而来，**绘制与命中检测同时生效**，且仍被 renderer 裁剪；
- **DOM 点 / 聚类**（`L.WorldCopyGroup` 池化）：聚类是数据空间算法，只能「一个 k 一份 DOM」，
  但份数由视口决定、按需创建与回收，不再写死 3。

**不环绕的 CRS 自动退化**：极地投影没有 `wrapLng` → `periodProjected()` 为 0 →
所有路径退化为单份（这正是 v3.0.8 极地视图能直接复用的前提）。

### 变更文件

- `assets/Leaflet.WorldWrap.js`（**新**）
- `assets/Leaflet.MarkersCanvas.js`（v2.0，副本走渲染层）
- `assets/geojsonloader.js`（去掉数据层副本；`fixRingCoords` / `fixAntimeridian` 接线）
- `assets/Leaflet.MousePosition.js`（显示前 `normalizeLng`，不再出现 456°）
- `assets/app.js` / `index.html` / `service-worker.js`（引入与预缓存登记）

---

## 2026-09-17 — v3.0.6：修「测量时点击仍被属性悬浮窗吃掉」

> 版本号 `v3.0.5` → **`v3.0.6`**。改了 `geojsonloader.css` / `Leaflet.MarkersCanvas.js` /
> `measure-tools.js`，前两个在 SW 预缓存清单里，故必须 bump。

### 现象

> 「确实能吸附了，但是点击下去后，优先触发的还是悬浮窗，导致点击不了设置点。」

v3.0.5 的屏蔽只写了一半 —— **两条真正的泄漏路径都没堵住**。

### 泄漏一：`pointer-events` 可继承，但「元素自身的声明优先于继承值」

v3.0.5 把 `pointer-events: none` 加在 **pane** 上：

```css
body.ogv-drawing .leaflet-map-pane .leaflet-pane:not(.leaflet-popup-pane) { pointer-events: none !important; }
```

这对**点要素**管用（marker 图标自己没有 `pointer-events` 声明，老实继承 pane 的 none），
但对**线/面要素完全无效** —— 因为它们带了 `.leaflet-interactive`，而

- `leaflet.css`：`path.leaflet-interactive { pointer-events: auto }`
- 本项目 `geojsonloader.css`：`path.hit-area { pointer-events: stroke !important }`

都是**元素自己**的声明。父级的 `!important` 只管父级那个盒子，
**改变不了子元素自身声明的计算值**。实测非绘制态这 528 条路径的 PE 就是 `stroke`。

→ 于是绘制期间点线/面要素照旧可点、照旧弹属性窗，正好压在光标下把落点吃掉。
（吸附不受影响，所以出现「能吸附但点不下去」这种组合现象。）

**改为对 pane + 可交互元素本身各关一次**，且必须带 `!important` 才压得过 `path.hit-area`：

```css
body.ogv-drawing .leaflet-map-pane,
body.ogv-drawing .leaflet-map-pane .leaflet-pane,
body.ogv-drawing .leaflet-map-pane svg,
body.ogv-drawing .leaflet-map-pane path,
body.ogv-drawing .leaflet-map-pane img,
body.ogv-drawing .leaflet-map-pane .leaflet-interactive,
body.ogv-drawing .leaflet-map-pane .hit-area { pointer-events: none !important; }
```

实测：绘制态 530 条路径 PE 全为 `none`，退出后复原成 `stroke`。

### 泄漏二：Canvas 渲染路径是**自己监听 map 事件**的，CSS 根本拦不到

`Leaflet.MarkersCanvas.js` 在 `onAdd` 里挂了
`map.on("click", this._fire)` / `map.on("mousemove", this._fire)`，
自己拿 RBush 做命中检测。CSS 的 `pointer-events:none` 只是让点击**穿透**到
`.leaflet-container`（Geoman 要的正是这个），而 `map` 的 click 照样会触发，于是：

- 命中点要素 → `onFeatureClick` → 弹属性悬浮窗
- 命中聚合簇 → `map.setView()` 直接跳级缩放（落点全乱）
- `mousemove` 命中就把容器光标改成 `pointer`，盖掉 Geoman 的十字准星

**修法**：`_fire` 开头加闸，走 `OGVMeasureTools.isDrawing()`（内部即
`pm.globalDrawModeEnabled()`，只在真的点了绘制工具后为真，不误伤编辑/拖拽/删除模式）：

```js
if (window.OGVMeasureTools && window.OGVMeasureTools.isDrawing()) {
  if (this._map && this._map._container) this._map._container.style.cursor = "";
  return;
}
```

### 顺带

- `pm:drawstart` 时 `map.closePopup()`：进测量模式先把上一个要素的属性窗收掉
  （点击已经穿透了，但留个窗口浮在光标下既看不清落点也容易误解成还能点选）
- `registerCircle()` 里 `openPopup()` 前显式 `setDrawing(false)`：
  圆的「半径/面积 + 输入改半径」弹窗现在也会被 CSS 关掉，
  得保证它在图形画完、绘制标记摘掉之后才需要交互

### 实测（10/10 + 20/20 无回归）

`.workbuddy/artifacts/probe-fix-clickthrough.js`（合成 Canvas 图层精确验闸）+ `verify-5req.js`：

| 检查点 | 结果 |
|---|---|
| 绘制期间 `.leaflet-interactive` PE 全为 none | 530/530 ✅ |
| 绘制期间 `.hit-area` PE 全为 none（压过 `!important stroke`） | 528/528 ✅ |
| 绘制中点在线上：落点成功 **且** 不弹属性窗 | 顶点 0→1，popup=false ✅ |
| Canvas：非绘制态点要素会触发 `onFeatureClick`（基线） | 1 次 ✅ |
| Canvas：绘制态 **不**触发 `onFeatureClick` | 0 次 ✅ |
| Canvas：绘制态不把光标改成 pointer（保住十字准星） | cursor='' ✅ |
| Canvas：绘制态点击仍能落点 | 顶点=1 ✅ |
| 退出绘制后 `ogv-drawing` 撤销、路径 PE 复原为 `stroke` | ✅ |
| 工具条 / 图层控件始终可点 | ✅ |
| v3.0.5 的 20 项全量回归（含圆的半径弹窗输入） | 20/20 ✅ |

## 2026-09-17 — v3.0.5：测量控件五项交互修复（标签放大 / 无级缩放 / 盆地归组 / 测量不点选 / 画圆半径）

> 版本号 `v3.0.4` → **`v3.0.5`**。改了 `geo-config.js` / `index.html` / `app.js` /
> `Leaflet.GeoMarker.js` / `geojsonloader.css` / `service-worker.js`，
> 新增 `measure-tools.js`。前五个都在 SW 预缓存清单里，故必须 bump；
> 新文件已加进 `STATIC_ASSETS`。

### ① 显示标签以后图标变大了

**根因**：点图层的标记有两条渲染路径 —— 不带标签走 `createPointIcon()`（参数当**直径**），
带标签走 `createLabeledMarker()`，而后者写的是 `var d = (iconSize || 8) * 2`（把参数当**半径**）。
调用方两边都传的直径 20，于是开标签后变成 40px。

**改法**：`createLabeledMarker` 的 `d` 取 `iconSize` 原值，与 `createPointIcon` 同口径。

### ② 无级缩放（能停在 2.5 这种中间态）

`MAP_CONFIG` 增 `zoomSnap:0` + `zoomDelta` / `wheelPxPerZoomLevel` / `wheelDebounceTime`。

⚠️ 配套坑：`index.html` 读这些值时**必须用 `!= null` 判断**（新增 `_mapOpt(k, fallback)`）。
`zoomSnap` 的合法值是 `0`，写成 `_MAP_CFG.zoomSnap || 1` 会把 0 弹回 1 —— 等价于没改。

实测：`setZoom(2.5)` → `getZoom() = 2.5`；滚轮 3 → 3.981。

### ③ 盆地图层归到「陆地地理信息」

`盆地 (Evenick2021)` 从「海底基础信息」移入「陆地地理信息」。
随之同步 `docs/static-vector-help.md`（该文档此前与实际清单已脱节，本次整篇按
`window.geoJsonGroups` 重写：8 个可见组、逐组列实际图层名、补「暂未开放」区）。
并把「数据图层清单变动 ⇒ 顺手同步该文档」写进项目 skill（与更新日志同一条流水线）。

### ④ 测量时不点选要素（保留吸附）

新增 `measure-tools.js`：绘制期间给 `<body>` 打 `ogv-drawing`，
CSS `body.ogv-drawing .leaflet-map-pane .leaflet-pane:not(.leaflet-popup-pane){pointer-events:none}`。

**为什么不影响吸附**：Leaflet-Geoman 的顶点吸附是**几何计算**（Snap 模块自己遍历图层几何找最近点），
不依赖 DOM 命中测试 —— 所以屏蔽点击不会削弱吸附到点要素 / 线面折点。
弹出层 pane 已从选择器里排除，属性表 / 弹窗里的按钮照常可点。

### ⑤ 画圆显示/输入半径 + 一键清除

- 画圆时跟随光标显示实时半径读数（`#ogvRadiusChip`）
- 画完自动弹窗：半径 / 面积 + 可直接输入 km 改圆（回车等于点「应用」）
- 工具条新增「清除全部测量」按钮（Geoman 自带的 Removal Mode 只能逐个删）

⚠️ **两个实现坑**：

1. **Geoman 的圆是「点一下定圆心 → 再点一下定半径」，不是按住拖**。
   实时读数不能靠自己记 `mousedown` 的圆心 —— 两次点击之间夹的那次 `mouseup`
   会把圆心清掉，读数永远出不来。改为读 Geoman 内部态
   （`Draw.Circle._layer` / `._centerMarker` / `._layerGroup.hasLayer(...)`），
   `click-click` 与拖动两种流程都能覆盖。
2. **Leaflet 里 `L.Circle = L.CircleMarker.extend({...})`**（`leaflet.js`：`gi = fi.extend`）。
   所以「地理圆 vs 像素圆」**只能写 `instanceof L.Circle`**；
   第一版写的是 `instanceof L.Circle && !(x instanceof L.CircleMarker)` —— 后半段恒为 false，
   导致所有地理圆都被当成像素圆：弹窗把 272060 m 显示成「272060 px」，
   输入 300 也只按 300 像素处理（圆纹丝不动）。

**顺带修的键盘可用性（WCAG 2.1.1，A 级）**：
这份 Geoman 的默认值是 `finishOnEnter:false` / `exitModeOnEscape:false`
（`leaflet-geoman.js` 内 `exitModeOnEscape:!1,finishOnEnter:!1`），
后果是画线/画多边形**只能用鼠标双击或点回起点**才能收尾，Esc 也退不出去 ——
纯键盘用户无法完成一次测量。已在 `app.js` 用 `map.pm.setGlobalOptions(GEOMEN_GLOBAL_OPTS)`
打开「回车结束 / Esc 取消」。二者都只在真的有绘制模式在跑时才生效
（`_handleEnterKey` 先查 `getActiveShape()`、`_handleEscapeKey` 先查 `global*ModeEnabled()`），
不会抢走搜索框等别处的回车/Esc。
⚠️ `addControls()` **不吃**这两个键 —— 工具条选项与全局选项在 Geoman 里是两套配置。

### 实测（20/20）

脚本 `.workbuddy/artifacts/verify-5req.js`（无头 Chrome，真点击/真滚轮）：

| 项 | 检查点 | 结果 |
|---|---|---|
| ① | 圆点图层开关标签尺寸一致 | 20x20 / 20x20 ✅ |
| ① | 内置图标图层（火山）开关标签尺寸一致 | 20x20 → 20x20 ✅ |
| ② | `zoomSnap === 0` / `setZoom(2.5)`→2.5 / `setZoom(4.37)`→4.37 / 滚轮出小数层级 | 4/4 ✅ |
| ③ | 盆地只在「陆地地理信息」；「海底基础信息」已无 | 2/2 ✅ |
| ④ | 未测量时点要素会弹窗（基线）/ 测量中不弹 / 吸附仍开 / 折线能画完 / 退出后标记撤销 | 7/7 ✅ |
| ⑤ | 按钮上图 / 实时读数 / 弹窗是 km 且有面积 / 输入 300 真的变 300 km / 一键清除 | 5/5 ✅ |
| — | 页面无 JS 报错 | ✅ |

## 2026-09-13（j）— v3.0.4：设置面板「已开/总数」徽标计数修准

> 版本号 `v3.0.3` → **`v3.0.4`**。改了 `app.js` / `geojsonloader.js`（都在 SW 预缓存清单里）。

### 现象

> 「高级功能激活后，高级的分组计数里还是显示 0/5，再开一个别的变成 2/5，
> 但是再次进入后变成 0/5，虽然实际上是 2/5。」

### 根因：徽标算的是「恢复前」的状态

徽标读的是 checkbox 的**实时**勾选数，但开关状态是在**面板渲染之后**才恢复的：

- `initToggle()` 是程序化赋值 `cb.checked = x`，**不触发 `change`**
- `clusterToggle` / `labelToggle` 更晚，由 `geojsonloader.js` 恢复

而「高级」组五项默认**全是关的**，于是「渲染时算一次 + 只监听 `change`」
会永久停在 HTML 默认值上：激活高级功能 → 徽标没收到任何通知 → 还是 0/5；
随手拨一个别的 → `change` 触发重算 → 跳成 2/5（这时才第一次算对）；
刷新 → 又回到默认值 0/5。

**同理「显示」组也不准**：默认 `2/6`（cluster + optimizeSearch 写了 `checked: true`），
把聚类关掉刷新，实际 1/6，徽标仍显示 2/6 —— 只是没人注意到。

### 修法（写得稳妥一点）

把刷新收敛成**一个幂等入口**，而不是靠"每个改动点记得触发事件"：

- `requestSubBadges()` —— **rAF 合并**，同一帧内改 20 个开关也只重算一次，重复调用零成本
- 挂进 `window._syncQuickStates()`：快捷区和徽标读的是同一批 checkbox，一处挂钩覆盖所有调用点
- `initToggle()` 在**副作用跑完之后**再同步一次（`premium` 未激活时 `enable()` 会把开关强制取消勾选）
- 高级功能激活成功 / `premiumReset()` / 深色模式预设 / 跨标签 storage 同步 全部补上同步
- `geojsonloader.js` 恢复 cluster / label 后主动触发一次
- 兜底：`<details>` 的 `toggle` 事件**不冒泡但走捕获阶段** → 展开/收起分组时再刷一次，
  保证「只要徽标看得见，它就是准的」
- 对外暴露 `window._updateSubBadges`，其他模块可主动触发

### 实测（29/29）

| 组 | 场景 | 结果 |
|---|---|---|
| A | 干净首访：四个开关组徽标 = 实际勾选数 | 4/4 |
| B | 激活高级功能 → 高级组 1/5 | 5/5 |
| C | 再开深色模式 → 高级组 2/5 | 4/4 |
| D | **刷新后仍是 2/5**（🔴 原为 0/5） | 5/5 |
| E | 关掉聚类刷新 → 显示组 1/6（原来会停在 2/6） | 4/4 |
| F | 展开分组后仍准（toggle 兜底） | 4/4 |
| 健壮 | 无 JS 报错 | 1/1 |

判据不是"等于某个固定数字"，而是**徽标文本 === 该组实际勾选数 / 总数** ——
这样以后加开关也不会漏。脚本：`~/.workbuddy/binaries/node/workspace/badge-audit.js`

## 2026-09-13（i）— v3.0.3：覆盖层记忆修复 + 底图/覆盖层叠放层级归位

> 版本号 `v3.0.2` → **`v3.0.3`**。改了 `geo-config.js` / `index.html` /
> `basemap-manager.js` / `Leaflet.DemRenderer.js`，前三个都在 SW 预缓存清单里。

### 起因

> 「多选图框的图没有被记忆，而且 ETOPO 和 ETOPO 2022 两个图片底图的层级太高了，
> 覆盖层的天地图标注等应该在他上面，现在的情况是这两个图片盖在了底图上。
> 多选图层实际上应该在单选图层上，正常来说都是。」

### ① 🔴 「更多覆盖层」勾选完全不记忆

**现象**：开启「更多底图」后勾选「天地图影像标注 / 地形标注 / UNEP 海岛」，刷新后全没了。
常驻覆盖层（境界、地名标注）反而是好的 —— 所以看上去像「记忆时灵时不灵」。

**根因（两条叠在一起）**：

1. **恢复得太早**。`basemap-manager.js` 比 `app.js` 先加载，恢复覆盖层时
   `#moreBasemapToggle` 还没被 app.js 设成记忆值 → `getVisibleOverlays()` 里
   没有 `moreOverlays` → 紧接着的 `rebuildLayerCtrl()` 把它刚加上的层当
   「隐藏项」摘掉了。等 app.js 的 `layerCtrlToggle.enable()` 再调一次 rebuild
   时它们才可见，但那时已经不在图上了。
2. **被动移除被当成取消勾选**。`L.Control.Layers` 是**逐图层**绑 `add/remove`
   事件的（`onAdd` 里 `layer.on("add remove", …)`），所以 `map.removeLayer()`
   也会触发 `overlayremove` → 收起「更多底图」时记忆被顺手清空。

**修法**：

- 恢复逻辑从「模块初始化时做一次」挪进 `rebuildLayerCtrl()`，每次重建都按
  当前可见集合补回记忆里的覆盖层 —— 顺带解决「更多底图 关→开 自动恢复」
- 摘除隐藏覆盖层时用 `_suspendPersist` 挂起写盘：被动移除 ≠ 用户取消勾选
- `savedOverlayNames` 成为唯一真源，`persistOverlay` 只在状态真变时落盘

### ② 🔴 ETOPO / ETOPO_2022 盖住瓦片覆盖层

`baseImagePane` 原来是 **250**，而瓦片底图与瓦片覆盖层都在 `tilePane` **200**
—— 于是 ETOPO 把「天地图地名标注」「天地图全球境界」整个盖住了。

`L.imageOverlay` 默认落在 `overlayPane(400)`（会压住矢量），当初建这个 pane 就是为了
把它拉下来，但拉到了 250 这个**仍在瓦片之上**的位置。

**修法**：改到 **190**（低于 `tilePane`）。整幅影像底图本来就该在最底层 ——
和瓦片底图同一档，覆盖层（多选）永远在其之上。

### ③ 层级数字搬进配置

`MAP_CONFIG.panes = { baseImagePane: 190, demPane: 350 }`；
`index.html` 只负责按配置建 pane，`Leaflet.DemRenderer.js` 的兜底也改读配置。
改叠放顺序只改 `geo-config.js` 一处。

### 实测（16/16）

| 组 | 场景 | 结果 |
|---|---|---|
| 层级 | `baseImagePane(190) < tilePane(200) < demPane(350) < overlayPane(400)` | 4/4 |
| 层级 | 选 ETOPO → 影像落在 baseImagePane；标注层 pane 层级更高 | 2/2 |
| 记忆 | 常驻覆盖层 勾选 → 写入 → 刷新仍勾选 | 3/3 |
| 记忆 | 更多覆盖层 勾选 → 刷新仍勾选（🔴① 回归） | 3/3 |
| 记忆 | 更多底图 关→开，记忆不丢且自动恢复 | 2/2 |
| 健壮 | 无 JS 报错；干净 profile 下不写多余键 | 2/2 |

脚本：`~/.workbuddy/binaries/node/workspace/diag-basemap2.js`

## 2026-09-13（h）— v3.0.2：localStorage 全量收口到统一存储层 `OGVStorage`

> 版本号 `v3.0.1` → **`v3.0.2`**。改了 `geo-utils.js` / `geojsonloader.js` /
> `basemap-manager.js` / `app.js` / `cesium-viewer.js` / `feature-panel.js`，
> 前两个都在 SW 预缓存清单里，按惯例必须 bump 才能刷新出去。

### 起因

> 「涉及到 localStorage 记忆的那些都排查一下看看有没有问题」

全仓扫出 **21 个 localStorage 键 + 1 个 sessionStorage 键**，散落在 6 个文件里逐处手写
`getItem/JSON.parse/setItem`，没有统一前缀常量、没有异常保护、没有坏值自愈。
定级：**2 个 🔴 / 6 个 🟡 / 6 个 🔵**，用户选择「全部修」。

### 两个 🔴 真 bug

| # | 位置 | 现象 | 根因 |
|---|---|---|---|
| 1 | `geojsonloader.js` `hasSavedLayerState()` | 只调过颜色/透明度也会弹「是否恢复图层」；选「不恢复」还会把调好的设置一起清掉 | 前缀 `dupal_layer_` 是 `dupal_layer_set_` 的**前缀**，误匹配 |
| 2 | `basemap-manager.js` `persistOverlay()` | 覆盖层勾选记忆**整类静默失效**，且再也写不进去 | `JSON.parse` 抛异常被 `catch(ex){}` 吞掉 → 「读-改-写」里读永远失败 |

第 2 条尤其隐蔽：坏值不删掉，`JSON.parse` 每次都抛，异常每次都被吞，
于是覆盖层状态永远停留在第一次写坏的那天。

### 改动：新增 `OGVStorage`（`assets/geo-utils.js`）

挂在 `geo-utils.js`（索引页第 16 行，早于所有业务模块），对外只暴露 getter/纯函数：

```
KEY.*          21 个键名常量（新增键一律 dupal_ 前缀，ogv_ 是历史遗留物理名不能改）
safeGet/safeSet/safeRemove   一律吞异常（QuotaExceeded / Safari 隐私模式）
getBool/getNum              非法值回退默认（Number("abc")=NaN、Infinity 也被挡）
getJSON/setJSON             ⚠️ 解析失败即**删键**+返回兜底 —— 自愈的关键
keysWithPrefix/removeAll/pruneOrphans
clearResettable/clearApp    按本应用前缀清理，绝不碰同域其他页面
dropObsoleteKeys            启动时回收 dupal_premium / dupal_toggle_sectionOpen
```

### 逐文件收口

| 文件 | 改动要点 |
|---|---|
| `basemap-manager.js` | 失效底图名清键、覆盖层坏值自愈 + 失效名过滤写回、wayback release 挡 `NaN`（否则瓦片 URL 拼出 `/NaN/` 整图白屏） |
| `geojsonloader.js` | `hasSavedLayerState` 排除 `dupal_layer_set_`；`clearAllLayerStates` 不再误删用户图层勾选；地图视野加经纬度/zoom 范围校验；新增孤儿键回收（图层改名后旧键残留） |
| `app.js` | `doRefresh()` 的 `localStorage.clear()` → `S.clearResettable()`；`initTheme` **不再固化系统深色偏好**；删掉只写不读的孤儿键 `dupal_premium`；`premiumReset` 补上开关复位；sessionStorage 加防抛封装 |
| `cesium-viewer.js` / `feature-panel.js` | 读写统一走存储层 |

### 清掉的东西（内测阶段不留兼容尾巴）

- `doRefresh()` 原先用 `localStorage.clear()` 按 origin 全清 —— 会连带删掉同域其他页面
  的数据，还会删掉 `dupal_user_layers` 让用户上传的图层在 IndexedDB 里变成永久孤儿。
- `initTheme()` 原先把「首次访问时的系统深色偏好」写进 localStorage 固化成用户选择，
  之后用户改系统主题再也跟不动。现在只预设 checkbox、不落盘。
- `dupal_premium` / `dupal_toggle_sectionOpen` 两个只写不读的孤儿键，启动时清掉。
- `MAP_STATE_KEY` 等已无引用的常量直接删。

### 实测

| 组 | 场景 | 结果 |
|---|---|---|
| 单元 | OGVStorage 15 项（前缀/自愈/数字回退/资产保留/外来键不动） | **15/15** |
| A | 干净首次访问：无报错、不误弹恢复、深色不落盘 | **5/5** |
| B | 脏数据（坏 JSON / 纬度 999 / 失效底图名 / 幽灵键）：全部自愈 | **8/8** |
| C | 只有 `dupal_layer_set_*` → 不弹恢复（🔴1 回归） | **1/1** |
| D | 有真实勾选 → 正常弹恢复 | **2/2** |
| 冒烟 | 勾选持久化 → 刷新弹恢复、底图控件、版本号 v3.0.2 | **7/7** |
| 跨标签 | SAFE 组已同步并生效 / 无回环 / 3D 未被对侧启动 / 定位未被清 | **7/7** |

### 跨标签同步（分级）

新增 `storage` 事件监听（`app.js:1715`）。**值一律以后写入为准** —— 事件本身就是
「对方已经写完」的通知，这一点没有分歧；真正的分歧是**收到后要不要在本页重放
`enable/disable`**：

| 分组 | 开关 | 行为 |
|---|---|---|
| 立即同步 | 深色 / 格网 / 鼠标坐标 / Geoman / 缩放 / 比例尺 / 图例 / 图层控件 / 十字丝 / 搜索优化 / 链接跳转 | 改 checkbox + 重放（纯视觉、幂等） |
| 不参与 | `view3d` `isLocationTracking` `premium` `elevationRead` | 只认存储值，**下次加载生效** |

排除这四个的理由：
- `view3d` —— 会去拉 4.9 MB 引擎并起第二个 WebGL 场景；**更要命的是**
  `cesium-viewer.js:1485` 每次页面加载都把开关强制复位为 `false`，一旦同步，
  两页会互相把对方的 3D 关掉、来回震荡
- `isLocationTracking` —— `clearWatch` 会被别的标签页关掉（等于 A 关了 B 的定位）
- `premium` —— 会弹出激活码对话框；且 `_activated` 是闭包变量，事件里改不了
- `elevationRead` —— 插件 `enable()` 的幂等性未验证

同步只改 `cb.checked` 并直接调 `cfg.enable/disable`，**不回写存储** → 不形成回环
（实测：B 页 `setItem` 调用次数为 0）。

## 2026-09-13（g）— v3.0.1：「浙江适飞区」改为单色蓝填充

> 版本号 `v3.0.0` → **`v3.0.1`**。按约定同一批未提交的改动不二次 bump，这里**破例**：
> 改的是 `assets/geo-config.js`，它在 `STATIC_ASSETS` 预缓存清单里，而本地联调时浏览器
> 已经装过 `v3.0.0`、缓存里存着旧的 config。SW 对同源预缓存是 **cache-first** ——
> `CACHE_NAME` 不变就继续吐旧文件，**F5 看不到这次改色**（这个坑 2026-09-13 已经踩第三回）。

### 起因

> 「浙江适飞区(2026-05-12) 这个图层也改成单色，改成蓝色半透明。」

配置里这条只写了 `source` 与 `selectable`，没写颜色 —— 面要素于是走引擎的默认分支
`colorMode = "sequential"`，按要素序号取色：`getFeatureColorByIndex(0)` = `hsl(0,60%,40%)`
= **rgb(163,41,41) 深砖红**。本图层只有一个要素（`MultiPolygon`），所以看着也是纯色，
但那是「索引取色的副产品」，不是声明出来的。

### 改动

`geo-config.js` ③「社会热点专题 → 陆地地理信息」里补两行：

```js
{
  name: "浙江适飞区(2026-05-12)",
  file: "浙江适飞区_20260512.geojson.gz",
  source: "浙江省交通运输厅 …2026年5月12日…公告",
  selectable: false,
  color: "#1976D2",      // ← 新增
  colorMode: "single",   // ← 新增（钉住：以后数据加要素也还是同一个蓝）
}
```

引擎侧**零改动** —— `color` + `colorMode: "single"` 是既有字段，`getGeoJsonStyle()` 原本就这么读。

### 实测（改前 / 改后）

| | 填充色 | 填充不透明度 | 描边 |
|---|---|---|---|
| 改前（sequential 第 0 号） | `rgb(163,41,41)` 深砖红 | 0.45 | `#555` @ 0.8，weight 1 |
| 改后（single） | **`rgb(25,118,210)` `#1976D2` 蓝** | **0.45** | 不变 |

- **0.45 就是「半透明」的来源**：引擎对面要素的填充有硬上限 `fillOpacity = Math.min(layerOpacity, 0.45)`
  （`geojsonloader.js` 的 `getGeoJsonStyle()`），默认 `layerOpacity` 0.8 → 填充恒为 0.45。
  想更淡就在图层设置弹窗里拉低透明度（会**同时**压低描边），或在配置里加 `defaultOpacity`。
- **描边仍是全局 `#555`**：全站所有面图层共用这一个描边色，本轮不动它。若要把这片区的
  外轮廓也改成蓝色，需要给引擎加一个 `strokeColor` 之类的字段（**待定**，未做）。

### 截图（弹窗内点击可放大）

![浙江适飞区(2026-05-12) 单色蓝半透明填充，z7.4](shots/zj-zone-blue.jpg)

> 底图纹理仍可透出，四周非适飞空域留白 —— 这就是 45% 填充的实际观感。
> 用 JPEG 是因为同一张图 PNG 有 1.17 MB，压到 78 质量后 **136 KB**。

### 变更文件

- `assets/geo-config.js` —— 「浙江适飞区(2026-05-12)」加 `color` / `colorMode`
- `service-worker.js` —— `CACHE_NAME` v3.0.0 → **v3.0.1**（破例 bump，理由见引言）
- `docs/shots/zj-zone-blue.jpg` —— **新增**截图（需 `git add`）
- `docs/CHANGELOG.md` / 项目记忆

---

## 2026-09-13（f）— v3.0.0：配置与引擎开始分离，底图清单收进 `geo-config.js`

> 版本号 **v3.0.0**。这次动的是**加载链的骨架**：`index.html` 少了 940 行、新增
> `assets/basemap-manager.js`、`cesium-viewer.js` 的底图 `switch` 整段删除。浏览器里
> 跑过旧版本的必须先换 `CACHE_NAME`，否则 Service Worker 仍吐旧 `index.html`。
> 从这一版起定调：**数据和设置归配置，引擎只认字段**。

### 诉求

> 「3.0.0 版本开始，底图控件里的图层也放进 config 里，只留兜底的 ArcGIS 影像兜底，
> 其他的都搬运进 config。其他应该放进配置里的也这么做。」

此前 `geo-config.js` 已经收下了图层清单、地名表、站点标题与主题色，但**底图仍是硬编码**：
30 个底图 / 8 个覆盖层的 URL 与参数写在 `index.html` 里，3D 那边又在 `cesium-viewer.js`
里**照抄了一份 `switch`**（同样的底图，两份定义）。改一个 maxZoom 要改两处，加一个底图
要改三处 —— 这正是「配置式定制」最该消掉的东西。

### 结果

| | 改前 | 改后 |
|---|---|---|
| `index.html` | 1788 行 | **857 行** |
| 底图定义位置 | `index.html` 内联 940 行 | `geo-config.js` 的 `BASEMAP_CONFIG` |
| 3D 底图映射 | `cesium-viewer.js` 里 90 行 `switch` + 覆盖层硬编码表 | 一行委托，读同一份 `cesium` 描述 |
| 天地图 token | `index.html` 顶层常量 | `SITE_CONFIG.tiandituToken` |
| 初始视野 | `setView([32,107], 3)` 写死 | `MAP_CONFIG.center / zoom` |
| 硬编码图层 | 全部 | **只剩 1 个**：ArcGIS World_Imagery 影像兜底 |

### 新增文件：`assets/basemap-manager.js`（底图引擎）

从 `index.html` 整段搬出的底图逻辑，改为**纯配置驱动**：把描述变成 Leaflet 图层
（`BUILDERS`）、建图层控件、管底图/覆盖层本地记忆、驱动 Esri 历史影像时相条、
给出 2D→3D 的 ImageryProvider 映射。它**不含任何图层名与 URL**。

唯一硬编码是 `FALLBACK`（ArcGIS World_Imagery），四个场景都用它：
配置为空 / 语法写坏 / `defaultBasemap` 不存在 / 3D 那条没写 `cesium`。
宁可退回一张固定影像，也不能给用户白屏。

### `BASEMAP_CONFIG` 结构

```js
window.BASEMAP_CONFIG = {
  defaultBasemap: "ArcGIS-海洋",     // 无本地记忆时选中谁
  defaultSubset: [...],              // 「更多底图」关闭时控件里显示哪些
  boundary: tdt("世界境界", "ibo_w", ...),  // 共享国界层，被 attachBoundary 引用
  baseLayers:   [ /* 30 条，数组顺序 = 控件显示顺序 */ ],
  overlays:     [ /* 2 条常驻覆盖层 */ ],
  moreOverlays: [ /* 6 条，开「更多底图」才出现 */ ],
};
```

每条底图靠 `kind` 决定渲染方式，配套字段如下（字段说明表已写进配置文件头部）：

| `kind` | 用途 | 专属字段 |
|---|---|---|
| `tianditu` | 天地图瓦片（影像/矢量/地形/各类标注/境界） | `service` |
| `arcgis` | ArcGIS Online 瓦片 | `serviceName`、`labelServiceName` |
| `wms` | GEBCO / EMODnet 等 WMS | `url`、`layers` |
| `tile` | 通用 XYZ | `url` |
| `imageWorldCopy` | 整幅影像（自动跨 180° 复制三份） | `url`、`bounds` |
| `wayback` | Esri 历史影像（release 由时相条动态写） | `tileBase`、`configUrl`、`fallbackRelease` |
| `esriFeature` | ArcGIS FeatureLayer（UNEP-WCMC 海岛） | `url`、`style` |

通用字段：`options`（透传 Leaflet）、`maxZoom`/`maxNativeZoom`/`minNativeZoom`/`opacity`/`pane`
（常用项简写）、`attribution`、`attachBoundary`（在上面叠国界）、
`cesium`（3D 用哪种 provider：`tianditu` / `urlTemplate` / `wms` / `osm` / `wayback`）。

同源重复的条目用**配置里的工厂函数**压掉：`tdt()` / `arcgis()` / `gebco()` / `etopo()` /
`esriIsland()`。13 个 GEBCO 底图因此各占一行，而不是各占 7 行。

### 沿途发现并处理的三件事

1. **`ref` 引用型条目被判成非法**（自测抓到）。`buildOne()` 原先先校验 `kind` 再判 `ref`，
   而 `{ name:"天地图全球境界", ref:"boundary" }` 天生没有 `kind` → 直接被丢，覆盖层
   少了一个、控件里也点不到。改判序即可。`findDescriptor()` 同样要顺着 `ref` 取
   `cesium` 描述，否则该覆盖层在 3D 里叠不上。
2. **「天地图全球境界」与 `attachBoundary` 底图共用同一实例** —— 这是**既有行为**，本次
   特意保留并在配置里写明。Leaflet 同一图层不会重复上图，于是那个复选框天然就是
   「国界显隐」开关：选中 ArcGIS/OSM 底图时它自动呈选中态，取消勾选会把国界从底图上摘掉
   （切走再切回底图会恢复）。测试里已单列一条断言锁住这个语义。
3. **Macrostrat 的 3D 瓦片 x/y 写反了**（顺手修正）。2D 用 `{z}/{x}/{y}.png`，3D 那份却写
   成 `{z}/{y}/{x}.png` —— `UrlTemplateImageryProvider` 三个占位符都认，本来不需要换序。
   现在 2D/3D 共用同一个模板。

### 验证（无头 Chrome 实测，共 71 项断言全过）

| 用例 | 覆盖 | 结果 |
|---|---|---|
| `regress-basemap.js` | 构建数量（30/2/6）、控件条目、切底图、勾覆盖层、`ref` 共用、更多底图展开、时相条（196 个时相）、3D provider 映射 | **41/41** |
| `regress-3d-basemap.js` | 真进 3D：初始 ArcGIS-海洋 → 切天地图影像 → 切 GEBCO2025 → 勾覆盖层多叠一层 | **6/6** |
| `regress-popup-buttons.js` | 四条渲染路径（SVG 面/线、DOM 点、Canvas 点）的缩放至 + 详情 | **24/24** |
| `regress-esri-buttons.js` | esri 海岛弹窗：16 行属性 + 缩放 + 重开 + 图层名 + 详情 | 全过 |

页面报错 0 条。

### 变更文件

- `assets/basemap-manager.js` —— **新增**（底图引擎，配置驱动）
- `assets/geo-config.js` —— 新增 `MAP_CONFIG` / `BASEMAP_CONFIG` 两段 + 字段说明；
  `SITE_CONFIG` 增 `tiandituToken`；文件头「四段」改「六段」
- `index.html` —— 1788 → **857 行**；删掉整块底图定义/控件/时相条；初始视野与 token 读配置；
  接入 `basemap-manager.js`
- `assets/cesium-viewer.js` —— 删除底图 `switch`（90 行）与覆盖层硬编码表，改为委托
  `BasemapManager`，兜底仍是 ArcGIS 影像
- `service-worker.js` —— `STATIC_ASSETS` 加 `basemap-manager.js`；`CACHE_NAME` → **v3.0.0**
- `README.md` / `docs/cesium-3d-integration.md` —— 补新模块与「改配置不改引擎」的说明


## 2026-09-13（e）— 修掉「点要素缩放至失效 + 部分面要素详情打不开」：弹窗按钮改事件委托

> 版本号 **v2.6.3**。同日第四条未发布版本仍要 bump：`geojsonloader.js` / `index.html`
> 都被浏览器缓存过，`CACHE_NAME` 不变 Service Worker 就继续吐旧文件。

### 现象

- **点要素的「⚲ 缩放至」点了不动**（地图毫无反应），「📋 详情」正常。
- **部分面要素的「📋 详情」点了没反应** —— 不是全都不行：同一个面**第一次点正常，
  之后（第 2 次起）按钮就全废**；「缩放至」同样。

### 根因：按钮的 `onclick` 挂在「随时会被重写的 DOM」上

原实现是 `map.on("popupopen")` 里给两个按钮挂 `onclick`。这条链有两个断点：

**断点 1 —— 内容重渲染会换掉按钮元素。** Leaflet 复用同一个 Popup 对象时，
`setContent()` / `update()` 会重写 `_contentNode.innerHTML`，重渲染出来的按钮是**一批
全新元素**，不带任何 `onclick`；而 popup 还在图上，`openOn()` 走 `map.addLayer()` 会命中
`hasLayer` 直接 `return` —— **`popupopen` 不会二次触发**，连「补挂」的时机都不存在。

**断点 2 —— 一次点击开了两次窗。** SVG 面/线路径的 click 处理器里写的是
`layer.bindPopup(content, {maxWidth:300}).openPopup()`，而 `bindPopup()` 自己就会把
`click → _openPopup` 装到 layer 上，于是同一次点击：

```
click → 业务处理器：bindPopup(新 Popup) → openPopup() → onAdd → update()      ← 第 1 次渲染，接线成功
      → 自动 _openPopup：openPopup() → _prepareOpen() → update() → 重写 innerHTML ← 第 2 次渲染，onclick 被抹掉
```

popup 已经在图上，第二次 `openOn` 不再触发 `popupopen`。实测（`diag-poly-micro.js`，1全球洋壳）：

| | 第 1 次点击 | 第 2 次点击 |
|---|---|---|
| `setContent` / `openOn` / `_updateContent` 次数 | 1 / 1 / 1 | 1 / 1 / **2** |
| 按钮 `onclick` | `function` | **`object`（null）** |

**根因 3 —— esri FeatureLayer 复用同一个弹窗。** UNEP-WCMC 全球海岛走 Leaflet 自带的
`bindPopup`，只在首次打开时 `popupopen` 一次；之后换要素只更新内容，同一个弹窗对象被
复用 → 同样抹掉 `onclick`，而且要素引用还会**停在第一个要素上**（点 B 详情出来的是 A）。

### 根因：Canvas 点要素的「要素」没有几何

Canvas 路径（>3000 点）里 `featuresArray` 的元素只有 `{lat, lng, color, _idx, properties}`，
**没有 `geometry`**。而「缩放至」走 `GeoUtils.computeBounds()`，它读的是
`f.geometry.coordinates` → 拿不到就返回 `null` → `fitBounds` 不执行 → 按钮看着像死的。
同一个原因也让 3D 的 `CesiumViewer.flyToFeature()` 失效（它开头就是
`if (!feature || !feature.geometry) return false`），只是以前没人报。

### 修复

**① 弹窗按钮改「事件委托 + 点击时现取要素」**（`geojsonloader.js:648-736`）

```js
var _popupByEl = new WeakMap();               // 弹窗容器元素 → popup 对象
map.on("popupopen", e => _popupByEl.set(e.popup.getElement(), e.popup));

document.addEventListener("click", ev => {   // 单一委托监听，按钮有没有 onclick 都无所谓
  var btn = ev.target.closest(".popup-ext-btn[data-act]");
  var popup = _popupByEl.get(btn.closest(".leaflet-popup"));
  var target = resolvePopupTarget(popup);     // ← 每次点击现解析：_featureRef → _source.feature
  ...
});
```

关键点：**弹窗容器元素（`.leaflet-popup`）在整个 Popup 生命周期内是同一个**，
`setContent()` 只换它内部的内容 —— 所以 element → popup 的映射不会因重渲染失效；
要素则**每次点击现解析**，于是拿到的一定是「最新一次点击」的要素（顺带修掉根因 3 的错位）。

**② 新增 `openFeaturePopup()`，取代 `bindPopup().openPopup()`**（`geojsonloader.js:743`）

每次点击新建独立 Popup 再 `openOn(map)`，刻意不走 `layer.bindPopup()` ——
从根上消除「一次点击两次开窗」。SVG 面/线 4 个调用点（`1287 / 1327 / 1362 / 1400`）全部换掉。

**③ Canvas 补 `Point` 几何**（`geojsonloader.js:1038`）：把要素包成
`{ properties, geometry:{type:"Point",coordinates:[lng,lat]}, _featureIndex, _fileName }` 再交给弹窗，
「缩放至」与详情面板的图表（读 `feature.geometry`）同时受益。

**④ 聚类分支去掉多余的一次 `marker.openPopup()`**（`geojsonloader.js:1099-1117`）：
`bindPopup` 装的 `_openPopup` 本来就是负责开窗的那个，再手动开一次只让 `update()` 白跑一遍。

**⑤ esri 图层名顺手贴到子图层**（`index.html:960`）：`_source` 是 esri 按视口动态生成的子图层，
在渲染时把 `_ogvLayerId/_ogvLayerName` 贴上，详情面板才有「UNEP-WCMC超小海岛」这类标题
（试过监听 `layeradd` —— esri 的内部 add 路径不经过 `FeatureGroup.addLayer`，不触发）。

### 验证

行为回归 `.workbuddy/artifacts/regress-popup-buttons.js`：每条路径跑 3 轮，
每轮**真实点击要素 → 点「缩放至」看视图是否真动 → 重新开窗 → 点「详情」看面板是否真开**。
（不再查 `onclick` —— 委托实现本来就没有 `onclick`，查它只会得到假阴性。）

| 渲染路径 | 图层 | 缩放至 | 详情 |
|---|---|---|---|
| SVG 面 | 1全球洋壳 GlobalOceanicCrust | 3/3 ✅ | 3/3 ✅ |
| SVG 线 | 洋中脊和转换断层 MOR&TF | 3/3 ✅ | 3/3 ✅ |
| DOM 点（聚类关） | 火山 volcanos | 3/3 ✅ | 3/3 ✅ |
| Canvas 点（>3000） | 海底地名点 Gazetteer_point | 3/3 ✅ | 3/3 ✅ |
| **合计** | | **24/24 通过，页面报错 0** | |

另外两项：
- **聚类开启（默认态）**下 DOM marker：弹窗 ✅、缩放 6→14 ✅、重开 ✅、详情 ✅（`regress-cluster-marker.js`）
- **esri FeatureLayer**（UNEP-WCMC超小海岛，马尔代夫 zoom 11）：
  弹窗 16 行 ✅、缩放 11→14 ✅、重开 ✅、图层名 `UNEP-WCMC超小海岛` ✅、详情 ✅（`regress-esri-buttons.js`）

### 变更文件

- `assets/geojsonloader.js` — 弹窗按钮改事件委托（`_popupByEl` + `resolvePopupTarget`）、
  新增 `openFeaturePopup()`、Canvas 补 Point 几何、聚类分支去掉重复 `openPopup()`
- `index.html` — esri `createIslandLayer` 给子图层贴图层 id/名
- `service-worker.js` — `CACHE_NAME` → **v2.6.3**

---

## 2026-09-13（d）— 弹窗改为「数据值一律按纯文本渲染」，修掉火山弹窗按钮错位

> 版本号 **v2.6.2**。同日第三条未发布版本仍要 bump，理由与上一条相同：
> `geo-utils.js` / `geojsonloader.js` 都已被浏览器缓存过，`CACHE_NAME` 不变就继续吐旧文件。

### 现象

点「火山 volcanos」的点要素，弹窗里 **「⚲ 缩放至」「📋 详情」跑到错误位置**，
控制台另有一条 `http://www.volcano.si.edu/ge/gvplogo.png` 的 `ERR_NAME_NOT_RESOLVED`。

### 根因：数据字段里的 HTML 被当成标记解析了

数据侧：`volcanos.geojson` 的 `LAYER` 字段整段是 KML 导出的 HTML

```html
<table border="0" …width="320"><tr…><a href="http://www.volcano.si.edu/">
<img src="http://www.volcano.si.edu/ge/gvplogo.png" width="227" height="43" /></a>…
<tr align="center"><td colspan      ← 到此为止，被 DBF 的 255 字符上限截断，标签从未闭合
```

1293 个要素的这个字段**取值完全相同**（同一段样板 HTML，255 字符全部用满）。

代码侧：`geo-utils.js` 的 `buildPopupContent` 把属性值直接拼进 `innerHTML`：

```js
return `<tr><td>${k}</td><td>${val}</td></tr>`;   // ← val 是数据，这里被当成了标记
```

浏览器于是照 HTML 解析，实测三个后果：

| 后果 | 实测证据（修复前） |
|---|---|
| 未闭合标签「吃掉」其后的标记 | `.popup-ext-btn-wrap` 的祖先链 = `TD < TR < TBODY < TABLE < …` —— **按钮被塞进了表格单元格** |
| 连带吞并后续内容 | `LAYER` 单元格文本 = `GM_TYPEUnknown Point FeatureKML_FOLDER…📂 火山 volcanos⚲ 缩放至📋 详情` |
| 外链真的被请求 | 弹窗内 `<img>` 数 = 1，非本机外部请求 1 条（http 明文，DNS 失败） |

量化指标：按钮中心相对弹窗中心偏移 **33px**，且 `wrapInsidePopup = false`。这就是
「位置不对」的全部来源 —— 与上一条（v2.6.1）的 `popupopen` 时序问题是**两回事**。

### 修复：把「数据不是代码」做成渲染不变量

在唯一的弹窗内容入口 `geo-utils.js`（10 个调用点全汇聚于此）改渲染方式：

1. **值一律转义**（`escapeHtml`），字段名、图层名、标题同理；
2. 含标签的值**先剥成可读文本**再转义 —— 行内标签（`b/i/span/a…`）直接去掉不留空格
   （否则 `<b>粗体</b>说明` → 「粗体 说明」），块级/表格标签用空格分隔
   （否则 `<td>a</td><td>b</td>` 会粘成「ab」）；
3. 折叠空白（数据里的换行只会把弹窗撑高）；
4. **剥完全是空的字段整行不渲染** —— 火山那个 `LAYER` 字段正是这种纯样板，自动消失；
5. 超长值截断到 200 字符（完整值进 `title`，悬停可看，或点「详情」）。

同类问题一并收口：`geojsonloader.js` 的 `_getLabelText` / `_bindPermanentLabel` 也把
数据字段喂给了 `innerHTML`（`bindTooltip(String)` 与 divIcon 的 `html`），加了
`_escapeLabelText` 转义，标签与悬浮提示不会再把 `&`、`<` 当标记。

**未采用**：不改数据（把 `LAYER` 从 gz 里删掉）—— 同类数据以后还会来，修渲染层才是一次性到位的；
也不做「弹窗内容变化后重算位置」的补丁，因为转义后已不存在异步撑大布局的路径。

### 新增配置：`layer.popup`（`geo-config.js`）

按项目约定，动引擎就补一个配置字段，让下一个同类数据只改配置：

```js
{ name: "火山 volcanos", file: "volcanos.geojson", labelField: "NAME",
  popup: { hideFields: ["FID", "KML_FOLDER"], maxValueLength: 200, titleField: "NAME" } }
```

三键全部可省。`geo-utils.js` 按 `file` 从 `window.geoJsonGroups` 惰性建索引查找
（不逐调用点加参数 —— 10 个调用点挨个加参数迟早漏一个）。同时删掉了 `geo-utils.js` 里
那个只剩空壳的硬编码 `POPUP_FIELD_CONFIG`（按图层名写在引擎里，违反「设定都在 `geo-config.js`」）。

### 顺带

- `<summary>⚙️ 地图设置</summary>` → **`⚙️ 设置`**（`index.html:185`）。
  上一条记录里曾判断它「已是目标形态、无需改动」—— 那是理解偏差：用户要的是改措辞，不是怀疑缓存。

### 验证

单测（`.workbuddy/artifacts/verify-popup-render.js`，Node 直跑 31 项）覆盖截断 HTML、
外链图片、`&`/`<` 转义、长值截断、三个配置键、空属性返回 null 等，**31/31 通过**。

浏览器实测（`verify-popup-markup.js`，火山图层）：

| 指标 | 修复前 | 修复后 |
|---|---|---|
| 按钮祖先链 | `TD < TR < TBODY < TABLE < …` | `DIV.feature-popup < …` |
| 按钮中心偏移 | 33px | **0px** |
| 按钮完整落在弹窗内 | false | **true** |
| 弹窗内 `<img>` 数 | 1 | **0** |
| 弹窗内嵌套 `<table>` 数 | 2 | 1 |
| `LAYER` 行 | 吞并后续全部内容 | 整行不渲染 |
| 页面报错 / 非本机外部请求 | 1 / 1 | **0 / 0** |

既有三套回归（静态配置等价、站点配置、图层树+尺寸）与弹窗按钮端到端
（Canvas + DOM 两条路径各 7 项）**全绿**；普通图层文本（中文、网址、`_featureIndex`）
完整无变化，标签开启后无 HTML 实体残留。

### 变更文件

- `assets/geo-utils.js` — 弹窗渲染重写（转义 / 剥标签 / 折叠空白 / 截断）+ `getLayerPopupConfig`，
  移除 `POPUP_FIELD_CONFIG`
- `assets/geojsonloader.js` — 新增 `_escapeLabelText`，`_getLabelText`、`_bindPermanentLabel` 转义
- `assets/geo-config.js` — 字段说明表补 `popup` 行（未给任何图层加配置，纯能力开放）
- `index.html` — `<summary>` 文案改为 `⚙️ 设置`
- `service-worker.js` — `CACHE_NAME` → **v2.6.2**

---

## 2026-09-13（c）— 修复点要素弹窗「缩放至 / 详情」按钮失效

> 版本号 **v2.6.1**。纯缺陷修复，无界面变化。
> 之所以在上一条（v2.6.0，同日未发布）之后仍要再 bump：浏览器已缓存过 v2.6.0 的
> `geojsonloader.js`，而 Service Worker 对同源预缓存资源是 **cache-first** ——
> `CACHE_NAME` 不变就会继续吐旧文件，普通刷新看不到修复。

### 现象

点要素弹窗里的 **「⚲ 缩放至」「📋 详情」两个按钮点了没反应**。
不是所有点图层都这样：小图层（如火山，1293 点）正常，大图层（如 4.5 级以上地震
2024–2026、PBDB 等）失效。

### 根因

`geojsonloader.js` 的 **Canvas 渲染分支**（要素数 > 3000）里，弹窗是手工创建的：

```js
var popup = L.popup({ maxWidth: 300 })
  .setLatLng(latlng)
  .setContent(content)
  .openOn(map);            // ← 就是这一行
popup._featureRef = f;     // ← 赋值发生在这里，已经晚了
popup._ogvLayerId = checkboxId;
```

`openOn(map)` 内部走 `map.addLayer(popup)`，而 Leaflet 的 `Popup.onAdd()` 会
**同步** `fire("popupopen")`。也就是说 —— **`popupopen` 事件在这三行赋值之前就已经跑完了**。

而按钮接线处理器（`map.on("popupopen")`）正是在那一刻去读要素引用：

```js
var feature = popup._featureRef;      // undefined —— 还没赋值
if (!feature && popup._source) { ... } // _source 也不存在：这个 popup 不是 bindPopup 出来的
if (!feature) return;                  // ← 静默退出，两个按钮没挂上 onclick
```

DOM marker 路径（≤3000 点）之所以侥幸没事：它走 `marker.bindPopup(content)`，
`popupopen` 时 `popup._source` 就是 marker，`marker.feature` 与 `marker._ogvLayerId`
都已提前挂好，所以能正常解析出要素。

### 修法

把赋值挪到 `openOn` **之前**（先备好引用，最后再打开）：

```js
var popup = L.popup({ maxWidth: 300 }).setLatLng(latlng).setContent(content);
popup._featureRef = f;
popup._ogvLayerId = checkboxId;
popup._ogvLayerName = layerDisplayName || "";
popup.openOn(map);        // 现在事件触发时引用已经就位
```

全库其余 `.openOn(` 调用点（`Leaflet.DemRenderer` / `Leaflet.ElevationQuery`）已核查：
不使用 `popup-ext-btn`，无同类隐患。

### 验证

无头浏览器实测，覆盖两条渲染路径：

| 断言 | Canvas（地震，>3000 点） | DOM marker（火山，1293 点） |
| --- | --- | --- |
| 走的确实是该渲染路径 | canvas>0 且无 marker ✓ | marker>0 ✓ |
| 弹窗含两个按钮 | ✓ | ✓ |
| 「缩放至」已绑定 `onclick` | `function` ✓（修复前为 `undefined`） | `function` ✓ |
| 「详情」已绑定 `onclick` | `function` ✓（修复前为 `undefined`） | `function` ✓ |
| 真实点击「详情」→ 面板打开 | ✓ | ✓ |
| 真实点击「缩放至」→ 弹窗关闭 | ✓ | ✓ |

静态等价性、站点配置、图层树与图标尺寸三套既有回归全绿。

## 2026-09-13（b）— `geo-config.js` 收归为唯一配置入口，并开放站点级配置

> 版本号 **v2.6.0**。本条**取代同日上一条的「引擎 / 清单」分层方案** —— `layers.js`
> 已合并回 `geo-config.js` 并删除。
> 之所以仍要 bump：本次**删除了 `STATIC_ASSETS` 里的文件**，必须让 `CACHE_NAME` 变化
> 才能触发缓存重建，否则老缓存会继续按旧清单取 `layers.js`。
> 界面上无变化（`SITE_CONFIG` 默认全 `null`，等于完全不介入）。

### 起因

上一条把图层清单从 `geo-config.js` 拆到 `layers.js`。用户随后指出这件事的边界划错了：

> 「`geo-config.js` 实际上就是配置文件，其他更多的是说明，地名表也是一样的……
> 因为要定制，那就会有除了图层以外的东西，所以不需要单独做 `layers.js`」

也就是说 —— **定制的最小单位是「一整份配置」（图层 + 主题 + 标题），而不是只有图层**。
按「图层」这一个维度切分，切出来的两半仍然是同一类东西（都是配置），
反而多出一个文件。于是：

1. `layers.js` 合回 `geo-config.js`，它成为**唯一配置入口**；
2. 顺手把 `geojsonloader.js` 里残留的图层名硬编码清干净，兑现「所有设置都在配置里」；
3. 把用户下一阶段要做的**主题色 / 标题**做成真实可用的配置段（而不是留个注释占位）。

### ① `geo-config.js` 四段结构

| 段 | 内容 |
| --- | --- |
| ① `SITE_CONFIG` | 站点级：标题、品牌色（**本次新增**） |
| ② 路径配置 | `geoJsonBasePath` / `geoJsonCosPath` / `geoJsonPrimaryPath` / `geoJsonFallbackPath` |
| ③ 图层清单 | `window.geoJsonGroups`（原 `layers.js` 内容原样搬回） |
| ④ 地名注册表 | `window.PLACE_REGISTRY` |

```js
window.SITE_CONFIG = {
  title: null,          // null = 沿用 index.html 的 <title>
  brandColor: null,     // null = 沿用 CSS 默认绿 #99cc99
  brandColorDark: null, // null = 自动按「对白提亮 35%」推导
};
```

`brandColor` **只**注入 `--c-green` / `--c-green-hover` / `--c-statusbar`
（即 `--accent`、面板描边、开关滑块、手机状态栏），**绝不碰 `--c-green-text-strong`** ——
文字色有自己的 WCAG 约束（`#99cc99` 在白底仅 1.8:1，远低于 AA 的 4.5:1），
品牌色再好看也不能拿来当小字色。

### ② 清掉 `geojsonloader.js` 的图层名硬编码

| 位置 | 原内容 | 处理 |
| --- | --- | --- |
| `:557` | `fileName === "volcanos.geojson"` → 点半径 5 | 删除 |
| `:1516-1518` | `hotspots.json` / `volcanos.json` / `hydrothermal_vents.geojson` → `colorMode="single"` | 删除分支，改由配置 `colorMode` 承担（三个图层已各自补上） |

改后 `grep 'fileName === "'` 为 **0 处**。

### ⚠️ 过程中发现：那条「火山半径 5」其实是死代码

排查硬编码时顺带发现，**它从来没有生效过**：

- 所有点图层都经 `L.GeoMarker.createPointMarkerByType()` 渲染成**图标标记**，
  `Leaflet.GeoMarker.js` 里 `circleMarker` 出现 **0 次**；
- 而 Leaflet 的 `style` 选项**不作用于 marker**（只作用于 `Path`），
  所以 `getGeoJsonStyle()` 返回的 `radius` 根本没机会被画出来；
- Canvas 路径同样写死（`Leaflet.MarkersCanvas.js:391` 的 `ctx.arc(..., 8, ...)`）。

**真正生效的点尺寸旋钮是 `iconSize`**，默认 20（`layerIconSizeMap[id] || 20`），
此前只能在图层设置弹窗里改。因此本次新增 `layer.iconSize` 配置字段：
在图层树构建时作为默认值写入，用户在弹窗里的设置会覆盖它。
火山图层**没有**补 `iconSize`（保持 20，视觉与改前一致）。

### 两个 CSS 优先级的坑（都已修）

1. **注入的 `<style>` 会被 `main.css` 压掉。**
   `geo-config.js` 在 `<head>` 里比 `main.css` 的 `<link>` **更早**执行，
   此刻 link 尚未解析，`document.head.appendChild(style)` 注入的样式排在它**前面**
   —— 同优先级（都是 `:root`，0-1-0）下**后写的 `main.css` 胜出**，品牌色完全不生效。
   → 选择器抬高一档：`:root:root` / `:root[data-theme="dark"]`（0-2-0），不再依赖插入顺序。
2. **抬高后浅色规则在深色下也会生效**，把 `main.css` 的深色 `--c-statusbar: #111111`
   一并压掉。→ `--c-statusbar` 单列一条 `:root:not([data-theme="dark"])`，只在浅色写。

> 反面做法：不能改用 `documentElement.style`（内联样式）。它优先级高于一切选择器，
> 会把深色取值**一并**压掉，深色主题下仍是浅色品牌色。

### 实测

| 项 | 结果 |
| --- | --- |
| 静态等价 | 路径 4 项、`PLACE_REGISTRY` 6 条**完全一致**；`geoJsonGroups` 分组 10→10、图层项 68→68，**差异仅 3 处纯新增 `colorMode`** |
| 图层树 DOM | `details.layer-group` 8、`.layer-item` 59（与改前一致） |
| 站点配置未配置态 | 标题不变、不注入样式、`--c-green` 仍为 `#99cc99` |
| 站点配置 `#2f9e7f` | 浅色 `--c-green` / `--accent` / `--c-statusbar` / `theme-color` meta 全部 `#2f9e7f`；深色自动 `#78c0ac`；深色 `--c-statusbar` 保持 `#111111`；两档 `--c-green-text-strong` 均未被污染 |
| `iconSize: 14` | 渲染尺寸**精确为 14px**（默认 20） |
| 控制台 | 页面报错 0 |

### 变更文件

- `assets/geo-config.js` —— 131 → **607 行**（合并清单 + 新增 `SITE_CONFIG` 段与主题注入器 + 新增 `iconSize` 字段说明）
- `assets/layers.js` —— **删除**
- `assets/geojsonloader.js` —— 删除 2 处图层名硬编码；新增 `POINT_RADIUS_DEFAULT` 常量、`layerConfig.iconSize` 读取
- `index.html` —— 移除 `layers.js` 引用
- `service-worker.js` —— `STATIC_ASSETS` 移除 `layers.js`；`CACHE_NAME` `v2.5.0` → **`v2.6.0`**

---

## 2026-09-13 — `geo-config.js` 拆成「引擎 / 清单」两层

> 版本号 **v2.5.0**。本版无界面变化，是**为后续「数据托管 + 定制交付」铺路的架构分层**。
> 功能与 v2.4.0 完全一致。
>
> ⚠️ **本方案已于同日被上一条（b）取代** —— `layers.js` 已合并回 `geo-config.js`
> 并删除。此条保留作过程记录，勿按它去找 `layers.js`。

### 起因

平台后续要做两件事：**别人把数据放上来**（数据托管）和**给客户交付独立站点**
（定制化 / 平台迁移）。盘整现状后发现三个断点：

| 断点 | 现状 |
| --- | --- |
| 无服务端 | 全站只有一次 `fetch("service-worker.js?")` 做版本检查，数据入驻全靠人肉流水线 |
| 无租户隔离 | 一套配置 = 一个站，做定制只能 fork 整个仓库 |
| 无计量交付 | 授权是硬编码 5 个激活码，发一个码要改代码重新部署 |

其中**最关键、也是三条路共同的必经关口**，是「图层清单」还写死在源码里 ——
导致「加一个图层」= 改代码 + 提交 + 部署，数据给了别人，上架能力却没给别人。

本版先只做这一步：**把清单从代码里搬出来**。

### 做法

按「数据 / 逻辑」分成两个文件，`index.html` 里的加载顺序**不可颠倒**：

```text
assets/layers.js      数据层：window.geoJsonGroups = [...]   ← 日常加数据只动这里
assets/geo-config.js  逻辑层：路径解析 + 清单兜底 + 地名注册表
```

清单内容原样搬运，**没有改任何一个字段**。

**放弃了「改成异步 fetch JSON」的方案**：`window.geoJsonGroups.forEach`
是同步执行的（`geojsonloader.js:3152` 建图层树），改异步就要把初始化挂到
Promise 上，动到启动时序 —— 那是本项目的历史雷区。用 `<script>` 顺序加载
则**零时序改动、零行为变化**，把风险压到接近零。

同时补了一条**兜底**：

```js
window.geoJsonGroups = window.geoJsonGroups || [];
```

`geojsonloader.js` 会直接 `.forEach`，万一清单文件缺失就是 `TypeError` 白屏。
有了它，页面至少能打开（只是没有图层）—— 故障可见可控。

### 实测

**① 等价性** —— 拆分前后逐项比对全局变量，`geoJsonGroups` / `PLACE_REGISTRY` /
四个路径变量**全部一致**（JSON 字符串完全相同）；清单统计 10 分组 / 68 图层项 /
8 个隐藏项，前后一致。兜底测试：只加载引擎 → `forEach` 不崩。

**② 清单 → 图层树** —— 期望值从页面清单按渲染规则推导，再比对 DOM：

| 指标 | 实际 | 期望 |
| --- | --- | --- |
| `details.layer-group` | 8 | 8 |
| `.layer-item` | 59 | 59 |

> 记录一个**自摆乌龙**：初版验证脚本把期望值手算成 9 组 / 68 项，实测 8 / 59
> 以为改坏了。实为漏算两个 skip 条件 —— `groupName: null` 的平铺组不产生
> `<details>`，`layer.hidden` 的图层不渲染，整组 `hidden` 的「测试数据」再减 1。
> `68 − 8 − 1 = 59` ✓。**期望值必须从配置按真实渲染规则推导，不要手算。**

**③ 端到端** —— 实际点击「火山」图层：`200 volcanos.geojson.gz`，加载 1293 点，
控制台零报错。

### 变更文件

- 新增 `assets/layers.js`（412 行）—— 图层清单
- 改写 `assets/geo-config.js`（489 → 130 行）—— 精简为引擎逻辑
- `index.html` —— 新增 `<script src="./assets/layers.js">`，置于 `geo-config.js` 之前
- `service-worker.js` —— `STATIC_ASSETS` 加入 `./assets/layers.js`（否则离线时清单缺失、图层树为空）；
  `CACHE_NAME` → **v2.5.0**

> 顺带确认了一个安全性质：**老用户不会因为这次分层而坏**。旧 `index.html` 配旧
> `geo-config.js`（自带清单）是自洽的一对，而 Service Worker 是 cache-first ——
> 未更新前看到的仍是旧版，功能不变。要切到新结构才需要 bump 版本号。

### 待定

- **数据入驻流水线**：先手工跑 3-5 次并记录实际步骤，再考虑脚本化（不要先写脚本）
- **租户化**：`tenants/<id>.json` 承载标题 / Logo / 主题色 / 底图列表 / 清单路径。
  ⚠️ 品牌色通常不满足对比度要求（`#99cc99` 对 `#eee` 仅 1.58:1，需 ≥3:1），
  租户配置里要允许**额外指定一个深色版**用于文字与边框
- **授权计量**：最后再做。硬编码激活码在客户数少时不是问题，
  该动手的信号是「发现自己为新客户改代码重新部署」
- ⚠️ **纯静态的硬边界**：COS 按前缀只是**逻辑隔离**，知道 URL 即可下载。
  托管未发表数据前必须与提交者说明；真要访问控制只能上签名 URL 或轻量后端

---

## 2026-09-12（e）— 「更新记录」内嵌对照图 + 弹窗图片查看

> 本版起版本号定为 **v2.4.0**（正式发布号）。此前 v2.3.9 / v2.3.10 / v2.3.11
> 是同日中间态，未单独发布。

### 起因

`docs/shots/` 里攒了 14 张验证截图（1.49 MB），但正文里只用反引号写了路径 ——
在 App 弹窗里就是一行纯文本，读者看不到图。改成 Markdown 图片语法。

改的过程中撞到一个必然踩的坑：**`marked` 不做路径重写**。

### 坑：Markdown 里的相对图片路径按「页面 URL」解析，不是按文档

`showMarkdown()` 的实现是 `body.innerHTML = marked.parse(md)` —— 产出的
`<img src="shots/x.png">` 直接进弹窗 DOM，浏览器拿**页面 URL** 当基准，
于是去请求站点根的 `/shots/x.png`，必然 404。

- **没有**改成 `docs/shots/x.png` 绕过 —— 那样在 GitHub 上（文件本身在 `docs/`）
  会解析成 `docs/docs/shots/`，同样裂
- 正解：新增 `resolveRelativeImages(root, docUrl)`，按**文档自身所在目录**补前缀。
  这是 Markdown 语义，于是 App 内（`docs/shots/`）与 GitHub（`docs/shots/`）
  **两边同时成立**，以后 `docs/` 下任何文档写相对图都不用再关心
- 只处理相对路径；`/`、`//`、`http:`、`data:`、`#` 一律不动

### 弹窗图片查看

对照图是 2 倍图（`legend-gutter-compare.png` 达 **3420×1860**），
塞进 680px 弹窗只显示 617px ≈ 18% → 标注基本看不清。故加点击放大：

| 状态 | 对话框宽 | 图片显示宽 |
|---|---|---|
| 默认（适应宽度） | 680px（`max-width:100%`） | 617px |
| 点击放大（原始像素） | **1344px** = `min(1840px, 96vw)` | **3422px**，超出部分横向拖动 |

- `bindImageZoom(body)`：点击切 `img.md-zoom`，并按「是否还有放大图」给
  `<dialog>` 加/去 `.md-zoomed`；再点还原
- **顺带修掉一个隐藏阻断**：`.dialog-body` 原本是 `overflow-x: hidden`
  （防止宽表格撑破弹窗），放大态下用户**根本拖不到大图右侧**。
  ⚠️ 注意 `overflow: hidden` 的盒子 `scrollLeft` 仍可被脚本改写 ——
  只断言 `scrollLeft` 会把它漏判成「能滚」。判据必须是 `overflow-x` 真的变成 `auto`。
  已补 `.app-dialog.md-zoomed .dialog-body { overflow-x: auto }`

### 验证（playwright-core + 系统 Chrome，1400×900）

- 弹窗内 **6 张图全部加载成功**，0 个 4xx/5xx，0 console error
- 放大态 `dlgW 680 → 1344 → 680`（点两次还原）、`maxWidth none`、`cursor zoom-out`
- 放大态 `overflow-x: auto`、`maxScrollLeft 2781` → 用户可拖动 ✅
- ⚠️ 踩坑：`.md-zoomed` 带 `transition: width .18s`，点击后**立即**量宽度会拿到
  插值起点 680px，误判成「规则没生效」。断言样式/尺寸前必须等过渡结束

### 变更文件

- `docs/CHANGELOG.md`（2 处路径引用 → 图片语法；4 张单图改为 2×2 表格并排；
  给（b）与本轮条目补「截图」一节）
- `docs/shots/wayback-bar-2x.png`（**新增**，时相条 2× 重渲染细节图）
- `assets/dialog.js`（新增 `resolveRelativeImages` / `bindImageZoom`）
- `assets/dialog.css`（`.dialog-body img`、`img.md-zoom`、`.app-dialog.md-zoomed`）

### 待定

- `docs/shots/` 是否入库（**15 张 / 约 1.50 MB**）—— 目前仍 **untracked**。
  `docs/` 本身随站点发布（`app.js` 运行时 fetch 本文件），入库与上线是同一件事
- 顺手给（b）补了「截图」一节（`quickbar-{light,dark,pressed}.png`），
  给本轮条目补了时相条一节（`wayback-bar.png` + 新增 `wayback-bar-2x.png`），
  至此 `docs/shots/` 下的图**全部被引用**，无孤儿文件

---

## 2026-09-12（d）— 滚动条槽位改为「懒预留」

> 取代上一条（c）的无条件 `scrollbar-gutter: stable`。

### 为什么要改

上一条给 9 个滚动容器**无条件**加了 `scrollbar-gutter: stable`，代价是
「几乎不溢出」的容器也永久空出一条右侧留白。实测图例：只有 6 条时并不溢出，
但箱子外框仍被撑到 95px（内容其实只要 85px），右侧一条 **10px 纯空白**；
`.leaflet-legend-control` 实测 6 条 → 外框 95 / 行右侧留白 11px。

判定标准应该是「**该容器会不会经常在 溢出↔不溢出 之间往返**」，而不是
「它有没有 `overflow-y: auto`」。据此重新实测各容器：

| 容器 | 实测溢出情况 | 结论 |
|---|---|---|
| `.panel-scroll` | 默认就溢出（scrollH 1010 / clientH 825） | 无条件预留 ≈ 零成本 |
| `.search-results` | 51 / 20 条结果均溢出 | 同上 |
| `.app-dialog .dialog-body` | 帮助文档 scrollH 4979 / clientH 600 | 同上 |
| `.md-toc-list` | scrollH 519 / clientH 240 | 同上 |
| `.feature-panel-table-wrap` | **会往返**：2 行不溢出，20 长行溢出（预留 15px） | 需要，但只在溢出后 |
| `.leaflet-legend-control` | **很少溢出**：视口 900px 时需 ≥20 条才出现滚动条 | 无条件预留是纯浪费 |

### 新做法：懒预留

新增 `assets/scroll-gutter-guard.js`。容器**第一次真的溢出**时才打上
`data-scroll-guttered`，此后常驻预留槽位（CSS 只有一条 `[data-scroll-guttered]
{ scrollbar-gutter: stable }`）。

关键性质：**打标记那一刻滚动条已经在占位**，所以引入 stable 这一步零视觉变化；
之后内容再变短也不会把宽度还回去 —— 既没有来回来去的抖动，也不再有
「用不上却一直占着」的浪费。这正是「挤占了之后不再回去」的效果。

发现「第一次溢出」的两条路径：

1. 文档级 `MutationObserver`（`childList` + `subtree`）：只对新增子树做定向
   `querySelectorAll`，并对 `rec.target.closest(SELECTOR)` 判一次，
   不做全文档扫描；回调合并到 `requestAnimationFrame` 里执行（仍在本帧绘制前，
   不会产生可见跳动）。
2. 粗粒度全量扫描：`DOMContentLoaded` / `load` / `resize`（防抖 150ms）/
   600·2000·5000ms 三个延迟点 —— 覆盖「尺寸变化导致溢出」和不经过本模块的内容更新。

标记过的容器进 `WeakSet`，`check()` 先查后量，不会反复触发重排。
公开 `window.ScrollGutterGuard.sweep()` / `.markedCount()` 便于调试。

### 实测（playwright + Chrome，1280×900）

| 场景 | 标记 | gutter | 外框宽 | 预留 |
|---|---|---|---|---|
| 图例 6 条（本就不溢出） | 否 | auto | **85px** | **0** |
| 图例 25 条（首次溢出） | 是 | stable | 95px | 10px |
| 图例回到 6 条（溢出已消失） | 是 | stable | 95px | 10px ← 不还回去 |
| 属性表格 2 行 | 否 | auto | — | 0 |
| 属性表格 20 长行 | 是 | stable | — | 15px |
| 属性表格再回到 2 行 | 是 | stable | — | 15px ← 不还回去 |
| `.panel-scroll`（加载后自动标记） | 是 | stable | 视口 1500→520px 下 `clientW` 恒为 **273** | 10px |

对照图见下（图例三态：本就不溢出 → 首次溢出 → 溢出消失后不还回）：

![图例懒预留三态对照，红色带标出滚动条槽位](shots/legend-gutter-compare.png)

### 顺带

- 图例补 `scrollbar-width: thin` + `scrollbar-color`，与 `.md-toc-list` 等小面板统一
  （原先它用的是系统默认粗滚动条，240px 宽的箱子里占 1/6 很突兀）。
- 上一版对 `.dialog-body` 的 `max-height` 修正与 `pre` 的 `overflow-y: hidden` 保留不动。

### 变更文件

- `assets/scroll-gutter-guard.js`（**新增**）
- `assets/main.css`（新增 `[data-scroll-guttered]` 规则；`.panel-scroll` / `.search-results` 撤掉无条件 stable）
- `assets/dialog.css`、`assets/geojsonloader.css`、`assets/feature-panel.css`、`assets/pointdrop.css`（撤掉无条件 stable）
- `assets/Leaflet.LegendControl.css`（撤掉 stable，补 thin + color）
- `index.html`（引入新脚本）、`service-worker.js`（`CACHE_NAME` v2.3.10 → **v2.4.0**，新文件进预缓存）
  - v2.3.9 / v2.3.10 / v2.3.11 是本次发布前的同日中间态，未单独发布；**v2.4.0 为正式版本号**。

---

## 2026-09-12（c）— 滚动条槽位常驻预留（消除界面收窄抖动）

> ⚠️ 本条的无条件 `scrollbar-gutter: stable` 已被上一条（d）的「懒预留」取代。
> 下面记录的问题分析、对话框嵌套滚动条与 `pre` 假阳性两处修复仍然有效。

### 问题

侧栏面板宽 300px 固定，内容区 `.panel-scroll` 是唯一滚动容器。当内容从「一屏放得下」
变成「放不下」（展开地图设置、切分类、图层增多）时，滚动条出现会让内容可用宽度
**从 283px 变成 273px**，快捷区的 4 列网格、开关文字、图层名整体横向抖一下；
反向收起时再抖一次。桌面端 Chrome/Windows 下这个跳动是 10px。

### 修复

统一用 `scrollbar-gutter: stable` 常驻预留槽位（**不是** `overflow-y: scroll`
—— 那会连滚动条轨道一起画出来，视觉更脏）。槽位宽度 = 滚动条宽度，配合已有的
`scrollbar-width: thin` 只需 ~10px。

| 滚动容器 | 文件 | 说明 |
|---|---|---|
| `.panel-scroll` | `main.css` | **主因**：常用功能 + 地图设置 + 图层列表 |
| `.search-results` | `main.css` | 搜索结果下拉，避免结果项文字换行点跳动 |
| `.app-dialog .dialog-body` | `dialog.css` | MD 文档 / 激活弹窗正文 |
| `.md-toc-list` | `dialog.css` | 目录列表 |
| `.feature-popup-body` | `dialog.css` | 要素弹窗属性 |
| `.layer-dialog .dlg-tab-content` | `geojsonloader.css` | 图层设置弹窗页签内容 |
| `.feature-panel-table-wrap` | `feature-panel.css` | 属性表格（表头/列宽会跟着抖） |
| `.pd-table-wrap` | `pointdrop.css` | 投点表格 |
| `.leaflet-legend-control` | `Leaflet.LegendControl.css` | 图例面板 |

### 顺带修掉的两处

1. **对话框嵌套滚动条**：`.app-dialog .dialog-body` 的上限是 `min(80vh, 600px)`，
   没算对话框头部（~57px）。视口 < 525px 时 `.app-dialog` 自身也会溢出，于是同时存在
   「对话框滚动 + 正文滚动」两层滚动条，且外层滚动条一出现就把正文推窄 15px。
   改为 `min(600px, calc(100vh - 140px))` —— 内层成为唯一滚动容器，
   视口 ≥ 700px 时取值与原先**完全一致**（已实测对话框在 900→380px 视口下
   `clientHeight === scrollHeight`，恒不溢出）。
2. **`pre` 的假阳性**：`.app-dialog .dialog-body pre` 只声明了 `overflow-x: auto`，
   浏览器会把 `overflow-y` 由 `visible` 计算成 `auto`，在审计里被误判成
   「未预留槽位的纵向滚动容器」。显式补 `overflow-y: hidden` —— 代码块高度由内容决定
   （无 `max-height`），本来就永远不会纵向滚动。

### 未改（有意）

- **供应商样式表**不动：`leaflet.css` 的 `.leaflet-popup-scrolled`（需 `L.popup` 的
  `maxHeight` 选项才激活）与 `.leaflet-control-layers-scrollbar`（需 `L.control.layers`）
  本项目都没用到；后者还是 `overflow-y: scroll`，恒占位、天然不跳。
- `.layer-dialog` 本体仅在视口 < 266px 时可能溢出 —— 不值得为它加死代码。

### 验证（playwright-core + 系统 Chrome）

> ⚠️ Playwright 默认给 Chromium 传 `--hide-scrollbars`，headless 下滚动条**根本不渲染**，
> `scrollbar-gutter: auto` 永远不占位 —— 不加 `ignoreDefaultArgs: ["--hide-scrollbars"]`
> 会得到「抖动 0px」的假阴性。这个坑写在脚本注释里了。

同一份内容只改视口高度，扫描 1500/1400/1300/1200/1150/1100/1050/1000/900/700：

| 状态 | 不溢出 | 溢出 | 结论 |
|---|---|---|---|
| `auto`（改前） | clientW **283**，gridW 283，快捷项 67.75px | clientW **273**，gridW 273，快捷项 65.25px | **跳 10px** |
| `stable`（改后） | clientW **273** | clientW **273** | **恒定** |

- 溢出阈值在视口 1100↔1050 之间，跨过该点 `auto` 的 clientW/gridW/子元素右边缘全部跳变
- 全量审计（双通道）：DOM 实测 6 OK / 1 N-A / **0 BAD**；
  CSSOM 静态 9 条含 `overflow-y` 的规则 **9/9 合规**
- 功能回归（快捷区改造那一套）全绿，0 console error

### 变更文件

- `assets/main.css`（`.panel-scroll`、`.search-results`）
- `assets/dialog.css`（`.dialog-body` 上限 + gutter、`pre`、`.md-toc-list`、`.feature-popup-body`）
- `assets/geojsonloader.css`、`assets/feature-panel.css`、`assets/pointdrop.css`、
  `assets/Leaflet.LegendControl.css`
- `service-worker.js`（`CACHE_NAME` v2.3.9 → **v2.3.10**）

### 截图

四态 2×2 对照（红线标出内容右边缘）：

![滚动条槽位 auto/stable × 不溢出/溢出 四态对照](shots/gutter-compare.png)

单态细看：

| 不溢出 | 溢出 |
|---|---|
| ![auto 不溢出](shots/gutter-auto-fit.png) | ![auto 溢出](shots/gutter-auto-over.png) |
| ![stable 不溢出](shots/gutter-stable-fit.png) | ![stable 溢出](shots/gutter-stable-over.png) |

---

## 2026-09-12（b）— 快捷区回归「快捷键」定位 + 点击手感

### 1. 快捷区重新定位：只做「地图设置」的快捷方式

上一轮把 3D 视图 / 深色模式 / 经纬度格网 / 显示位置 放进了置顶区，但这几个都不是高频
操作；而且置顶后它们就从「地图设置」里消失了 —— 等于把同一组设置劈成了两处。

改成单一数据源模型：

- **地图设置里保留全部 21 项**（5 个分类，含所有快捷项）
- **快捷区是纯快捷键**，8 项：🧩 点要素聚类 · 🏷️ 显示标签 · 🖱️ 鼠标坐标 ·
  📐 编辑测量 · 🗺️ 更多底图 · 📋 识别粘贴 · ⛰️ 读取高程 · 📷 导出图片
- 移出置顶区：🌐 3D 视图 · ▦ 经纬度格网 · 🌙 深色模式 · 📍 显示位置（回到各自分类）
- 状态**只存一份**（地图设置里的 `<input type="checkbox">`），快捷区读它、点它、跟随它：
  - 快捷项由 `<label>` + 铺满的透明 checkbox 改为 `<button aria-pressed>`
    —— 不再需要「第二个 checkbox」，语义从「复选框」变成「切换按钮」，贴合它实际的角色
  - 正向：点击转发 `master.checked = !master.checked` + `dispatchEvent("change")`，
    持久化 / enable·disable / 徽标刷新全走原有链路，没有新增分支
  - 反向：`document` 上一条 `change` 委托，任何地方改动开关都会刷新快捷区
  - 顺带消掉一个隐患：原来渲染快捷区那一刻读不到最终状态（点聚类 / 显示标签由
    `geojsonloader.js` 更晚才按 localStorage 恢复）；现在状态来源唯一，重新调用
    `_syncQuickStates()` 幂等重算即可
- **id 冲突**：面板里的开关一律带 id（`toggleConfig` 按 id 注册、`geojsonloader` 按 id 恢复），
  快捷区不再持有同 id 元素 —— 实测全文档 0 重复 id
- 动作按钮改用 `data-action` 绑定，两个入口（快捷区 + 操作分类）都能触发导出图片
- 「操作」分类只有按钮、统计不出开关数，徽标退化成「1 项」而不是空着

### 2. 点击手感

原快捷项是一块铺满透明 checkbox 的 label，按下时**没有任何反馈**（原生 checkbox 的按下
效果被透明层吃掉），加上 120 ms 线性渐变让状态切换显得发黏。

- 新增 `:active` 按压态：`scale(0.94)` + `--content-active-bg`，并置 `transition-duration: 0s`
  —— 按下瞬时到位（跟手感的来源是「立刻」而不是「更快」），松手由普通规则的 0.12 s 弹回
- `touch-action: manipulation`：移动端不再等 300 ms 判断双击缩放
- hover 收进 `@media (hover: hover)`：触摸屏点完不再「粘」着高亮不散
- `:focus-within` → `:focus-visible`：鼠标点完不留焦点环，只有键盘 Tab 才显示
- 焦点环配色由 `--accent` 改为 `--c-green-text-strong`（#99cc99 对 #fafafa 仅 1.8:1，
  不满足 WCAG 2.4.11 focus appearance 的 3:1）；`#waybackBar select` 同步修改
- `user-select: none` + 文字 `ellipsis`：连点不误选文字、长标签不撑破格子

### 变更文件

- `assets/app.js`（快捷项改 button + `data-action` 动作绑定 + 面板渲染全量 + 徽标兜底 + `initToggle` 同步）
- `assets/main.css`（快捷项按压态 / hover 分区 / `focus-visible` / 焦点环配色）
- `service-worker.js`（`CACHE_NAME` v2.3.8 → **v2.3.9**）

### 验证（playwright-core + 系统 Chrome，127.0.0.1:8899）

| 项 | 结果 |
|---|---|
| 快捷区 | 8 项，标签全为 `BUTTON`，内嵌 input **0** |
| 地图设置 | 20 个开关 + 1 个动作按钮 = 21 项；全文档**重复 id 0** |
| 移出置顶的 4 项 | `inQuickBar=false` / `inPanel=true` / id 各出现 1 次 |
| 快捷 → 面板 | 主开关跟着翻转，`dupal_cluster_enabled` 正确落盘 |
| 面板 → 快捷 | `aria-pressed` 与 `checked` 一致 |
| 徽标 | 显示 2/6 · 控件 3/7 · 数据 2/2 · 高级 0/5 · 操作 1 项，随点击实时刷新 |
| 按压态 | `matrix(0.94,0,0,0.94,0,0)` + `rgb(238,238,238)`；松手回 `none` |
| 焦点环 | `2px solid rgb(58,116,58)` |
| 选中态对比度 | 边框 / 文字均 **4.84:1**（AA 通过） |
| 动作按钮 | 2 个入口均触发 `exportMapImage` |
| 回归 | 历史影像 196 时相、测量导出 `LineString 长度=3829.258`、JSON 下载正常 |
| console | **0 error / 0 pageerror** |

### 截图（弹窗内点击可放大）

| 浅色主题 | 深色主题 |
|---|---|
| ![快捷区浅色主题](shots/quickbar-light.png) | ![快捷区深色主题](shots/quickbar-dark.png) |

快捷项按下瞬间（`:active` 的 `scale(.94)`，图为局部原尺寸截取）：

![快捷项按压态](shots/quickbar-pressed.png)

## 2026-09-12 — 面板瘦身 + 图层主题归并 + 历史影像 + 3D 贴地修复

一次性处理 10 条反馈，分四块：设置面板重构、图层配置整理、测量导出、3D/历史影像。

### 1. 设置面板：常用功能置顶 + 二级折叠

改动前所有开关平铺在「⚙️ 地图设置」里（5 个分类、22 项），找东西全靠翻。

- 面板顶部新增 **常用功能快捷区**（`#quickBar`，4 列图标网格，单项 68×48 px）：
  📷 导出图片 · 🏷️ 显示标签 · 🧩 点要素聚类 · 🌐 3D 视图 · 🌙 深色模式 ·
  📐 编辑测量 · ▦ 经纬度格网 · 📍 显示位置
- 其余 14 项按分类收进 **二级折叠** `<details class="toggle-sub" data-persist-details>`，
  折叠态显示 `已开/总数` 徽标（如 `控件 3/6`），不展开也知道哪边开着东西
- 二级折叠内改为一控件一行（原来两列并排会把「优化搜索」折成两行）
- 无障碍（对照 WCAG 2.1 AA / 2.5.8）：
  - 快捷项保留**原生 checkbox**（键盘可 Tab、读屏可识别状态），不用自造 `role="switch"`
  - 透明 input 铺满整块 → 整块可点，触控目标 48 px ≥ 44 px
  - `:focus-within` 焦点环（2.4.7）、`:has(input:checked)` 选中态（单独成规则，
    避免"选择器列表含无效选择器导致整条规则被丢弃"）、`prefers-reduced-motion` 兜底
  - 选中态边框改用 `--c-green-text-strong` 而非 `--accent`：`--accent`(#99cc99)
    与选中底色 #eee 对比度仅 **1.58:1**，不满足 WCAG 1.4.11 非文本对比 3:1；
    而快捷项不像开关有「滑块位移」这类非颜色线索，只靠颜色 + 字重不够。
    改后浅底 **4.47:1** / 深底 **8.20:1**
- `_syncQuickStates()` 做成可重入全局函数：点聚类/显示标签不在 `toggleConfig` 里，
  由 `geojsonloader.js` 更晚才按 localStorage 恢复，渲染那刻拿不到最终状态

### 2. 图层配置整理（`assets/geo-config.js`）

新增 `hidden` 配置项（可写在 group 或 layer 上），`geojsonloader.js` 跳过渲染，
数据仍留在配置文件里，随时可恢复：

| 处理 | 图层/分组 | 原因 |
|---|---|---|
| 隐藏整组 | 测试数据（PIC 45万点） | 压力测试数据，不面向公众 |
| 隐藏 | Dupal异常区（无分组重复项） | 已由「大型异常区 → Dupal异常洋」承载 |
| 隐藏 | 古生物学 PBDB、气候岩性指标 PBDB | 暂与海洋地质主题无关 |
| 隐藏 | 2026世界杯 8/16/32/48 强 | 同上 |
| 隐藏 | 盆地 (CGG) | 盆地只留一个数据源；CGG 是 10 MB gz，Evenick2021 仅 698 KB |

- 新增分组 **🌊 海洋地理信息**：全球海盗事件、海底光缆、光缆登陆点、海区、港口
  （光缆两项从「海底基础信息」迁入，港口/海区/海盗从原社会热点组迁入）
- **社会热点专题 → 陆地地理信息**（保留各国参数、军事设施、中国县城、浙江适飞区）

### 3. 文案与 DEM 层级

- `📑 静态矢量要素` → **`📑 数据图层`**（含帮助文档标题、`main.css` 注释同步）
- `🏔️ DEM高程渲染（实验中）` → **`（测试中）`**
- 新增两个 pane，解决 DEM 被盖住的问题：
  - `baseImagePane` z-index **250** —— ETOPO 等整幅影像底图（原落在 overlayPane 与矢量同层）
  - `demPane` z-index **350** —— DEM 栅格
  - 最终层级：瓦片 200 < 影像底图 250 < **DEM 350** < 矢量 400 < 标记 600
  - `Leaflet.DemRenderer.js` 同时传 `pane` 选项并做 canvas 兜底搬移

### 4. 测量结果导出（新增 `assets/measure-export.js`）

「本地图层查看」区新增并排两个按钮（排在「现在的位置」下方）：

- **📐 测量转图层** —— 收集 Geoman 绘制的点/线/面 → GeoJSON → `window.addUserLayer()`，
  与「坐标投点 / 现在的位置」完全同一套逻辑（可定位、可查属性表、激活后可下载）
- **⬇️ 导出JSON** —— 直接下载 `.geojson`，不依赖高级功能激活
- 自动附带 `名称/类型/长度_km/面积_km2/来源` 属性与绘制时的原始配色
- 未绘制内容时点击会**顺手打开「编辑测量」**并提示，而不是只报错
- 坑：Geoman 的形状名是 `Line`/`Polygon`，**没有** `Polyline`（`enableDraw("Polyline")` 会抛错）

### 5. Esri 历史影像底图 + 底部时相条（参考 tthh 项目）

- 单选底图控件新增 **「Esri 历史影像」**（默认可见集合，不需要开「更多底图」）
- 底部居中时相条 `#waybackBar`：仅在选中该底图时出现，切走自动隐藏
- 时相列表优先拉 Esri 官方 `waybackconfig.json`（196 个版本），失败回退
  `assets/wayback-releases.json`；时相记忆在 `dupal_wayback_release`
- 3D 侧 `createImageryProvider` 新增该底图分支，切时相时 `syncBasemap()` 重建 provider
- 导出图片时隐藏时相条，避免截进图里

### 6. 3D 贴地与透明度修复（`cesium-geojson-adapter.js`）

- **根因**：`GeoJsonDataSource` 只要读到坐标第三个分量就走 `perPositionHeight`，
  面/线被画在各自绝对高程上；不同 SHP 的 Z 基准不统一（椭球高 / 0 / 残值），
  于是表现为「有的图层没贴地、相邻图层接边处互相穿插重叠」
- **修法**：加载前 `normalizeGeometryZ()` 把坐标统一压平到二维（点/线/面/含洞多边形/
  多点/GeometryCollection 全支持）。只在真存在 Z 时克隆，纯二维数据零开销复用原对象，
  且**不改动 2D 共用的原始数据**
- **透明度**：聚类气泡原来固定不透明，图层调暗后气泡仍是实心 →
  在 dataSource 上记 `_ogvOpacity`，气泡与 `updateOpacity()` 都读它

### 变更文件

- `index.html`（快捷区容器 / 时相条 / pane 声明 / Wayback 图层 / 数据图层文案 / 新脚本）
- `assets/app.js`（TOGGLE_GROUPS 重构 + 快捷区渲染 + 子分组徽标 + `initToggle` 同步视觉态 + 导出时隐藏时相条）
- `assets/main.css`（快捷区、二级折叠、时相条样式 + 绿字与帮助图标对比度）
- `assets/feature-panel.css`（活动页签、表格链接对比度）
- `assets/geo-config.js`（hidden 配置 + 分组调整）
- `assets/geojsonloader.js`（hidden 跳过 + 空分组不渲染）
- `assets/pointdrop.css`（`.pd-btn-pair`）
- `assets/Leaflet.DemRenderer.js`（demPane）
- `assets/cesium-geojson-adapter.js`（Z 压平 + 聚类透明度）
- `assets/cesium-viewer.js`（历史影像 3D 底图分支）
- `assets/measure-export.js`（**新增**）、`assets/wayback-releases.json`（**新增**）
- `docs/static-vector-help.md`、`service-worker.js`（`CACHE_NAME` v2.3.6 → **v2.3.8**，新增两个文件到预缓存）

### 7. 顺带做的对比度审查（WCAG 2.1 AA）

用无头浏览器实测（不靠肉眼）全页面文字对比度，浅色主题不达标项 **16 → 7**。

**已修（改动细微或本就是项目自己定的规则）：**

| 位置 | 原值 | 实测 | 改后 | 实测 |
|---|---|---|---|---|
| 快捷项选中态边框/文字 | `--c-green-text-strong` #3d7a3d on #eee | 4.47 ❌ | 该 token 压深为 **#3a743a** | **4.84** ✅ |
| 分组标题 / 二级分类 / 页签等绿字 | `--accent-lighter` #99cc99 | 1.68–1.83 ❌ | `--c-green-text-strong` | 5.15 ✅ |
| `--section-text`（6 处绿字共用） | `--c-green-text` #4a8c4a | 3.75 ❌ | `--c-green-text-strong` | 5.15 ✅ |
| 帮助图标 `?` | 白字 on #99cc99 | 1.83 ❌ | 深字 `#1a1a2e` on #99cc99 | **9.30** ✅ |
| 二级折叠徽标 `0/3` | `--text-muted` #999 | 2.61 ❌ | `--text-secondary` #666 | 4.79 ✅ |
| 属性面板活动页签、表格链接 | 硬编码 `#9c9` | 1.83 ❌ | `--c-green-text-strong` | 5.62 ✅ |

> 「帮助图标改深字」与 `feature-panel.css` 里既有的「绿底深字」（`#9c9` + `#1a1a2e`）范式一致，品牌绿保留不变。
> 深色主题因 `--c-green-text-strong` 在两套主题下同为 `#88cc88`，**视觉完全不变**。

**未修（属可见的设计取舍，待确认）：** `--c-text-dim` 弱化文字族 ——
`.local-hint`、本地图层空状态、`#appVersion`、属性面板未激活页签、图层操作小图标按钮等，
浅色 `#999` 实测 2.61–2.85 ❌ / 深色 `#777` 实测 3.97–4.22 ❌。
建议浅色改 `#6e6e6e`（4.69 ✅）、深色改 `#999`（6.23 ✅），但会让「弱化文字」明显变深，故未擅自改。

另：`#beianBar` 备案号是白色半透明字直接压在**地图影像**上，对比度取决于底图明暗（实测工具只能取到 DOM 背景，判为 1:1 属误报），
建议加一层深色半透明底或文字描边。

### 验证（playwright-core + 系统 Chrome，127.0.0.1:8899）

- 控制台 **0 error / 0 pageerror**
- 快捷区 8 项、单项 68×48 px；子分组徽标 `显示1/2 控件3/6 数据2/2 高级0/3`
- 图层分组 = 8 组，含新增「海洋地理信息」与改名「陆地地理信息」；**无**测试数据组/世界杯/古生物
- 底图单选含「Esri 历史影像」；切过去后时相条 `display:flex`，196 个时相可选，
  切到 2024-11-18 后 `_waybackRelease` 49849、localStorage 已记忆
- 端到端：Geoman 画 1 条折线 → 「测量转图层」生成 `测量_20260912_085817(1 线)`，
  属性含 `长度_km: 3829.258`、`来源: 地图测量/绘制`；「导出JSON」blob `application/geo+json:627B`
- `normalizeGeometryZ` 单测：线/面（含洞）/多点 → 二维；纯二维复用原对象；源数据未被改动
- ⚠️ 未验证：wayback 瓦片与 GeoTIFF DEM 在本机沙箱内不可达（`wayback.maptiles.arcgis.com`
  全部 `Failed to fetch`），需在用户网络环境实测

### 截图（弹窗内点击可放大）

全屏 1440×900 —— 看时相条「底部居中」的定位：

![Esri 历史影像时相条（全屏 1440×900）](shots/wayback-bar.png)

时相条本体 2× 重渲染（408×84）—— 看细节：

![Esri 历史影像时相条（2× 细节）](shots/wayback-bar-2x.png)

> 全屏图里地图区域是空白底色 —— 沙箱内瓦片不可达（见上「验证」⚠️），时相条本身的
> 形态与交互正常；左下角 `v2.3.8` 即当时的版本号。
> 细节图是用 `deviceScaleFactor: 2` **重新渲染**出来的（时相条本体只有约 203×42 CSS px，
> 位图直接放大会糊），文字可直接阅读。

---

## 2026-08-29 — 瓦片清晰度：八子域 + SSE=2（锐度 1.4 → 94.6，放大不再糊）

### 问题
上一轮为了压 429 把 `globe.maximumScreenSpaceError` 设成 24→12 渐进。代价是放大后
仍显示最低级瓦片层级（拉普拉斯方差仅 1.4），用户看到的就是「糊」。

### 根因
不是 SSE 本身——而是 **天地图只用了 t0 单子域**。Cesium 的 `RequestScheduler` per-server
并发上限默认 6，单域时所有瓦片挤一台服务器，429 限流触发了「请求多→被限流→重试→更慢」
死循环，逼得只能降 SSE 换清晰度。

### 关键实测
| 方案 | 全球就绪 | zoom8 稳定 | 瓦片 | 429 | 锐度 | 子域 |
|---|---|---|---|---|---|---|
| A 现状 SSE=24→12 + t0 | 超时 | 12.6 s | 184 | 0 | **1.4** | 单域 |
| B 清晰度优先 SSE=2 + t0 | 34.4 s | 15.1 s | 392 | 0 | 94.6 | 单域 |
| **C 清晰 + 八子域** | **6.8 s** | **3.8 s** | 392 | 45 | **568.5** | **8 子域** |
| D SSE=2 + 限流 (per-server=3) | 33.6 s | 14.1 s | 392 | 0 | 94.6 | 单域 |

C 既**比 A 清晰 68×**，又**比 A 更快**——多 IP 并发后，429 反而变成次要因素
（被触发但 Cesium 内置重试扛住）。D 限流方案无效：速度跟 B 一样慢。

### 修复
- `createImageryProvider` 提取 `createTdtProvider(svc, tk)` 工厂，三个底图（img_w/vec_w/ter_w）
  + 四个覆盖层（ibo_w/cva_w/cia_w/cta_w）全部走 `subdomains: ["0"…"7"]` 八子域
- 删除 `setupGlobeTileBudget` 的渐进逻辑，直接 `SSE=2`（Cesium 默认）
- `maximumLevel: 18` 与 Leaflet `maxNativeZoom: 18` 对齐（**这就是用户参照的标准**）

### 顺带：移除空闲预加载自动调度
按用户反馈「本身我这个就做了 PWA，引用的 js 应该会记录在浏览器本地」——
`service-worker.js` 动态缓存同源资源，首次开 3D 后 Cesium.js 已落到 Cache Storage，
第二次直接秒开。空闲预加载的边际收益太小，移除自动调度。
保留 `CesiumViewer.preloadNow()` 手动入口与 `_loadSubs` 并发安全基础设施。

### 变更文件
- `assets/cesium-viewer.js`（`TDT_SUBDOMAINS` + `createTdtProvider` + SSE 简化 + 移除自动预加载）
- `service-worker.js`（`CACHE_NAME` v2.3.2 → **v2.3.3**）

---

## 2026-08-29 — 自托管 Cesium.js（点开 3D：9.9 s → 0.47 s，省 97%）

### 实测修正：上一轮「解析 4.75 s」是错的

在真实页面里用 Resource Timing + 轮询 `window.Cesium` 重新分段：

| 阶段 | 耗时 | 占比 |
| --- | --- | --- |
| **下载** | **7472 ms** | **94.6%** |
| 解析 + 执行 | 335 ms | 4.2% |
| initViewer + 地形 | 92 ms | 1.2% |

引擎耗时**几乎全是下载**，解析只有 335ms（V8 对函数体是惰性编译，顶层执行很快）。
上一轮那句「V8 编译 4MB 花 4.75 s」不成立——当时测的是网络抖动的尾部，错记到解析头上了。

顺带也证伪了另一个担心：blob 注入 vs `<script src>`，解析开销 **303ms vs 215ms**，
只差 88ms（不是几秒），所以为进度条保留 blob 方式完全划算。

### 真正的杠杆：搬走那一个文件

既然 94.6% 是下载，就对比了「CDN 直连」与「同源自托管」（本地 gzip 服务模拟）：

| | 各轮 | 中位数 |
| --- | --- | --- |
| CDN 直连（cesium.com） | 9895 / 10062 / 6686 ms | **9895 ms** |
| 同源自托管 | 308 / 305 / 309 ms | **308 ms** |

**省 97%** —— 7~10 s 里绝大部分是「cesium.com 国内访问慢」，不是文件大。

### 做法：只搬 `Cesium.js`，Workers/Assets 仍走 CDN

- 新增 `assets/cesium/Cesium.js`（4.90 MB，v1.125 原文件，与项目既有的
  vendor 大 JS 做法一致：`georaster-layer-for-leaflet.min.js` 1.99 MB、`geoblaze.min.js` 1.62 MB）
- `CESIUM_BASE_URL` **保持指向 CDN**：Cesium 用它拼 `Workers/`、`Assets/`、`ThirdParty/` 路径。
  已验证 `window.CESIUM_BASE_URL` 的优先级高于「从 script.src 推断」，所以脚本放本地、
  依赖走 CDN 是可行的（否则 Workers 会去 `./assets/cesium/Workers/` 全部 404）
- 本地优先 + CDN 兜底：本地 404 时透明回退，`console.warn` 提示
- SW **故意不预缓存**这个 5MB 文件（会让所有用户白下），走「首次按需加载 → 动态缓存」，
  之后离线也能秒开 3D

### 验证

| 项 | 结果 |
| --- | --- |
| 点击 3D → isActive | **470 ms**（原 6.7~10.1 s）✅ |
| Cesium.js 来源 | 本地 1 次 / CDN 0 次 ✅ |
| Workers 基址 | 仍为 `https://cesium.com/...` ✅ |
| 实际触发的 CDN 依赖 | `Workers/createVerticesFromHeightmap.js`、`Assets/IAU2006_XYS/…` 等 ✅ |
| 地球确实画出来 | `tilesLoaded=true`，截图像素均值 221、非黑 100% ✅ |
| 大气三件套 / SSE | 全关 / 24→12 ✅ |
| 瓦片请求 / 429 | 35 个 / 0 次 ✅ |
| DupalOcean 加入 3D | 76 ms ✅ |
| 本地文件缺失（真实 404） | 回退 CDN，11.2 s 激活成功，无报错 ✅ |
| 预加载 4 场景 | 全过（老用户点开 **98 ms**）✅ |

### 探针坑（已踩）

- **不能用 `drawImage` 读 WebGL canvas 判断画面**：未开 `preserveDrawingBuffer` 时必然全黑，
  会误判成「3D 没渲染」。必须用 `page.screenshot()` 再解码
- **`page.route` 拦不到 Service Worker 从 Cache Storage 返回的资源**，
  测「本地文件缺失」必须真把文件移走，否则得到假的通过

### 改动文件

| 文件 | 说明 |
| --- | --- |
| `assets/cesium/Cesium.js` | **新增**，4.90 MB（v1.125） |
| `assets/cesium-viewer.js` | 新增 `CESIUM_JS_LOCAL`；`loadCesiumJs` 本地优先 + CDN 兜底 |
| `service-worker.js` | `CACHE_NAME` v2.3.1 → **v2.3.2**；注释说明为何不预缓存 Cesium.js |

## 2026-08-29 — 3D 引擎空闲预加载 + 下载进度条修复（点开 3D：8 s → 0.18 s）

上一轮把地球底图从 24.2 s 压到 10.0 s，剩下的最大头是**引擎加载 6~10 s**。本轮两件事：

### 1️⃣ 修复：下载进度条 8 秒不动，最后瞬间跳 100%

**根因**：CDN 以 `Content-Encoding: gzip` + Chunked 返回，**没有 `Content-Length`**（实测 `content-length=(none)`）。
`fetchWithProgress()` 里 `total` 为 0 就走 `res.text()` 回退分支，整个下载期一次回调都不发，
进度条只能走不确定态，最后在结束瞬间报一次 `onProgress(1)` → 用户看到「卡了 8 秒然后跳 100%」。

**改法**：

- 不再因为缺 `Content-Length` 而放弃流式读取；分母缺失时改用实测常量
  `CESIUM_JS_BYTES = 5140708`（v1.125 解压后真实体积，约 4.9 MB）
- 百分比封顶 98%，`100%` 留到 `r.done` 再报，避免「条子满了还在转」
- 补一个 `parse` 阶段：4MB 脚本的解析/执行会独占主线程（冷机实测 3~5 s），
  执行前先报「正在解析 3D 引擎（首次较慢）…」并 `nextPaint()` 让它真的画出来

改后实测（新用户首次点击）：

```
+   2ms  "正在下载 3D 引擎（约 4MB，首次加载较慢）…"
+ 2895ms "正在下载 3D 引擎…" 29%   ← 平滑递增
+ 6007ms "正在下载 3D 引擎…" 98%
+ 6254ms "正在下载 3D 引擎…" 100%
+ 6255ms "正在解析 3D 引擎（首次较慢）…"
+ 6547ms "正在初始化 3D 场景…"
```

### 2️⃣ 新增：只对「用过 3D 的用户」空闲预加载引擎

用户此前明确要求「重新载入后 3D 不要自动加载」，所以预加载**只下载 + 解析 JS，不创建 Viewer、不切视图**。

- `localStorage` 记 `dupal_3d_ever_used`，首次成功激活 3D 时写入 → **新用户首屏零开销**
- `window.load` 后 4 s 走 `requestIdleCallback`（timeout 20 s）触发
- 守卫：`saveData` 开启、`effectiveType` 为 2g/slow-2g → 不预加载
- **加载订阅者模式**：后台预加载进行中用户点开 3D 时，不再被 `isLoading` 吞掉点击，
  而是登记为订阅者共享进度与结果（实测遮罩正常显示 2%→93%→解析→初始化）
- 预加载失败不影响手动激活（实测让首次请求 abort 后，手动点击仍正常进入 3D）

验证（4 个场景全过）：

| 场景 | 结果 |
| --- | --- |
| ① 新用户（无标记） | 等 9 s，Cesium 请求 **0 次**，首屏零开销 ✅ |
| ② 老用户（有标记） | 空闲预加载完成，仍停在 2D（未自动进入）→ 点击 3D **183 ms** ✅ |
| ③ 预加载中点击 | 显示完整进度序列，未被吞掉，最终 `isActive=true` ✅ |
| ④ 预加载失败 | 预加载 `isLoading=false`，手动点击仍激活成功 ✅ |

### 改动文件

| 文件 | 说明 |
| --- | --- |
| `assets/cesium-viewer.js` | 进度分母回退 + `parse` 阶段；`_loadSubs` 订阅者模式；`mark3dUsed/canPreload/preloadCesium/schedulePreload`；`activate()` 不再被 `isLoading` 挡住；新增 `setAtmosphere()`、`preloadNow()` |
| `service-worker.js` | `CACHE_NAME` v2.3.0 → **v2.3.1** |

## 2026-08-29 — 3D 白色蒙层移除 + 地球瓦片预算调优（首屏 2.4× 加速）

用户反馈两件事：①「黑色背景下的地球是不是加了白色蒙层，看起来很模糊」②「3D 渲染比 2D 慢很多，
倒排索引都好了 3D 才慢慢出来；最后加载的那个图层只有 **1 个面**，也等了很久才进入地球」。

### 诊断结论：慢的不是渲染，是「引擎」和「地球底图瓦片」

实测分段（本地 1280×800，外网直连）：

| 阶段 | 耗时 | 说明 |
| --- | --- | --- |
| Cesium 引擎下载（CDN 4MB） | 1.7 ~ 8.4 s | 网络 |
| ~~Cesium 引擎解析 + 执行~~ | ~~4.75 s~~ | ⚠️ **该数字有误**，见下一节「实测修正」：真实解析仅 0.3 s |
| initViewer + 地形 | 0.13 s | |
| **地球底图瓦片加载完** | **24.2 s → 10.0 s** | 见下 |
| 5 个 GeoJSON 图层（含 5555 点）3D 构建 | **0.30 s** | 只占全程 ~1% |

**关键澄清**：用户以为慢在「数据解压」，实际数据侧早已就绪（2D 数据 + 倒排索引 1.9 s 全好），
3D 图层构建本身只要 300 ms。用户等的是**引擎 8 s + 地球底图 24 s**，这两段与 GeoJSON 数据量无关——
所以「只有 1 个面的图层也慢」完全符合预期。

### 1️⃣ 移除白色蒙层（大气三件套）

深色主题 `THEME_DARK` 原先 `skyAtmosphere / groundAtmosphere / fog` 全开。三者的区别：

- `showGroundAtmosphere` —— 叠加在**地表影像之上**的大气散射，是发白、发糊的**主因**
- `scene.fog` —— 远处雾化，同样压低对比度
- `skyAtmosphere` —— 地球**外缘**的淡蓝光晕（在轮廓之外，不覆盖地表）

深色主题下三者默认改为关闭；浅色主题原本就是关的。新增运行时开关：

```js
CesiumViewer.setAtmosphere(true);   // 强制开
CesiumViewer.setAtmosphere(false);  // 强制关
CesiumViewer.setAtmosphere(null);   // 恢复跟随站点黑白模式
```

### 2️⃣ 地球瓦片预算：一个参数砍掉 16 倍请求

`globe.maximumScreenSpaceError`（SSE）控制「什么时候算够清晰」，SSE 越小 Cesium 往越深层级钻，
瓦片请求量呈指数增长。原先使用 Cesium 默认的 **2**。

| SSE | 3D 阶段瓦片请求 | globe.tilesLoaded | 天地图 429 |
| --- | --- | --- | --- |
| 2（原默认） | **566** | 24.2 s | 11 ~ 19 次 |
| 24（首屏）→ **12**（稳定） | **35** | **10.0 s** | **0** |

天地图在请求密集时返回 429 限流，形成「请求越多 → 被限流 → 重试 → 更慢」的恶性循环，
压住瓦片数本身就是提速手段。

实现为**渐进式**（`setupGlobeTileBudget()`）：首屏 SSE=24 让地球几秒成形，
`tileLoadProgressEvent` 报排队数为 0 后降到 12（只降一次）。

⚠️ **稳定档不能低于 12**，实测首屏均为 SSE=24：

| 稳定档 | 瓦片请求 | 最终稳定 |
| --- | --- | --- |
| SSE=12 | 35 | 10.2 s |
| SSE=8 | 168 | 15.3 s |
| SSE=4 | 235 | 16.9 s（且 `tilesLoaded` 反复回退 30 次） |

低于 12 时降级会触发新一轮大规模加载，反而更慢——最初取 4 就是这个坑。

### 改动文件

`assets/cesium-viewer.js`（`THEME_DARK` / `setupGlobeTileBudget()` / `setAtmosphere()`）·
`service-worker.js`（`CACHE_NAME` v2.2.9 → **v2.3.0**）

### 未处理（待用户决策）

引擎加载的 6~10 s 仍是最大头，只能通过**空闲预加载**消除（`requestIdleCallback` 里提前下载 +
解析 Cesium）。因用户此前明确要求「重新载入后 3D 不要自动加载」，未擅自加入。

## 2026-08-29 — 2D 图层加载进度条 + IndexedDB 缓存可靠性修复

用户反馈"要素渲染到图上很慢，第二次倒是快点了"。诊断报告见 `.workbuddy/artifacts/diag-render-perf.md`，
核心结论：**89% 的时间花在 `new Response(stream).json()`**（必须等流读完再对完整字符串 `JSON.parse`，
279MB JSON → 堆峰值 555MB），且**期间 20 秒零进度反馈**——用户感知的"卡"主要是这个。

本次改动 = 用户选定的方案 A（加载进度提示）+ 顺带修掉的 IDB 缓存可靠性 bug。

### 1️⃣ 图层加载进度条

- **`Leaflet.GzIdbLoader.js`**：`fetchGz(url, onProgress)` 在 `DecompressionStream` 前插入计数
  `TransformStream`，按 gz 字节数上报 `download` 百分比（100ms 节流）。
  `parse` 阶段**必须放在 TransformStream 的 `flush()` 回调里**——放在 `.json()` 之后会在下载
  刚开始时就误报"解析中"
- **`fetchWithCache(url, onProgress)` 新增 `nextPaint()`**（双 rAF + setTimeout）：命中缓存时先让浏览器
  把"读缓存"标签画出来，再执行紧接着的 279MB 反序列化（否则标签根本来不及绘制）
- **`geojsonloader.js`**：新增 `updateLayerProgress(checkboxId, p)`，懒建进度条 + 文字，
  阶段含 `读缓存 / 下载N% / 解析中 / 写缓存 / 渲染中 / 完成`
- **`main.css`**：`.layer-item-progress` 绝对定位吸附图层行底部（2px 高，不撑高行），
  确定态按百分比填充，不确定态走 `layerProgressSlide` 扫动动画

### 2️⃣ IndexedDB 缓存可靠性（用户追问"应该调用 idb 的数据，挺快的才对"）

**根因**：`fetchWithCache` 里的 `setCache(url, data)` 是 **fire-and-forget**（未 await）。
大图层写入需 1-2s，用户在此之前刷新页面 → 缓存丢失 → 下次仍走完整下载+解压+解析。
实测：配额 10GB 充足，等 25s 能写入，但"加载完立即刷新"缓存必丢。

**修复**：改为 `await setCache(...)` 后再 resolve。修复后实测"立即刷新后缓存仍在 ✅"。

### 3️⃣ 顺带发现并修复的两个问题

- **进度条 DOM 泄漏**：`updateLayerProgress(id, null)` 只调了 `bar.removeAttribute("data-indeterminate")`，
  **从未真正摘除节点** → 每个加载过的图层永久残留一个 2px 空进度条（视觉不可见但带着上次宽度）。
  改为 `parentNode.removeChild(bar)`
- **小字对比度不达标（WCAG AA）**：进度文字原用 `var(--accent)`(#99cc99)，在浅色底
  `#fafafa` 上实测仅 **1.76:1**（AA 要求 4.5:1）。新增小字专用变量
  `--c-green-text-strong`（浅色 `#3d7a3d` / 深色 `#88cc88`），实测 **4.97:1 ✅**

### 浏览器实测（playwright-core + Chrome，6Mbps/40ms 限速）

| 断言 | 结果 |
|---|---|
| 下载百分比与填充宽度一致（209 采样，pic 24.4MB） | ✅ 偏差 <1% |
| 不确定阶段 33% + 扫动动画 | ✅ 捕获到"写缓存" |
| 容器 absolute / 2px / 不撑高行 | ✅ 32px → 32px |
| 文字 10px、15px 宽、不溢出 | ✅ |
| 浅色主题对比度 | ✅ 1.76:1 → **4.97:1** |
| 双主题 6 种底色组合 | ✅ 4.76 ~ 9.93:1 |
| 完成后清理 + 连续开关 6 次无 DOM 泄漏 | ✅ |
| 刷新后命中 IDB，显示"读缓存" | ✅ 21ms |

`ERRORS: none`

### 未采纳的优化（数据量大才是根因，进度条只是把等待变得可见）

- B Web Worker 转移解压+parse
- C 数据瘦身/分块（治本：4 个巨无霸 40s → 1-2s）
- D 大图层二次确认

### 改动文件

- `assets/Leaflet.GzIdbLoader.js` — 进度回调、TransformStream 计数、`nextPaint()`、**await setCache**
- `assets/geojsonloader.js` — `updateLayerProgress()`、进度节点**真正摘除**、`formatBytesShort()`
- `assets/main.css` — `.layer-item-progress` / `.layer-progress-text`、新增 `--c-green-text-strong`
- `service-worker.js` — `CACHE_NAME` v2.2.8 → v2.2.9

## 2026-08-29 — 3D 弹窗清理 + 面要素外轮廓 + RangeError 复测

3 个问题逐个修了，浏览器实测全过。

### 1️⃣ 弹窗整体清理

- **容器 `pointer-events: none` + 内容区 `pointer-events: auto`**：
  旧实现整个弹窗 `pointer-events: auto` → 点弹窗内任何位置都不会冒泡到 Cesium，
  Cesium 拾取不到弹窗下面被覆盖的实体，所以"点弹窗外"也常常被弹窗挡住无法关闭。
  现在只有内容区/按钮拦截鼠标，容器不拦截；点弹窗外的画布永远能命中 Cesium。
- **右上角 `✕` 关闭按钮**：新加 `.cesium-popup-close`，20×20px，深色模式下不挡视线
- **`Escape` 键关闭**：全局 keydown 监听
- **`hidePopup()` 清空 `innerHTML`**：避免下次显示时短暂闪烁旧数据
- **`showEntityPopup` ref 无效时 `hidePopup()`**：解决"切换实体后还显示旧信息"

### 2️⃣ 面要素可见性（用户感受"在底图下面"）

**根因**：Cesium 的 `GroundPrimitive`（`clampToGround: true`）**不支持 outline**。
所以面要素只有半透明填充（alpha 0.45），在颜色相近的陆地影像上几乎不可见，
用户感觉像是"在底图下面"。

**修复**：每条 polygon 自动追加一条 `Polyline` 实体（`clampToGround: true`）画同色不透明描边。
Cesium 1.125 + `PolylineGraphics.clampToGround` 已 GA，渲染为 `GroundPolyline` 描在地面上。
带洞的 Polygon 也支持（外环 + 每个内环都画一条 polyline）。

### 3️⃣ RangeError 复测（之前测试曾抓到的 pageError）

- 新增 `cesium-viewer.js` 的 hide/show 缓存后，反复 toggle / reload / 聚类点击 / reloadAllLayers
  等 7 种动作 × 5~8 轮实测，**0 个 pageError**
- 推测：原先的 RangeError 多半来自旧的 destroy+rebuild 路径（移除 dataSource 再重建），
  在 toggle 时碰巧触发了 Cesium 内部某次属性枚举边界
- 新实现：关→开走 `ds.show=false` + 隐藏缓存（瞬时 ~10ms），不再销毁数据源

### 改动文件

- `assets/cesium-viewer.js` — 弹窗（关闭按钮 / pointer-events / ESC / ref 无效清空 / innerHTML 清理）
- `assets/cesium-container.css` — 关闭按钮样式 + `pointer-events` 拆分
- `assets/cesium-geojson-adapter.js` — 面要素追加 `GroundPolyline` 描边（外环 + 洞）
- `service-worker.js` — `CACHE_NAME` v2.2.7 → v2.2.8

## 2026-08-29 — 3D 视图性能修复：点要素不再贴地 + 图层关→开瞬时复用

围绕 3 个用户反馈的卡顿问题根因 + 修复，真实浏览器验证（playwright-core + Chrome swiftshader）

### 根因：HeightReference.CLAMP_TO_GROUND

`cesium-geojson-adapter.js` 之前把 `ent.billboard.heightReference` 与 `clampToGround` 选项绑死（`clampToGround !== false` → 默认 true）。Cesium 在每帧的 BillboardVisualizer 里会对每个 heightReference≠NONE 的 billboard 做一次 `scene.clampToHeight` 类的地形高度采样，CPU 侧 O(n)/帧。

实测（1.125 + SwiftShader，1440×900）：

| 场景 | n | 平均帧耗时 |
|---|---|---|
| 空场景基线 | 0 | 455ms |
| **billboard·贴地** | 1116 | **5620ms** ⚠️（12× 基线）|
| billboard·不贴地 | 1116 | 602ms ✅ |
| point·贴地 | 1116 | 5635ms ⚠️ |
| point·不贴地 | 1116 | 684ms ✅ |
| 仅线面（贴地） | 1116 | 703ms ✅（GPU 侧 GroundPrimitive，开销可忽略）|
| billboard·贴地 | 200 | 903ms |

更关键的是**地形实际是平坦椭球**（实测 `clampToHeightMostDetailed` 前后高度差 = 0m），贴地付出了每帧 O(n) 采样的代价，**视觉收益却为零**。曾考虑一次性烘焙高度（`clampToHeightMostDetailed`），实测 600 点耗时 58 秒（97ms/点），完全不可用。

### 修复

#### A. 点要素贴地策略解耦（`assets/cesium-geojson-adapter.js`）

- `heightReference` 与 `clampToGround` 解耦：线/面 `clampToGround` 默认 true（GPU 侧，几无开销），点要素 `heightReference` 默认 `NONE`
- 新增 `groundMode` 配置：`"none"`（默认）`"live"`（小图层显式启用，受 `POINT_GROUND_LIVE_MAX=300` 上限保护，超过自动降级并 console.warn）
- 热循环顺手优化：复用之前每要素 new 一次的 `Cs.JulianDate.now()`

geo-config 用法：
```js
cesium: { groundMode: "live" }   // 仅限小图层
```

#### B. 图层关→开改为 hide/show 复用（`assets/cesium-viewer.js`）

旧实现取消勾选时 `viewer.dataSources.remove(ds, true)` 真销毁，重新勾选走完整 `GeoJsonDataSource.load` + 两遍后处理 —— 大图层要 30 秒+。

新实现：
- `hideLayer(id)`：仅 `ds.show=false` 把数据源挪到 `cesiumHiddenCache`（LRU 上限 12）
- `addLayer(id, geoJson)`：先查 `cesiumHiddenCache`，命中就瞬时 `ds.show=true`
- `destroyLayer(id)`：真销毁，专供图层数据被删除（用户上传图层删除）
- 旧 `removeLayer(id)` 保留接口 = hide（向后兼容）
- 隐藏中的图层 `updateLayerOpacity` 也会同步生效

#### C. 大图层构建加载提示（`assets/cesium-viewer.js`）

`addLayer` 真实构建时（要素数 ≥ 800）走 `runWithBusy` 显示右下角忙碌卡片，文字带要素数 `正在渲染 3D 图层：ODP（1,777 个要素）`；从隐藏缓存恢复的瞬时路径不显示。

#### D. 聚类参数调优（`assets/cesium-geojson-adapter.js`）

- `pixelRange` 45 → 28（避免全球视角下点被吞进少数大圈）
- `minimumClusterSize` 3 → 4
- 聚类气泡显式设 `horizontalOrigin=CENTER` / `heightReference` 与点一致

### 验证（`verify-fix.js` 浏览器实测）

```
2) 3 个图层（4186 个点）全开时帧间隔 = {avg:582ms, max:727ms}（基线 455ms）
   修复前单层 1116 点即 5620ms/帧
3) 各图层点要素贴地状态：clampToGround=0, none=全部 ✅
4) 关→开 耗时：
   layer_火山_volcanos n=1293  off=9ms  on=12ms
   layer_dsdp n=1116  off=8ms  on=16ms
   layer_odp n=1777  off=9ms  on=13ms
   stats 切换 visible↔hidden 正确
5) 大图层构建忙碌提示 = {during:正在渲染 3D 图层：ODP（1,777 个要素）} ✅
6) 聚类参数 = {pixelRange:28, minSize:4} ✅
ERRORS: none
```

### 改动文件

- `assets/cesium-geojson-adapter.js` — 点贴地策略解耦 + 热循环优化 + 聚类调优
- `assets/cesium-viewer.js` — hide/show 缓存 + 真实构建忙碌提示
- `assets/geojsonloader.js` — 用户图层删除改用 `destroyLayer`（带 fallback）
- `service-worker.js` — `CACHE_NAME` v2.2.6 → v2.2.7

### 关于「聚类是不是没必要」

- Cesium 渲染后端是 **WebGL**（实测 `glVersion: "WebGL 2.0 (OpenGL ES 3.0 Chromium)"`，`renderer: "WebKit WebGL"`），不是 Canvas 2D；`scene.canvas` 只是 WebGL 绘图表面
- billboard（点图标/聚类圈）是**屏幕朝向的 2D sprite**，永远正面朝相机 —— 这是 Cesium billboard 的固有特性，不会随地球曲率变形
- 聚类**仍有必要**：① 上万点直接渲染会撑爆纹理图集 ② 全球视角下点分布密度需要聚合才能看清 ③ 聚类气泡可点击展开
- 「聚类的圈都不在地球表面的感觉」根因就是 CLAMP_TO_GROUND 每帧重算聚类中心位置 → 视觉抖动。改 NONE 后聚类位置稳定在椭球面（实测高度差 0m），感受明显改善
- 后续若仍嫌聚类"飘"，可选方向：① 进一步调小 `pixelRange` ② 改用 `entity.ellipse` 画真正的"地面圆盘"代替 billboard 聚类圈（工作量较大）

### 调试探针（已保存到 `.workbuddy/artifacts/`）

- `perf-3d.js` — 单图层构建耗时三阶段拆解（解析/后处理/add）
- `perf-3d2.js` — icon 形态对比（不同 SVG / 共用 SVG / 内置 PNG / 原生 point）
- `perf-3d3.js` — 帧间隔采样（4 个变体 + 基线）
- `perf-3d4.js` — clampToGround 假设验证（关键证据）
- `perf-3d5.js` — 一次性烘焙贴地方案成本（确认不可行）
- `verify-fix.js` — 修复后回归验证

---

## 2026-08-29 — 3D 视图：禁止自动加载 + 2D 样式全量对齐

### 1. 3D 不再默认进入，刷新后不自动加载

- **移除自动恢复逻辑**：删除 `cesium-viewer.js` 的 `autoRestore3D()`。改为在脚本加载时执行
  `resetPersisted3DState()`，强制把 `localStorage["dupal_toggle_view3d"]` 复位为 `false`
  并取消 `view3dToggle` 勾选 → 刷新页面永远以 2D 启动，不再偷偷下载 4MB 引擎
- **加载全程有提示**：
  - 遮罩层从 `#cesiumContainer`（加载期 `display:none`，根本看不见）改为挂到 `document.body`，
    采用 `position:fixed` + 全屏毛玻璃卡片
  - 三阶段提示：「正在下载 3D 引擎（约 4MB）」→「正在初始化 3D 场景」→「正在渲染图层 n/m：图层名」
  - 下载阶段用 `fetch + ReadableStream` 读 `Content-Length` 实时上报百分比进度条
    （失败时自动回退到普通 `<script>` 注入，不影响可用性）
  - 新增 **取消** 按钮：通过 `_activationSeq` 自增令牌让进行中的流程立即失效，
    并复位开关状态；关闭开关时 `app.js` 会先调 `cancelActivate()` 再 `deactivate()`

### 2. 2D 图层样式在 3D 中同形式展示

- **点要素图标（关键修复）**：Cesium `GeoJsonDataSource` 对 Point 生成的是 **billboard（图钉）**，
  不是 `entity.point`，旧代码改写 `entity.point` 完全没生效 → 3D 一直是默认蓝钉。
  现改为改写 `entity.billboard`，图标直接复用 2D 同源的 `L.GeoMarker.getIconFactory(iconType, iconSize)`，
  把生成的 SVG 转成 data-uri。支持 volcano / hotspot / star / point / volcano-file / 外部文件图标
- **多色显示**：按要素颜色预生成图标（每种颜色一张，20 色调色板最多 20 张），
  single / sequential / field 三种 colorMode 与 2D `getFeatureFillColor` 完全一致
- **图标尺寸**：`layerIconSizeMap[checkboxId] || 20`（geo-config 的 `cesium.pointPixelSize` 优先）
- **透明度对齐**：线 = opacity；面填充 = `Math.min(opacity, 0.45)`（旧代码写死 `opacity*0.4`，
  与 2D `fillOpacity` 不符）；点 = billboard color alpha
- **面边界色**：与 2D 一致改为 `#555`（旧代码误用要素色）
- **标签**：跟随 2D 的「显示标签」全局开关，取 `labelField`（或 Name/name/首字段），
  要素数 ≤3000 才渲染，远景（>6000km）自动隐藏
- **聚类**：跟随 2D 的「点要素聚类」开关，点要素 ≥200 时启用 `dataSource.clustering`；
  自定义圆点气泡 + 数量文字（与 2D 聚类样式同款），**点击聚类气泡可放大展开**
  （对应 2D 的 `zoomToBoundsOnClick`）
- **深度测试**：保持 Cesium 默认（开启），地球背面的标记会被正确遮挡
  （曾误设 `disableDepthTestDistance = Infinity`，会导致背面标记透视显示）

### 修改文件

- `assets/cesium-viewer.js` — 重写加载流程（进度/取消/遮罩挂 body）、`addLayer` 返回 Promise、
  `syncAllLayers(onProgress)` 串行加载并上报进度、新增 `reloadAllLayers()` / `cancelActivate()`、
  点击拾取支持聚类展开
- `assets/cesium-geojson-adapter.js` — 重写点要素渲染（billboard + 同源 SVG 图标）、
  透明度/边界色对齐、标签、聚类气泡、按颜色缓存图标
- `assets/geojsonloader.js` — 新增状态桥接 `_ogv_layerIconMap` / `_ogv_layerIconSizeMap` /
  `_ogv_labelFieldMap` / `_ogv_getLabelEnabled()` / `_ogv_getClusterEnabled()` /
  `_ogv_getDefaultLabelField()`；新增 `syncCesiumLayerStyles()`，聚类/标签开关变化时重建 3D 图层
- `assets/cesium-container.css` — 加载遮罩改为全屏卡片 + 进度条 + 不确定态动画 + 取消按钮
- `assets/app.js` — `view3dToggle.disable` 先取消加载再停用；开关说明文案更新
- `service-worker.js` — 缓存版本 v2.2.4 → v2.2.5

## 2026-08-29 — 3D 视图体验优化：白底 + 聚类居中 + 设置流畅 + 定位可用

围绕 4 个用户反馈的体验问题一次性修复，已在真实浏览器验证（playwright-core + Chrome swiftshader）

### 1. 3D 背景白底，跟随站点黑白模式

Cesium 官方没有「一键浅色模式」开关，但提供了完整 API 组合：需同时设置
`scene.skyBox.show`（1.107+）/`backgroundColor`/`globe.baseColor`/`skyAtmosphere.show`/
`globe.showGroundAtmosphere`/`fog.enabled`/`sun.show`/`moon.show`

| 属性 | 浅色（白底） | 深色（黑底） |
|---|---|---|
| `scene.skyBox.show` | false | true |
| `scene.backgroundColor` | `#ffffff` | `#000000` |
| `scene.globe.baseColor` | `#eceff1` | `#1c1c28` |
| `scene.skyAtmosphere.show` | false | true |
| `scene.globe.showGroundAtmosphere` | false | true |
| `scene.fog.enabled` | false | true |
| `scene.sun/moon.show` | false | true |

- `assets/cesium-viewer.js` 新增 `applySceneTheme()`：从 `documentElement[data-theme]` 读取当前模式
  写入上述属性；`scene.skyBox.show` 不可用时退化为 `= undefined` 并缓存到 `_savedSkyBox`
  以便切回深色时还原
- `assets/app.js` 的 `darkModeToggle.enable/disable` 在 `rebuildGraticuleTheme()` 之后调
  `window.CesiumViewer.applySceneTheme()`，未启用 3D 时内部 `if (!viewer) return` 跳过

### 2. 聚类数字不在中间 — 根因 + 修复

**根因**：Cesium `EntityCluster.addCluster` 中 `cluster.label = _clusterLabelCollection.add()`，
而 `Label` 类的默认值 `horizontalOrigin = LEFT`（值 1）、`verticalOrigin = BASELINE`（值 2）、
`pixelOffset = (0,0)`。我们只改字体/颜色/样式，没改原点 → 数量文字被画到锚点右上方

**已查证**：下载 `Cesium.js` 1.125 + `@cesium/engine` 12.0.1 的 `EntityCluster.js` 源码确认

**修复**：clusterEvent 回调中显式设置
```js
cluster.label.horizontalOrigin = Cs.HorizontalOrigin.CENTER;  // 0
cluster.label.verticalOrigin = Cs.VerticalOrigin.CENTER;      // 0
cluster.label.pixelOffset = new Cs.Cartesian2(0, 0);
```

**枚举值备忘**（已查 Cesium 1.125）：
- `HorizontalOrigin = { CENTER: 0, LEFT: 1, RIGHT: -1 }`
- `VerticalOrigin = { CENTER: 0, BOTTOM: 1, BASELINE: 2, TOP: -1 }`

同时 `ent.label`（要素标签）补 `horizontalOrigin: Cs.HorizontalOrigin.CENTER`，
否则要素名也会被画到锚点右侧半宽处

### 3. ⚙️ 图层设置后 3D 反应慢

**a) 旧 `updateOpacity` 是死代码**（`assets/cesium-geojson-adapter.js`）：
判断 `if (pm.color)` — 但 `entity.polyline.material = Cs.Color.X` 实际是 `ConstantProperty`
包裹的 `ColorMaterialProperty`，`pm.color` 是 Property，需要 `getValue()`，所以旧代码透明度轻量路径
等于没生效，**任何**变更都全量重建

重写 `updateOpacity`：
- 新增 `resolveValue(v, time)` / `extractColor(v, time)` 通用工具
- 兼容四种形态：裸 Color / Property / ColorMaterialProperty / `{color:…}`
- 点/线 = opacity，面填充 = `min(opacity, 0.45)`，polygon.outlineColor 也跟新

**b) 仅透明度变更走轻量路径**（`assets/geojsonloader.js` `reloadLayerWithNewMode`）：
变更前先捕获 `oldMode / oldColor / oldField / oldOpacity`，只有 `styleUnchanged && !forceRebuild && newOpacity !== oldOpacity`
才调 `CesiumViewer.updateLayerOpacity(...)`，否则回退 `CesiumViewer.reloadLayer(...)`
- ⚠️ 比较时按 mode 类型相关字段比较：`(newMode !== "single" || oldColor === newColor)`、
  `(newMode !== "field" || oldField === newField)`，避免对不上号模式时的误判

**c) 重建时有可见提示**（`assets/cesium-viewer.js`）：
- 新增 `#cesiumBusyToast` 轻量右下角 chip（`pointer-events:none` 不挡操作），
  spinner + 文字「正在更新 3D 图层：xxx（N 个要素）」
- `nextPaint()` = 双 `requestAnimationFrame` + `setTimeout(0)`，确保浏览器把提示 DOM
  真正画出来后再执行阻塞任务，避免「点了没反应」
- `runWithBusy(msg, task)` 包装：showBusy → nextPaint → task → nextPaint → hideBusy
- `reloadLayer(checkboxId, opts)` / `reloadAllLayers(opts)` 接受 `{quiet:true}` 静默模式

### 4. 🔍 定位按钮在 3D 无效

**根因**：`assets/geojsonloader.js` `flyToLayer` 只调 `map.fitBounds`，3D 模式下 `map`
是隐藏的，无视觉反馈

**修复**：
- `cesium-viewer.js` 新增 `flyToLayerBounds({west,south,east,north})` → `Rectangle.fromDegrees` + `viewer.camera.flyTo`
- 处理退化范围（单点 / 跨度为 0 → 补 `minSpan = 0.05` 避免 Rectangle 无效）
- 纬度硬边界 `±89.9`（Rectangle 不接受 ±90）
- `geojsonloader.js` 提取 `getLayerBoundsRect(checkboxId)` 统一解析 `layerBoundsCache`
  （可能是 L.LatLngBounds 或带 getBounds 的 Layer），3D 分支直接调 `flyToLayerBounds`
- 范围缺失时 `showToast("⚠️ 该图层暂无可定位的范围", 2500ms)`

### 验证（playwright-core + 系统 Chrome + swiftshader）

```
1) 火山图层要素数 = 1293
2) 3D 已激活
3) 浅色主题：skyBoxShow=false, bg=[1,1,1] 纯白, globeBase 浅灰, skyAtmosphere=false, sun/moon off ✅
4) 聚类探针：hOrigin:0 (CENTER), vOrigin:0 (CENTER), pixelOffset:[0,0], billboard 40x40 CENTER ✅
5) 透明度轻量路径：0.8 → 0.25 无重建 ✅
6) 忙碌提示：显示「正在更新 3D 图层：火山 volcanos（1,293 个要素）」→ 完成后收起 ✅
7) 定位按钮：相机 [1.87°, 0.56°, 4248km] → [-0.003°, 0.071°, 11994km] ✅
8) 深色主题：skyBoxShow=true, bg=[0,0,0], skyAtmosphere=true (星空回来) ✅
ERRORS: none
```

截图 `.workbuddy/artifacts/3d-light.png` / `3d-dark.png`：
- 浅色：白底无星空，聚类红圈数字明显居中
- 深色：黑底带星空，聚类红圈数字明显居中

**调试聚类探针踩坑**：Cesium `EntityCluster.update()` 在相机不动时不重算聚类，
所以注册监听后必须 `viewer.camera.zoomIn(...)` 或 `ds.clustering.enabled = false/true` 强制重算，
否则 `clusterEvent` 不会触发（探针永远 null）

### 改动文件
- `assets/cesium-viewer.js` — 主题/忙碌提示/flyToLayerBounds/updateLayerOpacity/异步 reloadLayer
- `assets/cesium-geojson-adapter.js` — 聚类标签居中/要素标签水平居中/重写 updateOpacity
- `assets/geojsonloader.js` — flyToLayer 3D 分支 + reloadLayerWithNewMode 轻量路径
- `assets/app.js` — darkModeToggle 联动 3D 场景主题
- `assets/cesium-container.css` — `#cesiumBusyToast` 样式
- `service-worker.js` — CACHE_NAME v2.2.5 → v2.2.6
## 2026-08-16 — Cesium 3D 地球集成

### 新功能

- **3D 视图模式**：新增 Cesium 3D 地球引擎，与现有 Leaflet 2D 地图并存，通过「地图设置 → 3D 视图」开关切换
- **数据互通**：`featureCache` 中的标准 GeoJSON 数据直接喂给 Cesium `GeoJsonDataSource.load()`，无需重新 fetch 或解压 gz 文件
- **懒加载**：Cesium 主库（~4MB）仅在首次切换 3D 时从 CDN 动态加载，不影响首屏性能
- **相机同步**：2D↔3D 切换时自动同步视角（Leaflet center/zoom ↔ Cesium camera lat/lng/height）
- **底图映射**：天地图系列、ArcGIS 系列、GEBCO WMS、OSM 等 Leaflet 底图自动映射到对应 Cesium ImageryProvider
- **图层状态同步**：2D 中已加载/勾选的图层切换到 3D 时自动渲染；3D 模式下新增/移除图层实时同步
- **样式映射**：3D 模式复用 2D 的 colorMode（single/sequential/field）、colorField、opacity 配置
- **可选 3D 配置**：geo-config 新增可选 `cesium: { extrudeHeight, clampToGround, pointPixelSize }` 字段

### 新增文件

- `assets/cesium-viewer.js` — Cesium Viewer 初始化、相机同步、图层编排
- `assets/cesium-geojson-adapter.js` — featureCache GeoJSON → Cesium Entities 适配器
- `assets/cesium-terrain.js` — 地形 Provider 配置（支持 Cesium World Terrain）
- `assets/cesium-container.css` — 3D 容器样式与主题适配

### 修改文件

- `index.html` — 新增 `#cesiumContainer` 容器、CSS 引入、3 个 JS 脚本
- `app.js` — TOGGLE_GROUPS 新增 `view3dToggle`，toggleConfig 新增 activate/deactivate 逻辑
- `geojsonloader.js` — 新增 7 处 CesiumViewer 钩子（图层加载/移除/全选/用户图层），暴露内部状态桥接
- `service-worker.js` — 缓存列表新增 4 个文件，版本号 v2.0.5 → v2.1.0

### Bug 修复（同日）

- **3D 视图激活失败 `Cesium.Cartesian3` undefined**：`cesium-viewer.js` 中 `Cesium.Cartesian.fromDegrees` 漏写 `3`（正确为 `Cartesian3`），导致 `undefined.fromDegrees()` 报 TypeError。新增 `getCartesian3()` 回退函数（从 `viewer.camera.position.constructor` 获取构造器），并统一所有 bare `Cesium.` 引用为 `window.Cesium.`
- **Entity geometry outlines unsupported on terrain 警告刷屏**：贴地面要素设置 `outline: true` 触发 Cesium 限制。修复为 `clampToGround` 时 `outline = false`，仅非贴地时启用
- **`markerSize` 不必要依赖 `Cartesian2`**：`Cesium.Cartesian2.fromElements(size, size)` 改为直接传数值 `pointPixelSize`
- `service-worker.js` 版本号 v2.1.0 → v2.1.1

### 3D 交互增强（同日第二轮）

- **缩放至/选中弹窗/多颜色渲染在 3D 下生效**：
  - 新增 `CesiumViewer.flyToFeature(feature)`：包围盒计算 → 相机 flyTo（点要素飞近、线/面飞包围盒矩形）
  - 新增 `CesiumViewer.reloadLayer(checkboxId)`：颜色模式/透明度变更后重建 3D 数据源
  - 新增点击拾取：`ScreenSpaceEventHandler` + `scene.pick`，实体点击弹窗（复用 `GeoUtils.buildPopupContent`，含 ⚲ 缩放至 + 📋 详情按钮）
  - adapter 在实体上存储 `_ogv` 要素引用，颜色计算复用 `GeoUtils.getFeatureColorByIndex/Field`，与 2D 完全一致
- **修复「缩放至导致图层关闭」**：feature-panel 缩放至不再走「隔离图层」逻辑，改为直接定位（3D 飞至 / 2D setView）
- **底图 3D 联动**：切换 Leaflet 底图时同步切换 Cesium 底图（暴露 `window._currentBasemapName` + `baselayerchange` 钩子）；3D 下保留「图层切换控件」可见可点（隐藏 2D 瓦片与其余控件，仅保留底图切换）
- **操作提示自动消失**：3D 提示条「拖拽旋转 · 滚轮缩放 · 右键倾斜」进入 3D 后展示 6 秒自动淡出
- **试验标记**：「3D 视图」开关加 🧪 标记
- **ArcGIS 高程数据源**：`cesium-terrain.js` 支持 `ArcGISTiledElevationTerrainProvider` 加载 ArcGIS World Elevation 3D（公开免费），无需 Cesium Ion Token
- `service-worker.js` 版本号 v2.1.1 → v2.2.0

### 3D 修复（同日第三轮）

- **ArcGIS-影像底图报错 `getDerivedResource`**：`ArcGisMapServerImageryProvider` 在 CDN 构建下存在已知 bug（渲染停止）。改用 `UrlTemplateImageryProvider` 直接访问 ArcGIS 瓦片端点 `tile/{z}/{y}/{x}`
- **图层加载慢（重复移除+添加）**：`addLayer` 改为幂等（已存在则跳过重复 remove+add），消除 `syncAllLayers` + `onDataLoaded` 钩子对同一图层的冗余重建
- **3D 开关状态不一致（刷新后仍开）**：`view3dToggle` 加 `noPersist` 标记，页面刷新后不再恢复 3D 开关状态，避免「开关开、界面 2D」矛盾
- **3D 提示条改为弹窗**：移除常驻的 `#cesiumModeIndicator` 提示条元素和 CSS 动画，改用 `showToast` 弹窗显示「拖拽旋转 · 滚轮缩放 · 右键倾斜」5 秒自动消失
- `service-worker.js` 版本号 v2.2.0 → v2.2.1

### 3D 增强（同日第四轮）

- **刷新后自动进入 3D**：撤销 `noPersist`，`view3dToggle` 恢复持久化；页面加载时若开关为开，`cesium-viewer.js` 的 `autoRestore3D()` 自动激活 3D
- **3D 叠加天地图覆盖层**：天地图全球境界（ibo_w）、地名标注（cva_w）、影像标注（cia_w）、地形标注（cta_w）等瓦片覆盖层现在会叠加到 Cesium 底图之上；切底图时自动重建覆盖层，勾选/取消时实时同步
- **2D 弹窗按钮布局调整**：缩放至/详情按钮从右侧竖排圆形图标改为下方横排文字按钮（与 3D 悬浮窗一致），并移入悬浮窗内容区内部（图层名下方），不再悬浮在窗口外
- `service-worker.js` 版本号 v2.2.1 → v2.2.3

---

## 2026-08-09 — iOS 地图状态持久化修复

### Bug 修复

- **地图状态保存不可靠（iOS）**：原来仅依赖 `pagehide` 事件保存地图中心/缩放，iOS Safari 上 `pagehide` 可能不触发或来不及写 localStorage。升级为三层策略：`moveend` 防抖 500ms 实时落地 + `visibilitychange`(hidden) 即时保存 + `pagehide` 兜底（`geojsonloader.js` → `saveMapState`/`saveMapStateDebounced`）
- **初始化覆盖风险**：新增 `_mapStateReady` 标志，恢复弹窗解决前禁止保存，防止 visibilitychange 在初始化期间把默认坐标覆盖掉用户上次的真实位置

---

## 2026-08-07 — 图层不可选中 + 弹窗按钮外移 + 用户图层永久持久化

### 图层不可选中

- **新增 `layerSelectableMap`**（`geojsonloader.js`）：跟踪每层是否可选中，false 时点击不弹窗不缩放
- **geo-config 优先**（`geo-config.js`）：图层项新增 `selectable: false` 字段，「浙江适飞区(2026-05-12)」默认不可选中
- **优先级**：localStorage 用户设置 > geo-config 默认值 > true（用户开关优先级最高）
- **设置弹窗**：底部新增「可选中」复选框，用户自由开关，持久化到 `saveLayerSettings`
- **点击路径**：Canvas/DOM聚类/DOM非聚类/面线 四种渲染模式均已接入 selectable 检查
- **用户上传图层**：默认 `selectable: true`，可在设置中关闭

### 弹窗按钮

- 缩放（⚲）和详情（📋）按钮从内容区右下角移到 `.leaflet-popup` 外层右侧外边，竖向排列
- `.popup-ext-btn-wrap`（flex column, right: -36px, 垂直居中）替代旧 `.popup-zoom-btn`
- `.leaflet-popup { overflow: visible !important }` 防裁剪
- 测量控件画线测距时弹出的距离标签不再被按钮遮挡

### 用户图层永久持久化

- 用户上传图层始终保存到 IndexedDB + localStorage，不受「记住图层」开关影响
- `saveUserLayerMeta` 始终调用（移除 `isRememberLayerEnabled()` 守卫）
- `restoreUserLayers` 始终执行；「记住图层」开关仅控制 checkbox 初始勾选状态
- 关闭「记住图层」时，上传的图层仍在面板中，但默认不勾选

---

## 2026-08-01 — 新增要素详情面板（属性表翻页 + ECharts 图表）

### 要素详情面板

- **新增 `assets/feature-panel.js`**：右侧滑出面板，双 Tab（属性表 / 图表）
  - 单要素模式：Popup [📋 查看详情] → 属性 key-value 翻页（15条/页）
  - 图层模式：图层面板 [📋] 按钮 → 全部要素多行表格翻页 + 搜索过滤
  - 图表：ECharts 5.5.1 CDN 懒加载；柱状图 / 雷达图 / 饼图；支持对比图层均值
- **新增 `assets/feature-panel.css`**：面板样式（滑出动画、表格、翻页器、响应式）
- **修改 `index.html`**：面板 HTML 容器、popupopen 注入 [📋 查看详情] 按钮、feature-panel.js 引用
- **修改 `assets/geo-utils.js`**：新增 `extractNumericFields(feature)` 和 `computeLayerStats(features)` 工具函数
- **修改 `assets/geojsonloader.js`**：
  - 暴露 `window._featureCache` / `window._layerIdByFileName`
  - 全局入口 `window.openFeatureDetail()` / `window.openLayerAttributeTable()`
  - 图层项新增 [📋] 属性表按钮
  - Canvas 点击回调在 popup 上存储 `_featureRef` / `_layerId`
  - 要素加载时设置 `_fileName` 用于图层反向查找

## 2026-07-26 — 新增图例控件（v2: 几何符号 + 可展开）

### 图例 v2 — 几何符号差异化 + 可展开字段分色

- **`assets/Leaflet.LegendControl.js` 重写**：
  - `_renderGeomSymbol()` 按几何类型显示不同符号：点→SVG 圆形、线→横线、面→方块色块
  - 字段分色图层用 `<details>` + `<summary>` 原生折叠，▶ 箭头 CSS 旋转动画
  - sequential 图层标记「多色」badge，field 图层标记「N 色」badge
  - 所有图层（不论颜色模式）均出现在 legend 中
- **`assets/Leaflet.LegendControl.css` 重写**：增加 `.legend-expandable`、`.legend-expand-arrow`、`.legend-badge`、`.legend-sym` 等
- **`assets/geojsonloader.js`**：`_buildLegendData()` 为每项添加 `geomType`（从 `_geomTypeCache` 或 `featureCache` 快速检测）和 `mode` 字段

### 图例 v1 — 初始实现

- **新增 `assets/Leaflet.LegendControl.js`**：标准 Leaflet 图例控件插件
- **新增 `assets/Leaflet.LegendControl.css`**：CSS 变量主题适配
- **`assets/geo-utils.js`**：`getFieldColorPalette(fk)` 公开方法
- **`assets/geojsonloader.js`**：`_buildLegendData()` / `_refreshLegend()` / `scheduleLegendRefresh()`，7 处钩子
- **`assets/app.js`**：`legendToggle` 开关（默认开启）
- **`index.html`**：引入 CSS + JS

- **新增 `assets/Leaflet.LegendControl.js`**：标准 Leaflet 图例控件插件（`L.Control.Legend`），支持三种图层类型的图例展示：
  - **单色图层**：色块 + 图层名
  - **字段分色图层**：色块 + 图层名 + 所有唯一字段值的子色块列表（实测 PMN/PMS/CFC 等勘探合同区；字段值按字母序排列，限 12 个）
  - **图标图层**：火山/热点/星星 emoji 图标 + 图层名
  - 总图层数 >15 折叠、字段值 >8 折叠
- **新增 `assets/Leaflet.LegendControl.css`**：独立样式文件，适配 `var()` CSS 变量体系（深色/浅色主题自动切换），移动端 160px 窄版
- **`assets/geo-utils.js`**：`getFieldColorPalette(fk)` 公开访问方法（浅拷贝），供图例读取字段值→颜色映射
- **`assets/geojsonloader.js`**：
  - 新增 `window._buildLegendData()`：遍历所有已勾选且已加载到地图的图层，构建图例数据
  - 新增 `window._refreshLegend()` / `scheduleLegendRefresh(delay)`：触发图例控件刷新（150ms 防抖）
  - **7 处钩子**：`loadGeoJSONLayer`(×2)、`removeGeoJSONLayer`、`reloadLayerWithNewMode`(×2)、用户图层添加(×2) 均自动刷新图例
  - 覆盖内置图层（`id^="layer_"`）和用户上传图层（`id^="user_layer_"`）
- **`assets/app.js`**：
  - `TOGGLE_GROUPS` 控件分类新增 `legendToggle`（默认 `checked: true`）
  - `toggleConfig.legendToggle`：创建 `L.control.legend({ position: 'bottomleft' })`，开关控制显示/隐藏
- **`index.html`**：`<head>` 内引入 `Leaflet.LegendControl.css` + `Leaflet.LegendControl.js`（在 Leaflet 主库之后、`app.js` 之前加载）

### 架构设计

- **图例只追踪矢量 GeoJSON 图层**，不追踪底图/覆盖层（底图在多底图控件中已有名称）
- **左下角放置**（与比例尺同在 `bottomleft`），CSS `margin-bottom: 28px` 为底部备案号留空
- **图层勾选/取消勾选、颜色模式切换、字段分色选择、透明度变化（通过重建分支）均自动更新图例**
- 图例数据构建完全基于 `checkbox.checked` + `layerCache[checkboxId]` + `map.hasLayer()` 三重判断，确保只显示真正在地图上的图层

---

## 2026-07-25 v1.9.7 — 修复导出图片 + 面要素标签

### 导出图片终版（第三次迭代）

经三次迭代最终定稿：

| 迭代     | 方案                                            | 问题                                                                |
| -------- | ----------------------------------------------- | ------------------------------------------------------------------- |
| 旧版     | transform 摊平(`offsetLeft`) + `toPng`          | `offsetLeft` 整数截断 → 平移后瓦片错乱                              |
| v1       | 手动加载瓦片(`crossOrigin`) + `toCanvas`        | 天地图不支持 CORS → 底图全白、标注丢失                              |
| v2       | 不做摊平直接用 `toPng`                          | html-to-image 对 `translate3d` 的 SVG 序列化精度不一致 → 平移后错乱 |
| **终版** | **`getBoundingClientRect` 摊平 + 保留 tooltip** | ✅ 瓦片正确、标注可见                                               |

**终版核心变更**（`assets/app.js` `exportMapImage()`）：

1. 用 `getBoundingClientRect()` **子像素精度**计算 pane 位置，清空 transform 改 left/top — 解决 `offsetLeft` 整数截断
2. **filter 移除 `.leaflet-tooltip`** — 面要素标签用 `bindTooltip(permanent:true)` 实现，排除就丢失了
3. 保留瓦片动画禁用 `<style>`、两帧等待、成功/失败恢复逻辑

**后续需求**：经纬度网格、图例等额外元素可通过截图前在 map 容器临时注入来实现

## 2026-07-20 v1.9.6 — 高程读取插件 + 新增 5 图层 + 搜索去重修复

### 高程读取插件（实验中）

- **新增 `assets/Leaflet.ElevationQuery.js`**：标准 Leaflet 插件（`L.Class` + `L.Evented`），点击地图任意坐标查询高程/水深
  - 数据源可配置：`source: 'gebco'`（默认，WMS GetFeatureInfo）｜自定义函数 `{ query(latlng, ctx) }`｜`{ type: 'wms', ... }`，运行时 `eq.setSource(...)` 切换（满足后续换高程源）
  - 单例挂载 `map.elevationQuery({ source })`；API：`enable()/disable()/query(latlng)`；事件 `enable/disable/querystart/result/error`
  - UI：底部居中信息栏 `.elev-query-bar` + 点击点弹窗 `.elev-popup`，复用站点绿色描边、圆角、`feature-popup` 表格式，CSS 变量自动深色
- **配套样式 `assets/elevation-query.css`**
- **设置开关**：地图设置 → 高级 → `读取高程🧪`（默认关闭），`app.js` 的 `TOGGLE_GROUPS` + `toggleConfig` 懒加载单例
- **`index.html`**：引入 `elevation-query.css`（head）与 `Leaflet.ElevationQuery.js`（app.js 前）

### 新增 5 个静态矢量图层

- 全部归入「社会热点专题」分组
- **`浙江适飞区_20260512.geojson.gz`**「浙江适飞区(2026-05-12)」— 浙江省交通运输厅 2026-05-12《关于公布新版浙江省无人驾驶航空器适飞空域范围的公告》
- Natural Earth 数据（来源 <https://www.naturalearthdata.com/）：>
  - **`countries.geojson.gz`**「国家行政区 countries」标注 NAME_ZH → 已加入默认搜索
  - **`geography_marine_polys.geojson.gz`**「海区 geography_marine_polys」标注 name_zh → 已加入默认搜索
  - **`ports.geojson.gz`**「港口 ports」标注 name → 已加入默认搜索
  - **`states_provinces.geojson.gz`**「省级行政区 states_provinces」标注 name_zh（仅图层，未进默认搜索）
- **新增图层配置项 `source`**：`geojsonloader.js` 新增 `layerSourceMap`，UI 构建时填充；`onDataLoaded` 把来源注入要素属性 `数据源`，弹窗/tooltip 展示版权出处

### 修复 searchPriority 搜索结果重复

- **现象**：searchPriority 图层（新增 Natural Earth 层、Gazetteer\_\* 等）同一要素在搜索结果中出现 2 次
- **根因**：`tokenizeFeaturesAsync` 对单要素把同一 token 按出现次数重复 push 进倒排索引，Natural Earth 同值跨多字段（如 CONTINENT/REGION 同为 Asia）导致该要素索引重复
- **修复（geojsonloader.js 三处）**：
  1. `tokenizeFeaturesAsync` 推入索引前去重（根治新索引）
  2. 缓存恢复分支遍历旧索引去重（自修复历史脏缓存）
  3. `matchLayerFeatures`（第零阶段）与 第二阶段 forEach 各自对命中索引去重（结果层双保险）

### 文件变更（v1.9.6）

| 文件                               | 变更                                                |
| ---------------------------------- | --------------------------------------------------- |
| `assets/Leaflet.ElevationQuery.js` | 🆕 新建，高程/水深查询 Leaflet 插件                 |
| `assets/elevation-query.css`       | 🆕 新建，插件样式                                   |
| `assets/geo-config.js`             | ➕ 5 图层配置 + `source` 字段文档                   |
| `assets/geojsonloader.js`          | 🔄 高程源注入 + `layerSourceMap` + 搜索去重三处修复 |
| `assets/app.js`                    | ➕ `读取高程🧪` 开关                                |
| `index.html`                       | ➕ 引入插件 css/js                                  |

---

## 2026-07-05 v1.9.3 — Bug 修复

### 修复横屏模式地图卡死极北坐标

- **移除 `maxBounds` 纬度约束**：删除 `index.html` 中的 `maxBounds: [[-89.8, -Infinity], [89.8, Infinity]]` 和 `maxBoundsViscosity: 1.0`，改用 Web Mercator 投影自然边界
- **`restoreMapCenter()` 加纬度校验**：`geojsonloader.js` 中恢复地图中心前检查 `state.lat` 是否在 [-85, 85] 范围内，超出则不恢复
- **自动清理 localStorage 坏数据**：页面初始化时自动删除 `dupal_map_state` 中纬度越界的条目

### 修复 PWA 更新版号后侧边栏版号不刷新

- **`fetch` 加防缓存**：`app.js` 中 `fetch("service-worker.js")` 改为 `fetch("service-worker.js?" + Date.now())`，确保每次加载都读到最新版本号

### 位置功能重构：移动、拆分、添加实时定位

- **移除 `geoLocateBtn`**：从 `app.js` 的 `TOGGLE_GROUPS` 和点击事件绑定中移除，不再显示在 ⚙️ 地图设置中
- **投点区域新增两个功能按钮**：`pointdrop.js` 的 `initPointDropUI` 改为创建 `.pd-btn-row`，内含「📍 记录现在的位置」和「🗺️ 坐标投点」两个并排按钮
- **新增 `.pd-btn-row` 样式**：`pointdrop.css` 中 flex 行布局，两个按钮等宽
- **高级分类新增「显示当前位置」开关**：`app.js` 的 `TOGGLE_GROUPS` 和 `toggleConfig` 添加 `isLocationTracking`，开启后使用 `watchPosition` 持续跟踪，地图上显示蓝色圆点 + 精度圈

---

## 2026-07-03 v1.8.9 — 图标系统重构 + Canvas 图标自定义 + 聚类视觉统一

### 图标系统架构重构

- **`geo-config.js` 新增 `icon` 字段**：图层配置中可为点要素指定图标类型（内置：`"volcano"/"hotspot"/"star"/"point"`，或外部文件路径），替代原有硬编码 `isVolcanoLayer` / `isHotspotLayer` fileName 判定
- **`Leaflet.GeoMarker.js` 重构**：`createPointMarkerByType` 废弃布尔参数，改为接收 `iconType` 字符串；新增 `createExternalFileIcon` / `createSvgFileIcon` / `getIconFactory`，统一查找链：注册表 → 外部路径 → null（圆形点兜底）
- **内联 SVG 图标**：`createVolcanoSvgIcon` / `createHotspotSvgIcon` 将 `火山.svg` / `热点.svg` 路径数据内联为 JS 模板，支持 `fill="color"` 动态着色；移除 `fetch` SVG 文件机制，解决 404 和同步加载问题
- **注册 6 种图标**：三角形、同心圆、五角形、默认圆点、火山SVG、火焰SVG，`registerIcon` 统一注册

### 聚类视觉统一

- **`createClusterIconWithContent(innerHtml, color, count)`**：所有聚类图标共用此函数，形状 + 纯白计数文本居中
- **五角星聚类**：`createStarClusterIcon` 星形 + 计数居中
- **自定义图片聚类**：`createCustomClusterIcon` 图片水印 + 计数居中
- **内联SVG聚类**：`createInlineSvgClusterIcon` 自动提取 SVG 路径嵌入聚类圆
- **计数文本可读性提升**：白色填充 + 深灰描边（`stroke="#222" stroke-width="1.5" paint-order="stroke"`），根据形状视觉中心调整 Y 坐标（三角形 y=37、五角星 y=28、其他 y=30）
- **`getClusterIconForType` 自动分发**：专用工厂 → 内联 SVG 嵌入 → 默认圆形

### Canvas 渲染图标支持

- **`Leaflet.MarkersCanvas.js` 新增 `iconImage` / `iconImages` / `iconSize` 选项**
- **单色模式**：通过图标工厂生成 SVG dataURL → Image，`ctx.drawImage()` 绘制，保持宽高比
- **多颜色（field）模式**：`_loadCanvasIconColorMap` 扫描所有唯一颜色，为每种颜色生成对应的 Image，`_draw` 中按 `u.color` 查找
- **加载时序优化**：`afterColorUpdate()` 在颜色更新完成后才生成图标映射

### 设置弹窗增强

- **图标下拉选择器**：6 种内置图标 + 自定义上传，选中时实时生成预览
- **自定义图标上传**：支持 SVG/PNG/ICO，转 dataURL 存 localStorage
- **图标大小调节**：8-64px 数字输入框
- **名称字段保留默认**：`labelField` 优先读取 `labelFieldMap[checkboxId]`（geo-config 配置），用户未修改时不变
- **弹窗高度修复**：`.layer-dialog-content` flex 布局，`.dlg-tab-content` 可滚动
- **默认圆点预览修复**：初始化时始终调用 `updateIconPreviewFromSelect`
- **恢复默认修复**：用 `defaultIconMap` 保存 geo-config 默认图标，恢复时回到配置值

### Service Worker 更新修复

- **`app.js`**：保存 SW registration 引用，刷新前发 `postMessage({action:'skipWaiting'})` 激活新 SW
- **`service-worker.js`**：新增 `message` 事件监听处理 skipWaiting，`location.reload()` 后新版本真正生效

### 文件变更（v1.8.9）

| 文件                              | 变更                                                       |
| --------------------------------- | ---------------------------------------------------------- |
| `assets/Leaflet.GeoMarker.js`     | 🔄 全面重构，内联 SVG 图标 + 统一聚类工厂                  |
| `assets/Leaflet.MarkersCanvas.js` | ➕ `iconImage`/`iconImages` 选项，`ctx.drawImage` 图标绘制 |
| `assets/geojsonloader.js`         | 🔄 图标系统 + Canvas 多颜色 + 设置弹窗 + 缓存修复          |
| `assets/geo-config.js`            | ➕ 图层 `icon`/`color` 配置字段                            |
| `assets/geojsonloader.css`        | 🔄 弹窗高度自适应                                          |
| `assets/app.js`                   | 🔄 SW skipWaiting 发送                                     |
| `service-worker.js`               | ➕ message 事件监听，版本 v1.8.9                           |
| `assets/dialog.css`               | 🔄 弹窗样式优化                                            |

🔴 **已知问题**：Canvas 渲染下注册 SVG 图标（三角形/火山/火焰等）在 field 分色模式下不改色，仅默认圆形正常。见 Skill `canvas-icon-multicolor-bug`。

---

### 地名搜索增强

- **搜索结果积累图层**：点击天地图地名搜索结果后，自动创建/追加到 `🔍 地名记录 + 时间戳` 用户图层（支持逐步叠加、可搜索、可控制显示）
- **API 字段全保留**：POI 全部字段（`name` / `address` / `phone` / `poiType` / `source` / `hotPointID` / 经纬度）写入要素属性表，`Name` 排第一作为弹窗标题
- **显示增强**：搜索结果列表展示名称 + 地址 + 电话，title 悬浮展示全部字段

### GPS 定位 + 位置记录

- **地图设置 → 操作 → `📍 定位当前位置`**：调用浏览器 Geolocation API 获取 GPS 坐标
- **记录弹窗**：定位成功后弹窗输入备注 + 分类，保存到 `📍 位置记录 + 时间戳` 用户图层
- **Toast 进度提示**：定位中显示 "📍 正在获取位置…"，成功后关闭 Toast

### 图层会话化 + 持久化修复

- **会话级图层命名**：地名记录和位置记录改用时间戳命名，每次刷新生成新图层，旧图层保留可查
- **IDB 持久化修复**：`addUserLayer` 在传入 `existingPersistentId` 时跳过 IDB 保存，改用手动 `setCache` + `saveUserLayerMeta`

### 通用要素计数

- **`updateLayerCount()`**：所有图层搜索索引构建完成后自动显示 `(N 点/线/面/要素)` 计数
- **函数提前声明**：修复 IDB 缓存恢复路径报 `not defined` 的错误

### 帮助文档整理

- **`static-vector-help.md`**：7 张数据来源表格改为纯文本列表
- **`MEMORY.md`**：新增 MD 文档约定（尽量不用表格）

## 2026-06-20 v1.8.5 — 付费高级功能系统

### 付费激活码系统

- **`assets/codes.json`**: 5 个 6 位随机数激活码，每月可更新替换
- **`app.js`**: premium 模块合并入 app.js，`premiumCheck()` / `showPremiumActivation()` 全局 API
- **`dialog.css`**: 新增 `.premium-dialog` / `.premium-input` / `.premium-btn` 样式
- **开关控制**: 地图设置 → "高级" → "高级功能" 开关，开启后弹激活码输入框
- **付费门槛**: 下载 GeoJSON 功能需要激活后才能使用（`premiumCheck()` 拦截）
- **URL 自动激活**: `?activate=837291` 参数扫码直达激活，sessionStorage 标记后 Toast 提示
- **激活后二维码**: 激活成功弹窗切换为 QR 码（`?activate=CODE` 网址），手机扫码同步激活
- **开关自动同步**: 已激活用户刷新页面后高级功能开关自动开启
- **清理保护**: `doRefresh()` 保留 `ogv_premium_active` 不被 `localStorage.clear()` 清除
- **`README.md`**: 新增"高级功能"章节，内测激活码 `837291`

### 地图设置重构

- **按钮型 toggle**: TOGGLE_GROUPS 新增 `type: "button"` 支持，渲染为 `<button class="action-btn">`
- **导出图片**: 从版号菜单移入地图设置 → "操作" → `📷 导出图片` 按钮
- **深色模式**: 从"显示"分类移入"高级"分类，与高级功能同组
- **`main.css`**: 新增 `.action-btn` 按钮样式，flex 自适应布局

### 样式修复

- **`dialog.css`**: 补回 `.toast-cnt` / `.toast-msg` / `.toast-action` / `.toast-close-btn` 样式（CSS 重构时遗漏）
- **`dialog.css`**: `text-indent` 从全局 `.app-dialog .dialog-body p` 改为 `#_mdBody > p`，仅 MD 文档直接段落缩进

### 帮助文档更新

- **`docs/static-vector-help.md`**: 下载 GeoJSON 改为高级功能描述
- **`docs/local-layer-help.md`**: 新增"高级功能：下载 GeoJSON"章节，说明格式转换用途

## 2026-06-19 v1.8.4 — 深色模式重构 + 天地图地名搜索

### CSS 变量体系与深色模式

- **全面引入 CSS 变量体系**：`main.css` / `dialog.css` 约 70 个 `--xxx` 变量，日间/深色模式只靠 `:root` / `[data-theme="dark"]` 切换
- **深色模式重新配色**：面板背景 `#111`、模块背景 `#181818`、文字 `#eee`，简约黑白风格
- **移除 `@media (prefers-color-scheme)`**：主题由 JS 开关 `data-theme` 属性唯一控制，`color-scheme` 随开关同步
- **清理 50+ 处硬编码颜色**：状态灯、Tooltip、版本号、按钮、搜索框、折叠区等全部改用 `var(--xxx)`

### pointdrop 样式分离

- **新建 `assets/pointdrop.css`**：提取 `pointdrop.js` 中 20+ 处 `style.cssText` 内联样式为 `.pd-*` 类
- **移除琥珀色系**：投点编辑器从黄/棕色改为中性黑白色（跟随 `--xxx` 变量）
- **删除 `geojsonloader.css` 中约 50 行旧投点样式**

### 弹窗样式归集

- **dialog.css 统一管理所有弹窗**：从 `main.css` 移入 Leaflet Popup/Tooltip 样式，从 `geojsonloader.css` 移入 `.feature-popup`
- **dialog.css 无硬编码色**：弹窗标题、边框、确认框按钮、代码块、表格、引用块等全部使用 `--dlg-*` 变量
- **移除自定义 tooltip**：搜索结果悬浮卡片改用浏览器原生 `title` 属性，删除 60 行 JS + 30 行 CSS

### 侧边栏按钮布局

- **上传/文件夹按钮 flex**：新增 `.upload-btn-row`，`flex-wrap: wrap; flex: 1 1 140px`，宽时并排窄时折行
- **投点编辑器按钮 flex**：`.pd-action-btn` / `.pd-clear-btn` / `.pd-gen-btn` 同样 `flex: 1 1 80px`
- **上传/文件夹/投点按钮统一风格**：删除 `--upload-*` 和 `--folder-*` 变量，三按钮共用中性样式

### 天地图地名搜索

- **新增 `tiandituSearch()`**：调用天地图 API V2 地名搜索（`queryType=7`），通过 `window.__tiandituSearch` 全局暴露
- **无结果时显示搜索按钮**：点击 `🔍 搜索地名「...」` 触发 API 请求
- **结果显示**：`🗺️ 地名` 标签 + 名称地址 + `title` 完整信息，点击飞至该位置（`map.setView`）

### 文件变更（v1.8.4）

| 文件                                                | 变更                                              |
| --------------------------------------------------- | ------------------------------------------------- |
| `service-worker.js`                                 | ➕ `pointdrop.css` 缓存，版本 v1.8.4              |
| `index.html`                                        | `window.TDT_TK` 暴露 key；`upload-btn-row` 包装器 |
| `assets/main.css`                                   | 🔄 深色模式简化、变量体系、按钮 flex              |
| `assets/dialog.css`                                 | 🔄 弹窗样式归集、变量化                           |
| `assets/pointdrop.css`                              | 🆕 新建                                           |
| `assets/geojsonloader.js`                           | 🆕 天地图搜索、原生 title                         |
| `assets/pointdrop.js`                               | 🔄 移除 inline styles                             |
| `assets/geo-utils.js`                               | 🔄 feature-popup 标题内联样式改为 class           |
| `docs/overview.md`                                  | 🗂️ 从根目录移至 docs/                             |
| `assets/bk/Leaflet.VectorGrid-master/docs/main.css` | ℹ️ 第三方 demo 文件，无需修改                     |

### 新增文档

- 创建 `docs/static-vector-help.md`：静态矢量要素使用说明 + 全量数据来源表格（7 分组、30+ 图层）
- 创建 `docs/local-layer-help.md`：本地图层使用说明，含拖拽/上传/PWA 打开/投点功能说明

### Dialog 优化

- **dialog.css**: MD 弹窗内容区文字断行处理（`word-break: break-word` + `overflow-wrap: break-word`），段落/列表首行缩进两格
- **dialog.js**: 更新为 v1.2.0，完善 API 文档，新增声明式 `data-dialog` 绑定，底部添加 ES Module 迁移注释

### CSS 基色变量体系重构

- **`main.css`**：引入 `--c-*` 基色（16 个）+ `var()` 语义别名体系，深色模式从 44 行缩到 16 行
- **`dialog.css`**：同样重构为 `--cd-*` 基色 + 别名体系，深色模式从 48 行缩到 18 行
- **颜色精简**：灰色背景 `#fff` / `#f5f5f5` 两级，灰色文字 `#333` / `#666` / `#999` 三级，绿色统一 `#99cc99`
- **标题颜色统一**：`.toggle-section summary` 从 `var(--accent)` 改为 `var(--section-text)`
- **图层触发按钮**：文字 `--text-muted` → `--text-primary`，默认 opacity 0.85，hover 恢复 1

### 架构重构

- **index.html**: 侧边栏骨架从 JS 迁移到 HTML，新增完整 DOM 结构（标题栏、搜索栏、图层区、本地区、DEM 区），减少 JS 依赖
- **CSS 开关**: 侧边栏展开/收起从 JS `classList.toggle` 改为纯 CSS Checkbox Hack（`#sidebarToggle:checked ~ .layer-panel`）
- **模块化布局**: 新增 `.panel-module` 统一类管理所有侧边栏内部组件间距（`margin-bottom: 6px`）
- **样式清理**: 约 150 行样式从 `geojsonloader.css` 迁移到 `main.css`，删除重复声明
- **CSS → main.css 迁移**: `.help-icon` / `.help-icon-lg` / `.summary-title` / `.file-input-hidden` / `.panel-title` / `.title-right` / `.panel-module` / `.upload-btn` / `.folder-btn` / `.local-hint` / `.empty-hint` 等

### 交互优化

- **声明式弹窗**: 新增 `data-dialog` HTML 属性 + `dialog.js` 自动绑定，帮助图标无需写 JS 事件（`geojsonloader.js` 删除约 30 行手动绑定）
- **帮助图标统一**: `aboutLink` 从 `<a class="about-link">` 改为 `<span class="help-icon help-icon-lg">`，与图层组 `?` 图标标签一致；全部添加 `tabindex="0" role="button"`
- **标题栏右对齐**: `?` 和 📌 用 `.title-right` + `margin-left: auto` 推到右侧
- **面板开合持久化**: 新增 `initDetailsPersistence()`，`[data-persist-details]` 属性自动保存/恢复 `<details>` 状态
- **图层展开**: 新增 `expandToLayerGroup(cbOrId)` 抽象函数，在 checkbox change / restore / addUserLayer 中统一调用
- **搜索持久化**: 搜索勾选的图层调用 `persistLayerCheckState()` 保存状态，刷新后可恢复
- **Ctrl+F 修复**: 改用 `sidebarToggle.checked = true` 替代已删除的 `classList.add("active")`
- **移除自动折叠**: 删除 `app.js` 中 toggleSection 自动折叠逻辑，开合完全由用户控制

### Bug 修复

- **复选框颜色回归**: 恢复 `.layer-item input[type="checkbox"]` 自定义 `appearance: none`，`--layer-color` 显示各图层专属颜色而非统一绿色
- **搜索展开图层**: 搜索点击结果时同时展开子组 (`details.layer-group`) 和父级 section
- **展开逻辑覆盖**: 修复图层恢复 (`restoreLayerCheckStates`) 和用户图层创建 (`addUserLayer`) 时未展开面板的问题
- **残留 JS 面板代码**: 3 处 `panel.classList.add("active")` 改为 `sidebarToggle.checked = true`

### 细节

- **搜索栏移至顶部**: 搜索栏调到地图设置之上，优先搜索
- **地图设置重排**: "编辑测量"和"图层控件"顺序互换
- **localStorage key 统一**:
  - `yugis_sidebar_pinned` → `dupal_sidebar_pinned`
  - `yugis_panel_width` → `dupal_panel_width`
  - `clusterEnabled` → `dupal_cluster_enabled`
  - `labelEnabled` → `dupal_label_enabled`

## 2026-06-19 v3 — CSS 变量体系 + 深色模式重设计 + pointdrop 样式分离

### CSS 架构重构

- **main.css / dialog.css**: 全面引入 CSS 变量体系（`--panel-bg`、`--section-*`、`--text-*`、`--dlg-*` 等共约 70 个变量）
  - 日间/深色模式只靠修改变量值，无需重复写选择器
  - 新增 `[data-theme="light"]` 和 `[data-theme="dark"]` 属性选择器，用户手动开关双向可控
  - 深色模式重新配色：`#1c1c20` 面板背景、`#e0e0e0` 高对比文字，更柔和专业
- 修复约 35 处硬编码颜色改用 `var(--xxx)`（状态灯、搜索框、折叠区、按钮、版本号、Tooltip、Popup 等）
- 新增 `--panel-shadow` 变量

### pointdrop 内联样式分离

- **新建 `assets/pointdrop.css`**: 提取 pointdrop.js 中约 20 处 `style.cssText` 内联样式，统一为 `.pd-*` 类
  - 继承 main.css 的 `--xxx` 变量体系，自动适配深色模式
- **pointdrop.js**: 完全移除所有 `style.cssText` 和内联样式，改用 `className`
- **geojsonloader.css**: 删除约 50 行旧投点样式，迁移至 pointdrop.css
- **index.html**: 引入 pointdrop.css
- **删除死代码**: `__yugis_justResized` 变量及相关逻辑
- **dialog.js 文档**: 完善描述说明，新增 `data-dialog` 声明式绑定文档和 ES Module 迁移注释

---

### 新增网络底图图层

- 新增 **GEBCO-水深地形**（WMS，`GEBCO_LATEST`）：全球权威水深标准，阴影浮雕渲染，默认底图可见
- 新增 **GEBCO-水深平面**（WMS，`GEBCO_LATEST_2`）：高程着色平面版，更多底图模式可见
- 新增 **EMODnet-多色水深**（WMS，`emodnet:mean_multicolour`）：欧洲海洋数据网络，更多底图模式可见
- 新增 **Macrostrat-全球地质**（XYZ，`tiles.macrostrat.org`）：全球统一地质图，更多底图模式可见
- 首次引入 `L.tileLayer.wms()` WMS 图层类型（GEBCO 使用 1.1.1，EMODnet 使用 1.3.0）

### 底图排序调整

- 图层列表顺序：ETOPO → 天地图 → ArcGIS → GEBCO/EMODnet/Macrostrat → OSM
- GEBCO-水深地形 加入默认底图（关闭「更多底图」时仍可见）

### 版本号

- Service Worker 缓存名称升至 `v1.8.1`
- README 底图服务表格同步新增 GEBCO、EMODnet、Macrostrat 三行

### 图层恢复弹窗确认

- 图层记忆功能由「自动恢复」改为「弹窗询问」：重新访问时检测到已保存的图层状态，弹出确认弹窗询问用户是否恢复
- `dialog.js` 新增 `showConfirm(message, opts)` 全局函数，返回 `Promise<boolean>`，复用现有 `.app-dialog` 样式体系
- `dialog.css` 新增确认弹窗样式（`.confirm-dialog`、`.confirm-btns`、`.confirm-ok/cancel`），含深色模式适配
- `geojsonloader.js` 新增 `hasSavedLayerState()` 和 `clearAllLayerStates()` 辅助函数
- 用户点「不恢复」时清除所有 localStorage 图层状态 + IDB 缓存，保持干净状态
- 保存机制不变，仅修改恢复逻辑为弹窗确认

---

## 2026-06-07 — v1.8.0

### 底图控件重构

- 新增「更多底图」开关（地图设置内），默认关闭，控制 ArcGIS 扩展底图的显示
- 新增「天地图地名标注」多选叠加层，标注独立于底图控制
- 重构底图控件为动态重建机制（`rebuildLayerCtrl`），开关底图时不用刷新
- 默认底图改为 `ArcGIS-海洋`
- 默认状态下单选图层精简为 9 个底图
- 天地图影像/矢量/地形移除内置标注层，改为纯底图
- 删除冗余的「天地图纯影像」条目
- 删除废弃的 `tdtImgAnno`/`tdtImgLayer2`/`tdtVecAnno`/`tdtTerAnno` 变量

### 底图名称精简

- 图层控件所有带「底图」后缀的名称均移除冗余字眼：
  - `ArcGIS-影像底图` → `ArcGIS-影像`
  - `ArcGIS-街道底图` → `ArcGIS-街道`
  - `ArcGIS-海洋底图` → `ArcGIS-海洋`
  - `ArcGIS-世界地形基础底图` → `ArcGIS-世界地形`
  - `ArcGIS-地形底图` → `ArcGIS-地形`
  - `天地图影像底图` → `天地图影像`
  - `天地图矢量底图` → `天地图矢量`
  - `天地图地形底图` → `天地图地形`
- 多选图层「全球境界」→「天地图全球境界」，风格统一
- 备注「OSM底图\_边界有误慎用」→「OpenStreetMap」

### 侧边栏视觉美化

- 重写 `.layer-section-content`：flex 布局 + gap 间距替代默认块级显示
- `details.layer-group` 卡片化设计：圆角、边框、hover/展开时阴影过渡
- 图层组 summary 浅绿背景 + 展开时分割线
- `.layer-plain` 无分组容器添加卡片边框
- 清理 `geojsonloader.css` 中与 `main.css` 冲突的冗余样式（`details.layer-section`、`.layer-plain` 等）
- 移除 `.layer-group-children::before` 左侧装饰竖线、`.layer-item:has(:checked)` 的 `box-shadow` 绿条、`.layer-group-arrow` 透明度过渡
- 深色模式全线适配

### 组状态指示器

- 从 8px 到 16px 圆形徽章再到 10px 纯色圆点，最终定稿为简洁风格
- `display: inline-flex` + `min-width/min-height` 确保正圆
- 仅用颜色区分状态，移除 border/shadow/文字（✓/◐/⏳/✕）
- 组圆点与图层要素状态联动：`updateLayerItemStatus` 自动触发 `syncGroupLoadingStatus`

### 搜索功能重写

- 修复搜索索引永不重建的根因：UI 初始化时 `searchRegistry.push` 提前占位所有 checkboxId，`onDataLoaded` 中 `if (!searchRegistry.find(...))` 永远为 false
- 修复为判断 `if (!searchIndexMap[checkboxId])`，仅当真正有索引数据时才跳过
- `buildSearchIndex` 增加 `.catch()` 处理 IDB 缓存异常降级
- 搜索输入框增加 `:disabled` CSS 样式，索引构建时视觉可辨识
- 搜索结果添加 emoji 前缀：📁 图层名 / 📍 要素属性
- 搜索结果点击要素时，若图层未加载自动先加载再高亮定位
- 新增 `_loadedCallbacks` 回调队列和 `fireLoadedCallback` 触发机制
- 提取 `highlightAndLocateFeature` 为独立函数
- 搜索第二阶段改为双源策略：优先 `searchIndexMap`，兜底 `featureCache`
- 搜索第二阶段只搜索当前已勾选的图层（还原 `cb.checked` 检查）
- 全局 `Ctrl+F` 聚焦搜索框并自动弹出侧边栏

### 用户上传图层持久化

- `Leaflet.GzIdbLoader.js` 新增 `delCache(key)` 和 `deleteSearchIndex(cacheKey)` 方法
- 上传图层时保存 GeoJSON 数据到 IDB（key: `user_geo_<persistentId>`）
- 搜索索引改用 `user_<persistentId>` 作为 cacheKey 写入 IDB
- localStorage 维护持久化图层列表 `dupal_user_layers`
- 页面初始化时 `restoreUserLayers()` 自动恢复所有用户上传图层
- 删除图层时清理内存 + IDB 缓存 + localStorage 记录

### 剪贴板自动识别开关

- 地图设置新增「自动识别剪贴板」开关（默认开启）
- 关闭后全局粘贴监听和切页自动读取均跳过
- 状态持久化到 localStorage `dupal_toggle_clipboard`

### GeoJSON 路径优化

- 去除域名分支判断逻辑，统一优先走相对路径，失败回退 COS 直连

### 地图设置开关 - 数据驱动重构

- 10 个重复的 toggle-bar HTML 块抽象为 `TOGGLE_GROUPS` 数据数组（显示/控件/数据三分类）
- 新增分类标题 `.toggle-category` 标签，开关按组显示
- 浅色/暗色模式同步适配分类标题样式

### 创建 assets/app.js 应用管理模块

- 从主脚本中拆出 ~290 行非地图核心逻辑：
  - 版本号读取（fetch service-worker.js → CACHE_NAME）
  - 版号点击 → 清理菜单（clearSWCache / clearIDB / doRefresh）
  - 导出地图图片（`exportMapImage` + Ctrl+E 快捷键）
  - SW 更新弹窗（`_showUpdateToast`）
  - Service Worker 注册
- 新增「自动识别剪贴板」和「记住图层」开关初始化
- `dialog.js` 移入 `<head>` 最早加载，确保 `showToast` 全局可用

### 控件懒加载重构

- scale / mousePos / Geoman 不再页面启动时提前创建控件实例，改为用户打开 toggle 时才 `addTo(map)`
- `toggleConfig + initToggle` 移入 `app.js`，与应用设置主题一致
- `rebuildLayerCtrl` 暴露为 `window.rebuildLayerCtrl`
- 控件初始化顺序：鼠标坐标 → 编辑测量（优先加载鼠标坐标）
- 修复：`initToggle` 初始同步增加 `if (checked) cfg.enable()` 分支，解决懒加载控件默认不显示
- 修复：`map.hasControl` 不存在导致报错，改用 `cfg.control.addTo(map)` 直接添加

### 文件结构拆分

- `geojsonloader.js` 从 3944 行降至 3366 行：
  - 图层路径和分组配置 → `assets/geo-config.js`（97 行，通过 `window.*` 暴露）
  - 外部文件导入（loadFileAsUserLayer / drag-drop / PWA launch）→ `assets/file-handler.js`（463 行）
- 对应 `index.html` 新增 `<script>` 标签，`service-worker.js` 缓存列表同步更新
- 保留待拆分（内部耦合度高）：文件/文件夹上传（~200行）、搜索功能（~729行）

### 1.8.1 Bug 修复

- 全选/全不选操作不持久化 → 新增 `persistLayerCheckState(cb, checked)`，覆盖 4 条全选路径
- 用户图层 checkbox 增加 `dataset.persistentId` 属性
- app.js 中 toggle 渲染在 toggleConfig 之后执行 → 调整到之前（`getElementById` 拿到 null）

### 点投 Toast 统一

- 删除 `pointdrop.js` 自建轻量 `showToast`（~20 行 inline 样式）
- 改用全局 `window.showToast`（来自 `dialog.js`），样式统一
- 搜索索引构建时增加 toast：`⏳ XX 正在建立搜索索引…` → `✅ XX 搜索索引就绪`

### 面板滚动重构

- 新增 `.panel-scroll` 容器，包裹地图设置 + 搜索栏 + 图层列表，统一滚动
- 版号 `#appVersion` 固定在面板底部（flex-shrink: 0）
- 移除 `.toggle-body` 的独立 `max-height: 300px` 和 `overflow-y: auto`
- 暗色模式同步适配滚动条

## 2026-06-06

### 侧边栏全面重构

- **布局重组**：顶部标题"OGV-海洋地质一张图" → ⚙️ 地图设置 → 🔍 搜索框 → 📑 图层要素（预制数据） → 🗺️ 本地图层查看（用户上传+投点）
- **图层组改用 `<details>` + `<summary>`**：原生折叠/展开，Ctrl+点击全开全关，全选 checkbox 同步状态
- **地图设置折叠面板**：首次访问默认展开，点击面板其他区域自动折叠，状态持久化到 localStorage
- **本地图层查看独立面板**：移除"用户上传图层"文字，新增空状态提示 + 拖拽说明，全选 checkbox
- **全选 checkbox 状态双向同步**：加载完成后自动同步上级组勾选状态，解决"已加载但勾选框未勾上"的 bug
- **搜索栏样式优化**：字体 13px、圆角 6px、高度对齐折叠面板
- **投点编辑器**移到上传按钮上方，加底部间距

### UI 细节打磨

- `.cluster-toggle-bar` 重命名为 `.toggle-bar`
- 侧边栏圆角 `max(6px, 0.6vw)` 与地图一致
- 钉住时面板与地图间距 2px
- 面板整体 `user-select: none`，搜索框保持可选
- DOM 空白文本节点间隙消除（`font-size: 0`）
- `.layer-panel` padding 统一 `8px`

### 功能增强

- ⓘ 关于链接改为 `showMarkdown("README.md", "关于本站")` 弹窗渲染 README
- PWA 更新弹窗显示版本号"新版本 v1.6.20 已就绪"
- Dialog 模态遮罩点击关闭
- 搜索索引完成后显示"🔍 索引已就绪，输入关键词搜索"

### Dialog 弹窗增强

- Markdown 弹窗新增折叠目录（取一级标题为目录名，展示二/三级标题）
- 正文 h2/h3 自动编号（CSS counter），目录同步显示编号
- 表格添加边框、表头背景色、隔行变色，支持深色模式
- 右下角回到顶部按钮，滚动超过 300px 显示
- 联系内容移到 README 顶部，新增论文投稿邀请

### 深色模式

- 侧边栏全面支持 `prefers-color-scheme: dark`
- 覆盖：面板、折叠区、搜索框、图层组、图层项、按钮、版本号、用户上传
- 投点编辑器深色适配（背景、输入框、表格、表头）

### 加载策略优化

- 根据域名智能选择路径：`dupal.cn` → COS 优先，其他 → 本地优先
- 两条路径互为主备，任一路径失败自动回退

### 文档与工具

- 全面重写 README.md，整合 about.html 完整数据来源与技术栈
- 新建 `docs/REFERENCES.md` 记录数据来源、技术引用、部署信息
- 新建项目级 skill `update-changelog`，可随 git 跨设备
- PWA 更新弹窗改为不自动消失（`duration: 0`）

---

## 2026-06-04

### Leaflet.VectorGrid 测试

- 用 `L.vectorGrid.slicer()` 替代手动三副本方案
- **关键修复**：`L.SVG.Tile` 的 `_drawing` 标志未设置导致 fill 不可见
- 解决：在 `rendererFactory` 中设置 `r._drawing = true`

### Shapefile 中文乱码踩坑

- 尝试过 4 种方案（修改 shp.js、注入 .cpg、自动检测编码）均不理想
- **最终方案**：不自动注入，只做警告提示，由用户自行修复数据源
- `companionExts` 扩展为 8 个文件类型（.dbf .shx .prj .cpg .xml .sbn .sbx）
- GB2312 编码自动修正为 GBK（浏览器不支持 GB2312）

---

## 2026-06-03

### 底图重构

- 新增 ETOPO 2022 全球底图（高清/普通两个版本）
- **代码重构**：统一定义 `baseLayers` 常量，删除重复的 `allBaseLayers`
- 新增 `createWorldCopyImageOverlay()` 解决 ETOPO 跨 180° 消失问题
- 修复存储键名 typo：`dupal_basemap` → `yugis_basemap`
- 默认底图改为 `etopohighLayer`（高清版）

---

## 2026-06-02

### 侧边栏图钉功能

- 新增图钉按钮（📌），可将侧边栏钉住进入文档流
- 钉住时面板改为 `position: relative`，与地图形成 flex 布局
- 状态存入 `localStorage`，刷新后自动恢复

### 导出地图图片方案演进

- **v1** → **v5** 多次迭代，最终采用 `html-to-image` + `filter` 回调
- 彻底解决线/面偏移、SVG `<use>` 404、DOM 恢复报错等问题
- 当前方案（v5）：用 `filter` 回调排除控制节点，节点不离开 DOM

---

## 2026-05-26

### 导出地图图片功能

- 用 `html2canvas` 实现地图导出
- 所有瓦片图层加 `crossOrigin: 'anonymous'`
- 绑定 Ctrl+E 快捷键触发导出

### 备案号 + GitHub Actions

- 备案号 `蜀ICP备2025119436号-2` 加在地图右下角
- 新建 `.github/workflows/deploy-cos.yml`，push 时自动同步到腾讯云 COS

### About 页面

- 新建 `about.html`，包含功能概览、数据来源、技术栈说明
- 侧边栏新增 ℹ️ 按钮入口
- 重构为头/身/脚布局，自动生成 TOC 目录

### 新增图层

- 热液喷口（721点）→ "海底矿产资源" 组
- 洋中脊岩样（5个图层，共 3470 点）→ "洋中脊作用域" 组

---

## 2026-05-24

### 线/面标签显示功能

- 线/面要素支持 tooltip 显示
- 修复 `labelToggle` HTML 默认 `checked` 与 JS 状态不一致

### 投点编辑器优化

- 粘贴框固定尺寸（252px × 48px）
- 全局粘贴监听 + 剪贴板自动读取
- 重复内容跳过（防重复触发）
- 表格列宽按列名字符数动态计算

### 状态圆点点击下载 GeoJSON

- 绿色（loaded）状态圆点支持点击下载对应 GeoJSON 文件
- 预置图层优先从缓存取完整 features，用户上传图层直接从内存取

---

## 2026-05-23

### 底图选择持久化

- `localStorage` 存储底图选择，刷新后自动恢复

### Popup 标题自动识别

- 自动不区分大小写查找 `name` 字段，显示为绿色粗体标题

### 侧边栏宽度可调节

- 面板右侧添加拖拽手柄，宽度范围 180-500px
- 宽度存入 `localStorage`，刷新后保持

### 搜索功能增强

- 搜索框右侧加清空按钮（×）
- 搜索结果区域 max-height 改为 65vh
- 搜索结果点击定位：点用 `panTo`，线/面用 `flyToBounds`

### 倒排索引搜索

- 所有数据集加载后都构建倒排索引（分词 + 交集查询）
- 支持中英文混合搜索、模糊匹配
- 索引构建状态提示（"建立搜索索引中..."）

### 增量颜色更新

- 所有颜色模式（single/sequential/field）均走增量路径
- 利用缓存的 `properties` 字段重算颜色，避免全量重建

---

## 2026-05-22

### 拖入文件夹支持

- 通过 `webkitGetAsEntry()` 检测是否为目录
- 目录：递归扫描收集所有文件后走文件夹上传逻辑
- 单文件：走原有 `loadFileAsUserLayer` 通道

### 文件夹上传支持裸 SHP 文件

- 用 JSZip 将配套文件打包成内存 zip → 喂给 `shpjs` 解析
- 缺少配套文件不阻断，记录到 `warnings` 数组统一提示

### 强制刷新自定义选项

- 版本号双击弹出三选项对话框（仿 iOS ActionSheet 风格）
- 选项：仅清空 SW 缓存 / 清空 SW + GeoJSON 数据库 / 取消

---

## 2026-05-21

### 反子午线渲染最终方案

- **放弃坐标修正**，改用**三副本方案**（worldCopy）
- 不做任何坐标修正，直接在 [-360, 0, +360] 三个位置各渲染一份
- 让跨 180° 的面自然连续显示（和底图瓦片效果一致）

### Canvas 点位不渲染修复

- `setFeatures()` 在 `addTo(map)` 之前调用导致重绘被跳过
- 修复：在 `onAdd` 末尾检查已有 features 则补调 `_redraw(true)`

### 地图限制与 UI 改进

- `MAX_LATITUDE` 设为 90，阻止用户拖到极区
- PWA 安装逻辑优化
- 版本号从 `service-worker.js` 自动读取
- SW 更新提示：检测新 SW 安装完成时弹出顶部 toast

---

## 2026-05-11

### Leaflet.MousePosition.js PWA 感知逻辑

- 未安装 PWA → 点击唤起原生安装弹窗
- 已安装 PWA 且非 iOS → 点击全屏/退出全屏
- 已安装 PWA + iOS → 不显示图标（已是 standalone 全屏）

### Canvas 聚类算法优化

- 从 DBSCAN（O(n²)）改为 Grid 网格预聚合（O(n)）
- 移除 `MAX_CLUSTER_POINTS` 限制，聚类开关直接控制

### Canvas 点点击无信息窗格修复

- 去掉 `featuresArray.length <= 10000` 条件
- 所有数据集均设置 `onFeatureClick`

---

## 2026-05-10

### Canvas 插件改造

- 重命名为 `Leaflet.MarkersCanvas.js`（UMD 格式）
- 单点半径调整为 8px（匹配 DOM 版 Marker 视觉大小）
- 修复多处 bug（变量名不一致、语法错误等）

### 内存优化

- 修复 `addUserLayer` 内存爆炸问题（45万点创建 45万个 Marker DOM）
- 改为纯坐标数组遍历计算 bounds，零 DOM 对象创建
- `layerBoundsCache` 改用轻量 `L.LatLngBounds` 对象

### 聚类全缩放级别启用

- 移除缩放条件限制，聚类在所有缩放级别都启用
- Canvas 图层复用优化：颜色模式切换时直接复用已加载的图层

---

## 早期更新

### 2026-05-09 及之前

- PIC 45万点大数据集支持
- GeoJSON 加载与缓存优化（IndexedDB）
- COS 加速（腾讯云对象存储）
- 搜索功能（全文搜索、字段搜索）
- 颜色配置（单色/渐变色/字段映射）
- 侧边栏面板交互优化
- PWA 支持（离线访问、安装提示）

---

## 技术栈

- **地图引擎**：Leaflet.js
- **渲染优化**：Canvas 渲染（大规模点数据）、VectorGrid（大规模面/线数据）
- **数据存储**：IndexedDB（GeoJSON 缓存 + 搜索索引）
- **构建工具**：无（纯静态 HTML/JS/CSS）
- **部署**：GitHub Pages + 腾讯云 COS（自动同步）

---

## 数据安全

**本站仅提供地理数据可视化功能，不收集、存储或传输任何用户数据。**

- 所有用户上传的文件仅在浏览器本地处理
- 不会上传到任何服务器
- 不会保存至任何云端
- 关闭页面后，未保存的数据将丢失

---

<!-- ## 许可证 -->

<!-- 本项目采用 MIT 许可证。您可以自由使用、修改和分发本项目的代码。 -->

---

## 联系方式

- **Issues**：[GitHub Issues](https://github.com/tigerhall/gis/issues)
- **Email**：[hehuhall@outlook.com](mailto:hehuhall@outlook.com)
