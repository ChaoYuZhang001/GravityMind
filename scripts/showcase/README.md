# 《引力思域》实机演示制作

成片为 76 秒的 1920 × 1080 H.264 视频，恒定 60 帧，BT.709、yuv420p、AAC 双声道 48 kHz。浏览器镜头来自本地打开的单文件程序。后期仅添加标题、字幕条、转场、双端蒙版、配乐与交互声。无需外部视频、素材库、模型接口或采样包。

## 剧本

| 秒 | 镜头 | 真实操作与断言 |
| --- | --- | --- |
| 0–6 | `orbit` | 从中心节点拉远，退出专注模式，展开整个研究画布 |
| 6–14 | `matter` | 选中「认知增强」，改变质量和带符号的电荷，再拖动相邻节点 |
| 14–22 | `seed` | 通过输入框新增「机器学习」，检查它自动获得的语义连线，观察聚拢 |
| 22–28 | `tension` | 放大闪电标记，点开红色张力线查看理由，恢复全图 |
| 28–40 | `cascade` | 点「推演模式」，等待三次衍生，从 21 个节点变为 24 个，点开最后一个节点核查依据 |
| 40–50 | `time` | 撤销、重做，展开时间轴，设置两倍速，回退并播放到第 13 版 |
| 50–56 | `exchange` | 等待浏览器下载事件，把实际下载的 JSON 重新交给文件选择器，逐项对照节点、连线与版本 |
| 56–62 | `scale` | 深色模式从星系局部缩至全景，断言 2,400 个节点均在视野内 |
| 62–66 | `live` | 独立的真实时钟页面运行内置 10 秒测试，在显示结果的统计面板旁继续缩放 |
| 66–72 | `wide` 与 `phone` | 同屏剪辑两个运行实例。左侧用鼠标，右侧通过双指触控放大和缩小 |
| 72–76 | `outro` | 回到中心，保留背景节点的运动，叠加片尾 |

每个有后续转场的镜头多拍 12 帧，交叠 0.2 秒。全片 4,560 帧。各段从隔离的浏览器实例开始，有些片段会在录制前先操作到目标状态。桌面与手机是两个视口的同一份示例，手机使用 Chrome 触控仿真，CSS 尺寸 390 × 844，录制像素 780 × 1688。

## 两种采集方式

1. `camera.mjs` 通过 Playwright 驱动实际按钮、鼠标、键盘、滚轮、触控与文件操作。主镜头用固定步长推进页面动画时钟和 CSS 动画，在每个 1/60 秒时刻，从 Chromium 合成器读取一张新的 PNG 帧。写入管线有背压，机器繁忙时单个镜头的录制耗时可能远高于其播放时长。指针、点击圈和双指提示取自输入事件。`seed` 每个视频时刻交付一条已由生产 Worker 计算的返回消息，防止写帧时运动提前结束。程序的粒子计算、节点内容和界面绘制都在浏览器内运行。
2. `live.mjs` 为统计面板单开页面，保留原生时钟、物理调度与 `requestAnimationFrame`。先运行内置 10 秒测试，存下逐帧记录和面板结果，完成后启动 Chrome `Page.startScreencast`。采集连续 252 帧，保存原始时间戳，按顺序重定时至 4.2 秒。画面中的实时读数可能受录屏开销影响，字幕采用录屏前已经完成的测试结果。

录制帧数、剪辑后的播放帧率和程序运行帧率是三项独立数据。性能结论另由 [基准测试](../../verification/README.md) 支撑。没有用视频播放速度推算画布帧率。

## 音画合成

- `plan.json` 保存每段长度、帧率和节拍。`graphics.py` 用 FFmpeg 的 `drawtext`、`drawbox`、`geq` 生成中英文字卡、圆角与半透明遮罩。缓存的图层只有排版和装饰。相机画面始终来自动态录制。
- `score.py` 以 120 BPM 生成 38 小节的原声配乐。和声、低音、打击、过渡、滤波噪声和混响均用代码生成。程序的 `gravitymind:cue` 事件记录了各音符的波形、频率、增益、包络和声像。配乐脚本按实际事件时间复现这些音效，推演绽放时压低音乐并强调瞬态。`score-timeline.json` 可定位到视频帧。
- `compose.py` 按各段实际帧数拼接。用 `overlay` 与 `xfade` 合成动效和双端布局，H.264 写入 CRF 15、60/1 恒帧率，AAC 目标 256 kbps，使用 `+faststart`。
- `check-titles.py` 读取实际生成的透明字卡及对比布局，按动画起止位置计算可见文字边距，写入 `title-bounds.json`。
- `quality.py` 读取 FFprobe 的流与逐包时间戳，检查 60 Hz 呈现时间、解码顺序、分辨率和声道。随后全片解码，扫描黑帧与冻结，生成亮度校验和、关键帧和联系表。用 EBU R128 检查响度和峰值，解码音轨并在 15 个片段与合成母带互相关，检查编码偏移。画面与实际动作的位置还需要结合抽帧目检。

- `align.py` 在所有镜头中选取 16 个关键时刻，避开转场和字卡，对齐两路屏幕的缩放与裁切。逐一比对成片和原始镜头对应帧及前后各两帧的灰度误差。包含三次节点绽放与仪表缩放的起、中、末段。

## 复现

请在源码根目录操作。需要 Chrome、Node.js、pnpm、Python 3.9–3.12 及可运行的 `ffprobe`。Python 依赖固定在 `requirements.txt`。使用的 FFmpeg 7.1 支持 `drawtext`、`libx264`、`ebur128` 和 `-/filter_complex`。可通过 `FFMPEG`、`FFPROBE`、`CHROME_PATH` 指向可执行文件的绝对路径。

```sh
pnpm install --frozen-lockfile
pnpm run check
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r scripts/showcase/requirements.txt
pnpm run film:preview
pnpm run film
```

默认使用 macOS 的苹方、Avenir Next 和 Menlo。其他环境请设置 `CHINESE_FONT`、`CHINESE_BOLD_FONT`、`LATIN_FONT`、`MONO_FONT`，指向有权使用的本地字体。更换字体后请检查排版。临时字体只在工作目录内使用，交付包未包含系统字体。

`film:preview` 仅生成排练用缩图和事件记录。`film` 会重新构建、测试、启动浏览器、录制和合成。默认输出在 `artifacts/movie/`，可用 `FILM_DIR` 指定独立目录。完整录制会重新写入同名中间文件。建议给每次制作设置新的工作目录。录制、编码与全片解码都需要时间。

```sh
pnpm run film:live
node scripts/showcase/record.mjs --take=wide,phone
pnpm run film:post
pnpm run film:check
pnpm run film:align
pnpm run film:playback
pnpm run film:playback --webkit
```

上面这组命令适用于已保留素材的工作目录。可按需重录面板或指定片段。`film:post` 需要全部 12 份镜头文件与事件清单。`film:check` 还依赖原始母带。重新录制时，机器调度、字体、实时数据、物理步及浏览器版本可能导致结果有差异。

已交付的 [镜头记录、ffprobe 报告和抽帧联系表](../../verification/film/) 可独立查阅。若仅想核对已交付视频，运行 `node scripts/audit.mjs --mp4=/path/to/showcase.mp4` 即可，无需重录。
