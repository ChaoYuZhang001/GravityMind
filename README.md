# 引力思域 GravityMind

一张可以直接打开、在本机计算的无限画布。给想法设置质量和电荷，用引力、张力和推导关系组织它们，沿着推演结果回查每一步的前提。

**[在线打开引力思域](https://chaoyuzhang001.github.io/GravityMind/)** · [下载离线版](https://github.com/ChaoYuZhang001/GravityMind/releases/download/v1.0.0/GravityMind.html) · [下载 76 秒实机演示](https://github.com/ChaoYuZhang001/GravityMind/releases/download/v1.0.0/showcase.mp4) · [在线逐帧报告](https://chaoyuzhang001.github.io/GravityMind/verification/)

[实现与算法](docs/architecture.md) · [数据格式](docs/format.md) · [逐帧曲线](verification/index.html) · [实测说明](verification/README.md) · [实机录制](scripts/showcase/README.md)

![人机共生研究画布](verification/desktop.png)

## 先试一次推演

1. 打开[网页版](https://chaoyuzhang001.github.io/GravityMind/)，或在本地双击 `GravityMind.html`。源码包里的 `dist/index.html` 与它逐字节相同。无需登录、API 密钥或启动服务器。
2. 首次打开会看到「人机共生研究」。点红色闪电，检查「自主决策」与「人类监督」为什么存在张力。点「沿此关系推演」，或不选节点直接点右上角「推演模式」。
3. 默认三步会产生「分级授权」「动态接管阈值」「人机接管对照实验」。可以暂停、结束、查看每条推演的前提，或返回全图。设置支持每轮 1、3、5 步。
4. 展开底部时间轴，回到推演前，再按播放。每个衍生节点各占一个可撤销的版本。想保留两条探索路径，可以先在画布菜单里「创建副本」。

## 建立自己的星系

| 操作 | 方法 |
| --- | --- |
| 新建或切换画布 | 点击左上角的画布名称，选择「新建画布」或「我的画布」 |
| 创建节点 | 双击空白处、双击触屏空白处、按 `N`，或用工具栏的加号 |
| 编辑 | 选中节点后编辑标题、正文、标签、质量、电荷、颜色和图标。`P` 切换固定 |
| 触发自动识别 | 在同一张新画布添加「太阳能发电」和「风力发电」。再添加「支持远程办公」和「禁止远程办公」，观察两种关系 |
| 调整布局 | 拖动节点。按 `B` 框选或按住 Shift 点选，再整体拖动。拖动空白处平移 |
| 导航 | 滚轮围绕指针缩放，触屏双指捏合。`0` 适应画布，`1` 回到原始比例，`F` 切换专注模式 |
| 改变关系 | 按 `L` 后依次选两个节点。点已有连线修改类型、强度和理由。删除后该节点对会记录为不再自动连接 |
| 查找 | 按 `/` 或 `⌘ K` 搜索标题、正文与标签，按回车定位 |
| 版本 | `⌘ Z` 撤销，`⌘ ⇧ Z` 重做，`T` 展开时间轴，支持 0.5、1 和 2 倍速 |
| 文件 | `⌘ S` 导出 JSON，`⌘ O` 导入 JSON。也可以拖入 JSON 或在菜单中导出当前视图 PNG |
| 显示与声音 | 「图层」切换浅色与深色、标签、连线、粒子和网格。`M` 切换音效，设置中可减少动画 |
| 更多 | 按 `?` 查看画布指南。`Esc` 逐层退出菜单、工具和面板 |

Windows 与 Linux 把表中的 ⌘ 换为 Ctrl。竖屏默认旋转布局，让长边沿屏幕纵向展开，文字保持正向。设置可以关闭自动旋转。

## 数据与判断的边界

网页加载时获取应用文件，使用过程中无需连接推演服务，画布保存在你当前的浏览器中。在线版与离线版的浏览器存储各自独立。切换前请在左上角的画布菜单导出 JSON，再到另一端导入。不要把私人画布提交到公开仓库。

- 保存采用当前浏览器自己的 IndexedDB。不可用时会尝试 localStorage，存储被拒绝或空间不足时会提示导出。浏览器、用户配置、隐私模式和本地文件地址可能影响存储范围。移动文件、清除网站数据或更换设备前，先导出 JSON。
- 本地保存最近 16 至 120 个操作版本，容量随图规模调整。在旧版本继续编辑会替换后续步骤。JSON v1 保存当前图、相机、关系依据和推演来源，导入会创建独立画布，历史从该次导入开始。
- 语义识别使用本地中英文词典、关键词、标签和相反命题规则。歧义、领域术语、复杂否定或多层条件可能误判。可以手动改线、在设置中关闭自动识别，或显式重新识别全图。
- 每个衍生节点都是可修改、可追溯的假设，需要结合证据验证。程序没有调用在线大模型或外部搜索服务。

## 压力测试

点击「画布名称 → 示例与压力测试」，选择 2,400、5,000 或 10,000 节点。点左上角的节点计数，查看视野内数量、渲染后端、物理步耗时和四叉树统计，再点「运行 10 秒缩放测试」。运行期间请让标签页保持可见。渲染帧率和物理步频分别计量。

打开 [交互式逐帧报告](verification/index.html)，选择不同规模或浏览器，查看每个采样点的帧间隔、绘制耗时、缩放与物理步数。点击「定位峰值」跳到最大值，用左右方向键逐帧检查，按住 Shift 可每次移动 60 帧。

四个可直接导入的文件在 `examples/`。`minimal.gravitymind.json` 演示最小结构，`neighborhood.gravitymind.json` 含两组冲突，`human-ai.gravitymind.json` 与默认示例的当前图对应，`galaxy-2400.gravitymind.json` 是可独立复现的同屏负载。

## 二次开发

开发环境实测 Node.js 24.24、pnpm 11.25。编译用 TypeScript 和 esbuild，运行时只用浏览器 API。图标采用 Lucide，许可见 [许可证](licenses/lucide.txt)。所有字体来自本机，单文件版无需联网加载任何资源。

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run dev
```

开发服务器默认只监听 `127.0.0.1:4176`，源码变化后会重新打包，刷新浏览器即可查看。`pnpm run build` 单独生成 `dist/index.html`。`pnpm run samples` 重建三份较大的示例。

```sh
pnpm run test:accuracy
pnpm run test:browser
pnpm run test:integration
pnpm run test:large
pnpm run test:release
pnpm exec playwright-core install webkit
pnpm run test:webkit
pnpm run bench --sizes=1920x1080x1 --nodes=2400,5000,10000 --seconds=30 --warmup=5 --raw
pnpm run bench:wheel --seconds=60 --nodes=2400 --size=1920x1080x1
pnpm run bench:endurance --seconds=120
```

浏览器测试默认使用本机 Chrome，也可用 `CHROME_PATH` 指定 Chromium 可执行文件。命令运行时使用隔离的浏览器配置，不会操作日常浏览器里的画布。新生成的证据进入 `artifacts/evidence/`，可用 `EVIDENCE` 修改位置，或用 `FILE` 指向其他构建。交付时的测试记录保存在 `verification/`。

## 交付复核

在源码根目录执行 `node scripts/audit.mjs` 可用原始采样重算性能摘要，并检查成片记录，无需安装依赖。若视频放在源码目录的上一级，加上 `--mp4=../showcase.mp4` 即可核验视频本体。制作流程、版本要求和自检方法见 [实机录制说明](scripts/showcase/README.md)。

## GitHub Pages

`main` 保存源代码、可直接运行的构建、样例和验证记录。GitHub Pages 从 `gh-pages` 分支的根目录发布，首页直接进入画布。`verification/` 提供交互式逐帧报告。展示视频位于 [v1.0.0 附件](https://github.com/ChaoYuZhang001/GravityMind/releases/tag/v1.0.0)。

在源码根目录运行 `node scripts/pages.mjs` 可将当前版本生成为 `artifacts/pages/` 静态站点。脚本会核对程序与测试报告的 SHA-256，只拷贝网页、报告所引用的 JSON 和 `.nojekyll`。这一步不访问网络。若需更新已发布的站点，在本地检出最新的 `gh-pages` 工作树，把它的路径作为脚本的第一个参数，检查变更后提交并正常推送该分支。更改应用后要先更新对应的测试与报告。
