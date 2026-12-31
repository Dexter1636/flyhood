# Phase 09B V1.0 发布交接

项目负责人已验收 09A，并指定由自己推送 GitHub、连接 Cloudflare Pages Free 和上线。09B 以 `58d0ade` 为质量基线，交付静态发布包验证、许可告知和线上验收步骤。玩法、地图范围和模型继续使用 09A 验收基线。预算及检查点沿用 [路线图](../ROADMAP.md) 的默认 12 美元目标，实时 API 费用不可见。

## Playwright 进程清理

在仓库根目录运行 `python3 tools/browser/cleanup-playwright.py` 只读盘点；加 `--clean` 会向识别出的进程发送 SIGTERM，再复查。清理范围覆盖当前用户的 Playwright CLI 会话以及使用 Playwright 临时配置目录的孤立 Chrome 主进程，不限于 Flyhood，执行前应确认没有其他任务仍在使用。脚本不会按 crashpad 名称关闭进程。它只能读取当前目录登记且可访问会话的标签页，其他标签页数量未知；系统权限或 CLI 不可用时检查不完整。依赖 Python 3、`ps` 和 `playwright-cli`，在 macOS 本地使用；受限沙箱可能无法查看完整进程或会话。

2026-12-31 本机清理模式识别两种安装方式的 11 个守护进程和 11 个 Chrome 主进程，共 92 个关联进程；9 个已登记会话各有一个可查询标签页，其余会话标签页数量未知。脚本退出码为 0，独立复查 CLI 会话列表为空，未发现匹配的守护进程或 Playwright 浏览器配置目录进程。`python3 -m unittest discover -s tools/browser -p 'test_cleanup_playwright.py'` 也验证了进程识别和模拟信号发送。

## Cloudflare Pages 配置

负责人推送发布提交后，在 Cloudflare 的 **Workers & Pages** 中创建 **Pages** 项目并连接 GitHub 仓库。使用以下生产设置。 [Git 集成](https://developers.cloudflare.com/pages/get-started/git-integration/) · [构建设置](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [构建镜像](https://developers.cloudflare.com/pages/configuration/build-image/)

| 字段 | 值 |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | 留空，使用仓库根目录 |
| Build command | `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build` |
| Build output directory | `dist` |
| Build system | v3 |
| 环境变量 | `NODE_VERSION=22.18.0`、`PNPM_VERSION=10.28.0`、`SKIP_DEPENDENCY_INSTALL=1` |

环境变量固定本地已验证的版本，由构建命令按 lockfile 安装一次。预览分支如启用，使用相同变量。地图瓦片已纳入 Git，云端构建只需要 Node.js 和 pnpm。首次使用项目的 `pages.dev` 地址即可。当前官方 Free 配额为每站 20,000 个静态文件、单文件 25 MiB、每月 500 次构建。静态资源请求免费且不限量。 [平台限制](https://developers.cloudflare.com/pages/platform/limits/) · [静态请求计费](https://developers.cloudflare.com/pages/functions/pricing/)

## 本地复验

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1 --port 4199
```

生产预览中打开 `/?measure=1`，按 [09A 回放](09a-quality.md#复跑) 使用 `tools/browser/phase-08.js` 复跑三种玩法、两机场起降、设置和瓦片恢复。首次可操作传输按 [质量标准](../QUALITY.md) 度量。数据告知、地图包下载与当前素材授权见 [发布告知](../ASSETS.md#09b-发布告知)。

## 本地验证结果

以下是首次完成发布准备时的基线，后续飞行调整及复验见下一节。

- **干净构建通过** 从 Git 跟踪文件加本阶段变更构建，使用本地缓存执行锁定依赖的离线安装。类型检查、37 项 TypeScript 测试、15 项 Python 地图测试和生产构建通过。
- **静态包通过** 共 2,591 个文件、35,961,174 B。最大文件 627,679 B，低于项目和 Pages Free 单文件上限。上海全图 34,397,684 B，三套地图共 2,574 块瓦片均与索引匹配且可解码。构建仍提示共享三维代码超过默认 500 kB 阈值。
- **本地 Chrome 回放通过** Apple M3、Chrome 159、1920 × 1080、DPR 1。三种玩法、两机场四项挑战、设置与成绩恢复、出生瓦片失败重试通过。黄浦江首飞同源传输 578,749 B，零第三方请求与应用异常。 [本地证据](evidence/09b/local-release.json)
- **站内告知通过** Chrome 从首页、观景页和飞行 HUD 均能打开数据来源页。三套索引和抽样瓦片、地图告知及 Three.js 许可均可在同源生产预览中读取。 [本地证据](evidence/09b/local-release.json)

## 发布前飞行修复

- 两种视角可打开全屏飞行地图。地图可缩放、平移和定位本机，包含区名、水域、跑道与更多地标。浏览期间飞行暂停，退出恢复原状态，失焦时保持暂停。全城水系从上海包的瓦片离线生成，首次打开时新增一次 147,297 B 的同源资源请求。上海全图包为 34,544,981 B。
- 1×、5×、10× 可在滑行、进近及巡航切换。俯仰、滚转、油门与地面转向按墙钟响应，固定步及任务继续按模拟钟推进。第三人称拖动与驾驶舱同方向。滑行中的普通建筑、航站楼和闭合地标足迹采用扫掠碰撞。
- 生产构建、类型检查、39 项 TypeScript 测试、15 项 Python 地图测试及上海地图包核验通过。Mac Chrome 159 在 1440 × 900、DPR 1 的新回放中验证双视角开关地图、地图内暂停和忽略飞行输入、失焦保护、倍率和第三人称方向。同次回放中约 105 ms 的 W 在 1×、5×、10× 下分别低头约 0.37°、0.31°、0.32°。虹桥滑行道向西北行驶，在 10× 下撞上普通建筑，速度归零并提示重置。水系数据无效时地图仍可导航，关图再次打开可恢复水系。回放零第三方请求、零页面异常。 [回放数据](evidence/09b/flight-fixes.json)
- Mac Chrome 也复跑了 Phase 08 的原有玩法及 Phase 03 的镜头和声音。虹桥 18L 起飞、36R 降落分别取得 95、79 分，浦东 17L 起飞、35R 降落分别取得 95、92 分。双视角拖动、自动回中、驾驶舱遮挡和刹车提示通过回放。
- 在生产预览用 `playwright-cli --session flyhood-release run-code --filename tools/browser/flight-fixes.js` 复跑上述项目。先用同一会话在 Chrome 打开预览链接。负责人可从黄浦江自由飞行在两个视角打开小地图，再从虹桥滑行道出发，参考回放验证撞击与重置。

## 空中建筑碰撞与事故重试

- 滑行、起飞和空中飞行共用建筑碰撞查询。固定步按飞机姿态扫掠机头、机身、机翼和尾部。碰撞范围覆盖普通建筑、航站楼、独立地标及虹桥塔台。楼顶上方、罩棚下方和模型通孔仍按净空判定。高架道路、登机桥和树木暂未纳入。
- 撞楼、触水或接地超限时在接触位置停机。事故卡提供对应提示和重飞入口，挑战失败不保存分数。重着陆沿用原起落架下降率和姿态阈值。
- 在开发预览运行 `playwright-cli --session flyhood-impact run-code --filename tools/browser/building-impact.js`，使用固定航线复跑普通高楼、上海中心、越过楼顶、虹桥塔台、黄浦江触水和虹桥重着陆。在生产预览用 `flight-fixes.js` 检查机场滑行撞楼和重飞，用 `phase-08.js` 检查两场四项起降挑战。玩家可从黄浦江自由飞行，低于楼顶时对准上海中心，观察机体停止及重飞入口。机体碰撞采用离散采样点，极细构件仍可能从采样点之间穿过。
- Mac M3 Chrome 159 的空中碰撞专项六个场景和生产预览的滑行撞楼回放通过，未出现页面异常或外部请求。生产预览的两场四项起降挑战通过。类型检查、42 项测试和生产构建通过。等待负责人试飞。

## 陆家嘴与外滩核心景观

- 基于冻结 OSM 足迹细化 125 栋楼及楼体部件，其中 107 个达到 60 米。高度来自直接标签 38 个、楼层换算 39 个、人工估算 30 个。恢复中银大厦、交银金融大厦、招商银行组团等缺失塔身，补上交银双斜顶、国金中心楼群、香格里拉两翼、震旦金色幕墙及滨江住宅群。其余有足够高度依据的楼体按原始足迹分类细化幕墙、屋顶和裙房。代表性楼体的实体或分段足迹继续参与飞行碰撞。
- 沿陆家嘴弯道至东昌滨江、外滩黄浦公园至南外滩补建两岸观光道。沿冻结水岸及步道定位亲水铺面、岸墙、栏杆、灯杆、绿道和码头接驳。外滩采用双层石材步道，陆家嘴加入绿道和较窄的贴水平台。明珠环廊保留中空，按 OSM 路径补六处楼梯与通向绿地的过街连廊。新增浦东美术馆的临江玻璃带、正大广场与国金裙房、陆家嘴绿地园路与树群、复星艺术中心铜色幕帘和 BFC 双塔。首页封面以新实景复拍。
- 两岸范围、塔楼高度来源及关键补建 OSM 要素见 [素材记录](../ASSETS.md#陆家嘴与外滩核心景观)。楼顶、幕墙、滨水断面、桥面标高和植物排布用于观景。采用相邻已整平地标和街道高程，将浦东美术馆、正大广场及另外八处楼体的地基拉平至 4.2 m 或 5.2 m，清除 DSM 中的建筑凸起。步道、绿化和天桥属于观景几何，飞机碰撞继续覆盖楼体。
- 本机生产预览打开 [上海全图](http://127.0.0.1:4218/?map=city)。在「地标观景」选「陆家嘴滨江巡览」与「外滩万国建筑巡览」，可分别核看两岸。新机位提供浦东美术馆、陆家嘴绿地和复星艺术中心近景。游戏内从黄浦江自由飞行，导航可选这三个地点。复跑使用 `tools/browser/central-shanghai.js`，地图按 [冻结流程](06-city-visuals.md#操作与复跑) 构建。

- 最终地图重建并更新 13 块瓦片，发布地图为 34,828,214 B，2,542 块瓦片和 4,981 条地形接缝通过检查。类型检查、42 项 TypeScript 测试、37 项 Python 地图测试及生产构建通过。Mac Chrome 159 的 1440 × 900 回放中，外滩和陆家嘴巡览 P95 分别为 16.7 ms 和 16.8 ms，均无未覆盖帧。自由飞行从黄浦江出生点以 10× 跨区约 2.14 km，使用浦东美术馆导航。撞楼、越顶、触水和重着陆回归通过。49,002,037 B 的离线 HTML 通过断网首飞、全屏地图和地图导出。等待负责人试飞验收。 [回放与地图核验](evidence/09b/central-shanghai.json) · [浦东美术馆近景](evidence/09b/central-lujiazui.jpg) · [外滩中段近景](evidence/09b/central-bund.jpg)

### 裙楼与建筑接地

- 细化中银、交银、平安、花旗和万向等金融楼群的裙楼，补上上海中心、金茂和环球金融中心周围的首层或配楼细节。正大广场、国金中心商场和 BFC 采用商业裙房的玻璃开间、楼层横带和雨棚。外滩后排的低层配楼按既有足迹使用石材立面。碰撞查询仍使用与对应裙楼主体相同的分段足迹。
- 沿用冻结 OSM，新增 97 处局部地基，总计 107 处。塔楼从裙房裁出时，按分割前的完整建筑轮廓整平，塔楼和裙楼共享一块地基。上海中心等四座独立地标也按足迹接地。地基采用相邻道路和已整平场地的 4.2、5.2、5.4 m 参考高程，向原地形过渡。 [素材与估算](../ASSETS.md#陆家嘴与外滩核心景观)
- 打开本地生产预览的「地标观景」，选择「陆家嘴 · 金融楼群裙楼」「陆家嘴 · 三座高楼基座」或「外滩南段 · BFC 裙楼」。使用 `tools/browser/central-shanghai.js` 同时复跑三个低空机位、两岸巡览与 10× 飞行。 [金融楼群](evidence/09b/podium-banks.jpg) · [三座高楼](evidence/09b/podium-towers.jpg) · [BFC](evidence/09b/podium-bund.jpg)
- 瓦片中的精细裙楼部件由 9 个增至 39 个。以最多 2 m 的间距沿精细楼体外墙及内院边缘抽样，地形遮挡墙脚达到 2 m 的部件由 50 个降至 0 个，最大采样遮挡约 1.9 m。更新 15 块瓦片，地图包为 34,827,562 B，2,542 块瓦片及 4,981 条接缝核查通过。类型检查、42 项 TypeScript 测试、37 项 Python 地图测试和生产构建通过。 [几何与浏览器证据](evidence/09b/central-shanghai-podiums.json)
- Mac Chrome 159 的外滩和陆家嘴巡览 P95 分别为 17.3 和 17.4 ms，两条路线均无未覆盖帧。三个低空机位、黄浦江 10× 飞行、六项碰撞与重着陆专项，以及单 HTML 断网首飞、全屏地图和数据导出通过。待负责人试飞。

### 东方明珠与陆家嘴三件套

- 东方明珠细化下球和主观景球的三角格栅与环窗，补上柱间小球、斜撑节点、底层玻璃大厅和分段天线。上海中心补上随塔身旋转的幕墙分格、分区设备层和带内退屋面的非对称塔冠。环球金融中心补上收分侧立面、设备百叶和梯形开口内壁。金茂大厦重做八角形退台、竖向金属壁柱、檐口和分级塔尖。沿用既有地图锚点、基底标高和总高。细部为观景近似。 [参考资料](../ASSETS.md#01a-实际使用)
- 在 [本地生产预览](http://127.0.0.1:4218/?map=city) 的「地标观景」可选东方明珠的两个机位及三座高楼各自的近景。四座地标合计约 3.7 万个三角形、13 次绘制。幕墙和格栅纹理由本地代码生成，随瓦片释放。 [东方明珠](evidence/09b/flagship-pearl-base.jpg) · [上海中心](evidence/09b/flagship-shanghai-tower.jpg) · [环球金融中心](evidence/09b/flagship-world-financial-center.jpg) · [金茂](evidence/09b/flagship-jin-mao.jpg)
- 类型检查、42 项单元测试和网页构建通过。环球金融中心碰撞测试覆盖外立面、屋面、开口两侧及开口内部通行。Mac Chrome 159 生产预览复跑 `tools/browser/central-shanghai.js`，五个近景、两岸巡览、黄浦江 10× 飞行及资源重置通过。1440 × 900 下，外滩及陆家嘴巡览 P95 分别为 16.8、16.7 ms。无未覆盖帧或外部请求。
- 开发预览复跑 `tools/browser/building-impact.js`，六个事故与越顶用例通过。49,008,970 B 的单 HTML 在模拟断网下通过首飞、全屏地图和地图导出，命令为 `node tools/browser/offline-release.mjs output/releases/Flyhood-v0.1.2-lujiazui-towers-local-offline.html --chrome`。等待负责人试飞。 [回放数据](evidence/09b/flagship-towers.json)
- 日景校色按两组实拍分别定义球体的银灰外壳、玫红玻璃和深色窗带。下球是窄腰带，主观景球由大面积玫红玻璃包覆，顶部小球保留一圈窄玻璃带。柱体、支撑、环边和分段天线同步校色。 [实拍来源](../ASSETS.md#01a-实际使用)
- 校色后类型检查、42 项单元测试和生产构建通过。Mac Chrome 159 生产预览核对两处东方明珠近景。开发预览复跑 `tools/browser/central-shanghai.js`，两岸巡览、10× 自由飞行和资源重置通过，两岸巡览均无未覆盖帧或外部资源请求。等待负责人试飞。 [塔基与下球](evidence/09b/pearl-color-base.jpg) · [观景层与天线](evidence/09b/pearl-color-crown.jpg)

## 陆家嘴与外滩日景精修

- 从外滩望向陆家嘴，实拍中的镜厅、白色石框和双球玻璃网格比原模型更醒目。浦东美术馆换成专用模型，保留原足迹，补齐临江白框玻璃、石材屋顶露台、屋顶小体量和通向岸线的观景广场。会议中心双球补经纬玻璃分格，连体楼补檐带。国金中心双塔增加横向楼层带和倾斜塔冠，美术馆后排补白色幕墙窗格。 [日景实拍](../ASSETS.md#陆家嘴与外滩核心景观)
- 从江心望外滩，修复海关大楼首层柱廊、深窗带和逐层收分的时钟塔。原汇丰大楼调整穹顶颜色并补鼓座窗，和平饭店北楼恢复层叠石壁和矮宽的绿铜屋顶，南楼与上海总会分别采用浅红饰带、绿顶双亭和浅色双亭、柱廊。沿中山东一、二路及陆家嘴环路、西路和世纪大道的选定路段补深灰车行面和车道标线。美术馆广场之外的东岸植被加深层次。
- 在「地标观景」选「外滩望陆家嘴 · 日间天际线」「黄浦江 · 两岸全景」，再对照「浦东美术馆与滨江步道」和「外滩中段 · 海关与和平饭店」。继续使用原两条滨江巡览复查建筑、路面和岸线的连续性。剩余差距主要在正大广场屋顶、观光码头浮台与船舶、外滩广场的具体铺地及后排街区屋顶，当前模型仍以观景尺度估算细部。
- 同机位对照左列为改动前、右列为改动后。冻结输入构建更新 8 块瓦片，上海地图由 34,827,562 B 增至 34,957,934 B。比对构建包一致，2,542 块瓦片及 4,981 条地形接缝通过。类型检查、42 项 TypeScript 测试、38 项地图测试及生产构建通过。 [改前改后](evidence/09b/flagship-waterfront-comparison.jpg) · [两岸全景](evidence/09b/flagship-both-banks.jpg) · [陆家嘴日间天际线](evidence/09b/flagship-daylight-skyline.jpg)
- Mac Chrome 159 通过四处生产观景机位。开发预览在 1440 × 900 的两岸巡览中，外滩和陆家嘴的 P95 帧时间分别为 17.3 ms 和 17.4 ms，全程瓦片就绪，重置后的几何体及贴图数恢复。10× 跨区飞行及七项碰撞回放通过，飞机撞到美术馆临江立面后可重试。49,188,138 B 的离线 HTML 已通过断网首飞、全屏地图及地图导出。等待负责人试飞。 [验证记录](evidence/09b/flagship-waterfront.json)
- 为统一城市道路观景风格，后续移除两岸车道标线。地图构建使用连续的深灰路面，旧缓存中的标线多边形按同色路面渲染。6 块瓦片仅更新车行面，4,981 条地形接缝通过。Mac Chrome 159 在「黄浦江 · 两岸全景」「陆家嘴 · 金融楼群裙楼」「外滩中段 · 海关与和平饭店」复查了新旧地图的生产画面。类型检查、42 项 TypeScript 测试、38 项地图测试及生产构建通过。
- 两岸最终采用全城共用的道路层，移除局部深灰铺面。读取旧缓存时跳过对应的铺面及标线图层。以冻结数据重建后，6 块瓦片更新，基础道路几何与地形数据一致，4,981 条地形接缝通过。Mac Chrome 159 复核新、旧两版瓦片在全景及两岸近景的画面。类型检查、42 项 TypeScript 测试、38 项地图测试和生产构建通过。

## 机场周边、前滩与方向键

- 虹桥补充嘉闵、北翟、崧泽、建虹、虹渝等高架及机场枢纽匝道。浦东补充迎宾大道、迎宾高速、申嘉湖高速、华夏高架和航站楼接驳。平面沿冻结 OSM 道路，高架标高、坡道和桥墩尺寸按可见比例估算。按全部两机场跑道足迹检查，新增桥面与跑道无交叠。
- 恢复 21 个有高度或楼层标签的塔楼部件，包括前滩中心 280 米主塔、金钟广场和陆家嘴多座办公楼。对前滩缺标签的部分裙房和楼栋补充估算高度。用 `/?map=city` 的「地标观景 → 前滩天际线」复看东方体育中心与前滩楼群。两机场可从原有机场观景入口及起降挑战查看。
- ↑/↓ 与 W/S 同向，←/→ 与 A/D 同向。同向别名一起按时使用同一个控制量。底栏与起降引导显示两套输入。飞行回放核查四个方向键的俯仰与滚转，并使用 ← 在虹桥地面转向后验证原有滑行碰撞。
- 全图按 [离线步骤](06-city-visuals.md#操作与复跑) 重建，更新 145 块瓦片，全图包为 34,640,448 B。2,542 块瓦片及 4,981 条相邻地形边检查通过。类型检查、生产构建、39 项 TypeScript 测试、17 项地图测试通过。Mac Chrome 复跑两场四项起降挑战和前滩、陆家嘴、两机场观景。 [地图与 Chrome 回放](evidence/09b/airport-scenery-and-controls.json)

## 黄浦江跨江大桥

按外环高速及其包围范围统计跨越黄浦江干流且已通车的公路桥，共四座。由下游往上游依次为杨浦、南浦、卢浦、徐浦。前三座位于外环内，徐浦属于 S20。外环北段过黄浦江走外环隧道，S32 闵浦大桥在外环以南。冻结 OSM 中两个外环隧道车道示例为 `10358597`、`74701338`，闵浦大桥两条 S32 车道为 `71114996`、`74119143`。 [冻结输入](../ASSETS.md#05-实际使用)

| 桥梁 | 原场景 | 本轮交付 |
| --- | --- | --- |
| 杨浦 | 倒 Y 形桥塔、斜拉索与引桥 | 保留桥型，加入飞行导航目的地 |
| 南浦 | H 形桥塔、斜拉索与浦西盘旋引桥 | 保留桥型与导航目的地 |
| 卢浦 | 南北高架的简化桥面与普通桥墩 | 双钢拱、横撑、吊杆和加高主跨，接回两岸南北高架 |
| 徐浦 | 普通桥面 | 收分 A 形双塔与斜拉索，重建 S20 两向桥面和两岸引桥 |

两座新桥的桥体位置核对冻结 OSM 轮廓 `729895037`（卢浦）和 `729895036`（徐浦）。使用同一快照的双向道路中心线。主跨内取消常规桥墩。成品用于观景，标高与细部按外观近似。 [素材来源](../ASSETS.md#07b-实际使用)

生产预览打开 `/?map=city`，从「地标观景」选卢浦或徐浦。自由飞行可把四座桥设为导航目的地。用 `playwright-cli -s=flyhood-huangpu run-code --filename tools/browser/huangpu-bridges.js` 在已打开预览的 Chrome 会话复跑。

本次更新 12 块瓦片。重建与交付包逐字节一致，4,981 条相邻地形边一致。对照 OSM 中心线检查两座新桥的主跨与所选引桥，覆盖率均超过 99.9%，江面主跨没有普通桥墩。类型检查、生产构建、39 项 TypeScript 测试和 18 项地图测试通过。Mac Chrome 加载四座大桥机位，验证飞行导航与全屏地图暂停，零页面异常及第三方请求。待负责人试飞验收。 [验证数据](evidence/09b/huangpu-bridges.json) · [卢浦画面](evidence/09b/huangpu-lupu.jpg) · [徐浦画面](evidence/09b/huangpu-xupu.jpg)

## 两场陆侧路网与接驳

- **虹桥 T1** 机场楼层图确认出发落客在二层。冻图的虹桥路 `861043486` 标记为有盖高架。保留原有屋顶轮廓，在靠陆侧的折线落客车道上方保留雨棚，按二层关系估算车道标高。 [虹桥 T1 官方二层图](https://www.shanghaiairport.com/uploadfiles/2023/10/20231016170418478.jpg) · [OSM 车道](https://www.openstreetmap.org/way/861043486)
- **虹桥 T2** 校对东交通中心南北两侧 P6/P7 停车楼、三层出发及虹桥站股道。保留停车楼的整体占地和底层体量，上层沿四条整宽穿过足迹的车道分开，桥墩避开已绘制的股道。车库的真实剖面尚未确认，开放通道和车库体量为观景简化。 [机场集团停车指南](https://www.shanghaiairport.com/tcc/index.html) · [虹桥 T2 官方三层图](https://www.shanghaiairport.com/uploadfiles/2023/12/20231225083756766.jpg) · [虹桥航拍](https://commons.wikimedia.org/wiki/File:Shanghai_Hongqiao_2024_(cropped).jpg)
- **浦东 T1/T2** 保留既有航站楼轮廓，为 `204306701`、`864112881` 两条有盖落客道让出雨棚下空间。海天三路站与迎宾大道并行，局部修整原来伸入桥面的模型边缘。冻结图 `1088983812` 是地下机场联络线站，移除按该足迹生成的地面盒体。按冻图补上北侧迎宾大道附近的双线磁浮，导轨在终点站入口收进站房，轨面高程和截面为估算。 [浦东航拍](https://commons.wikimedia.org/wiki/File:Shanghai_Pudong_Airport_2024_(cropped).jpg) · [海天三路站实拍](https://commons.wikimedia.org/wiki/File:The_Station_Building_of_Haitiansan_Road_Station_in_Shanghai_2024.jpg) · [机场集团磁浮指南](https://www.shairport.com/enpd/cxf/index.html) · [终点站台](https://commons.wikimedia.org/wiki/File:Shanghai_Maglev_2.jpg)

本批目标为 15 美元，实时 API 费用不可见。用两名子 Agent 分别核对虹桥与浦东，几何由主工作区统一实现。现有 OSM 路线及相对上下关系保留，机场外侧高架进行视觉净空拟合。资料图片用于形态核对，游戏资源仍由项目自行托管。

在生产预览打开 `/?map=city`，从「地标观景」选择虹桥 T1、虹桥 T2、浦东航站楼接驳或浦东北侧磁浮。可在已打开预览的 Chrome 会话运行 `playwright-cli -s=flyhood-airport-roads run-code --filename tools/browser/airport-road-scenery.js` 复跑四个机位及两场试飞入口。

- 两个机场道路窗口的几何复核中，桥面与建筑实体的相交从 16 对降为 0，虹桥站股道的桥墩占用从 32 处降为 0。跑道范围内无桥面或磁浮导轨相交。256 处异层道路中心线交叉中，253 处估算净空达到 4.5 m，其余三处桥面已分开，最小约 2.4 m。净空仅反映游戏模型在交叉点的估算。
- 更新 55 块瓦片并核对 4,981 条相邻地形边。类型检查、生产构建、40 项 TypeScript 测试和 23 项地图测试通过。Mac Chrome 复看四个观景机位并完成两场四项起降回放，零应用错误和外部请求。负责人试飞观察待验收。 [复验数据](evidence/09b/airport-road-clearance.json) · [虹桥 T2 匝道](evidence/09b/airport-road-hongqiao.jpg) · [浦东北侧磁浮](evidence/09b/airport-road-maglev.jpg)

### 虹桥站雨棚与两场高架净空复查

- 虹桥站南北两片独立雨棚原来压在落客高架上。2026 年 6 月 27 日的夜间航拍核对枢纽的总体位置，2024 年 10 月 3 日的日间原图及站北近照确认主站房与站台雨棚之间的露天车道。离线构建从实际桥面向外留出 2 m 示意余量，再生成连续檐边。按冻结 OSM 的各座站台布置棚柱和屋顶横肋。 [2026 夜间实拍](https://commons.wikimedia.org/wiki/File:SHQ_and_SHA_at_the_night-20260627.jpg) · [2024 日间实拍](https://commons.wikimedia.org/wiki/File:Shanghai_Hongqiao_2024.jpg) · [站北近照](https://commons.wikimedia.org/wiki/File:Shanghai_Hongqiao_Railway_Station_north_side.JPG)
- 浦东 2026 年 4 月 14 日的 SAR 影像可辨航站楼之间的接驳及环形匝道，10 月 18 日的 T1 到达层照片可见柱廊与上方楼层，12 月 7 日的站台照片确认磁浮梁进有盖站房。用冻结 OSM 的 `placement` 修正迎宾大道与停车接驳一带八段高架的横向断面，沿用各道路的连接关系。华夏高架部分同层平行段仍有模型重叠，具体桥体断面缺少足以确认的实拍。 [浦东 SAR](https://commons.wikimedia.org/wiki/File:Zhuqiao,_China_(2026-04-14-14-53-18_UMBRA-09).tiff) · [T1 到达层](https://commons.wikimedia.org/wiki/File:Airport_Loop_Line_1_at_PVG_T1_in_Shanghai,_China_20261018.jpg) · [磁浮站台](https://commons.wikimedia.org/wiki/File:Maglev_de_Shangh%C3%A1i_22.jpg) · [OSM placement](https://wiki.openstreetmap.org/wiki/Proposal:Placement#Tagging)
- 两场生成桥墩时共同考虑下方桥面、建筑及股道，允许在同一跨内移动墩位。标高、车道宽及净空属于游戏建模估计。观景复验在 `/?map=city` 使用「上海虹桥火车站」「虹桥 T2 · 停车楼与匝道」「浦东 T1/T2 · 航站楼接驳」和「浦东北侧 · 磁浮与迎宾大道」。现有 `tools/browser/airport-road-scenery.js` 回放包含这些机位及两机场试飞入口。
- 复核实际渲染网格后，虹桥两片雨棚与道路的投影重叠从 33、34 段降为零，最小间隔约 2 m，64 根棚柱均在站台面内并避开股道、道路和桥墩。按同一口径检查两机场窗口的桥墩与下层桥面，虹桥从 116 处、浦东从 13 处降为零。浦东北侧一处匝道的残余局部叠面估算从 4.59 降至 1.44 m²。 [几何数据](evidence/09b/airport-network-recheck.json) · [虹桥站](evidence/09b/airport-roof-recheck.jpg) · [浦东北侧接驳](evidence/09b/airport-pudong-recheck.jpg)
- 46 块瓦片更新，冻结输入重建逐字节一致，4,981 条地形接缝通过。类型检查、40 项 TypeScript 测试、30 项地图测试及生产构建通过。Mac Chrome 复验五个机位和两场四项起降挑战，离线 HTML 通过断网首飞、全屏地图和地图导出。观景和挑战回放无应用异常及第三方请求，待负责人试飞。 [本地复验](evidence/09b/airport-network-recheck.json)

## 前滩、西岸、上海南站与爱博三村

四区沿用 `shanghai-261201.osm.pbf` 的建筑足迹和交通中心线。公开现场照片、项目方图像和卫星影像用于校对外形、材质、相对尺度与场地布局。模型使用原创几何，片区配置随地图生成。

| 片区 | 场景与入口 |
| --- | --- |
| 前滩 | 前滩中心和香格里拉塔楼、太古里七座楼体与屋顶环道、晶耀六座折面塔楼，以及体育中心和滨江慢行网络。全屏地图和导航增加「前滩中心」。观景同时提供「前滩天际线」「前滩中心与太古里」。 [来源与估算](evidence/09b/qiantan-sources.md) |
| 西岸 | 龙美术馆、漩心、传媒港、西岸美术馆、油罐艺术中心、穹顶艺术中心和梦中心沿岸依实际足迹重建。全屏地图和导航增加「西岸美术馆」。观景提供该馆近景和「西岸滨江回放」。 [来源与估算](evidence/09b/westbund-sources.md) |
| 上海南站 | 圆形放射屋盖、中央采光顶、双翼雨棚、明线股道、南北广场和沪闵高架接驳。全屏地图、飞行导航和观景均增加「上海南站」。落客路与股道之间保留实际层级和开敞空间。 [来源与净空估算](evidence/09b/southstation-sources.md) |
| 爱博三村 | 细化 34 栋住宅和一栋社区配套的屋顶、立面、院落，补 12 条巷道和 104 株代表性树木。飞行可见，地图与导航无地标。住宅统一按约 13 层估算，卫星图为 2025 年，公开街道报道可以核对到 2026 年，仍缺可确认于 2026 年拍摄的外景。 [来源与内部机位](evidence/09b/aibo-sources.md) |

从生产预览打开 `/?map=city`，使用「地标观景」的相应机位和回放。自由飞行可在导航菜单选择三个新增地标。爱博三村在虹桥机场西北，靠申滨路与宁虹路，世界坐标中心约 `[-18526, 2244]` 米。

按 [离线步骤](06-city-visuals.md#操作与复跑) 重建上海地图，`--visuals` 仍使用 `tools/map/config/shanghai-visuals.json`。用 `playwright-cli --session flyhood-districts run-code --filename tools/browser/district-scenery.js` 在已打开生产预览的 Chrome 会话中复跑观景、导航、地图暂停与资源回收。

在已打开开发预览的 Chrome 会话中运行 `playwright-cli --session flyhood-districts run-code --filename tools/browser/district-aibo-flight.js`。回放在浏览器会话中设置爱博三村北侧的测试起点，沿东南方向以 1× 飞越楼群。

- 两次独立生成的上海全图逐字节一致。相比基线只更新 19 块瓦片，全图 34,742,564 B，增量 80,621 B。2,542 块瓦片和 4,981 条地形接缝校验通过。316 株树的树干位置未占用瓦片中的水面、道路、股道或建筑足迹。南站两处跨线匝道的模型净空为 4.86 和 4.88 m，棚顶与道路最小模型间距 0.57 m。 [南站净空](evidence/09b/southstation-sources.md)
- Apple M3 的 Chrome 159 在 1920 × 1080、DPR 1 完成四个公开机位、西岸滨江和东方体育中心回放，以及三个新增飞行目的地和全屏地图暂停。西岸与体育中心的 P95 帧时间为 18.3、18.2 ms。爱博三村实际飞行会话用受控起点飞越 13.1 秒，P95 为 17.2 ms。三次回放均无瓦片等待、超过 50 ms 的帧、页面错误或第三方请求。 [前后同机位对照](evidence/09b/district-comparison.jpg) · [验证数据](evidence/09b/district-scenery.json)
- 对照图左列为改造前，右列为改造后。从上到下依次是前滩、西岸、上海南站和爱博三村。 [对照图](evidence/09b/district-comparison.jpg)
- 类型检查、40 项 TypeScript 测试、31 项地图测试、网页和离线构建均通过。48,771,177 B 的单 HTML 在 Mac Chrome 断网下通过首飞、全屏地图、观景和地图导出。以 10× 飞行约 2.32 km 时新增 17 块瓦片。虹桥起飞、降落为 95、79 分，浦东为 95、92 分。负责人试飞验收待确认。 [回放数据](evidence/09b/district-scenery.json)

## 前滩信德中心、演艺中心与上纽大

- 信德中心补建 31 层办公塔的竖向幕墙、开放式格栅塔冠和沿街入口。前滩 31 补建双层椭圆剧场、钢格栅屋顶、内广场拱券和商业连廊，并拆出相连酒店的独立塔楼。上海纽约大学前滩校区恢复四翼、高低错台、首层通道、上层连廊和庭院亭。地形接点采用 4.2 m 局部基准。楼高为观景估算。上纽大内院有 2026 年现场照片，信德中心和剧场采用可辨识的建成实拍，拍摄日期待核实。 [影像、结构与估算](evidence/09b/qiantan-sources.md#信德中心前滩-31-演艺中心与上海纽约大学)
- 生产预览的「地标观景」提供「前滩信德中心」「前滩31演艺中心」「上海纽约大学前滩校区」「上海纽约大学 · 内庭院」。对照图从上到下为信德中心、演艺中心和校区，左列为改造前，右列为改造后。 [同机位对照](evidence/09b/qiantan-additions-comparison.jpg) · [内庭院视角](evidence/09b/qiantan-campus-court.jpg)
- 两次按冻结输入构建的地图逐字节一致，仅更新 `-2_9.tile` 和 `-3_9.tile`，合计增加 119 B。2,542 块瓦片、4,981 条地形接缝、40 项 TypeScript 测试、34 项地图测试、类型检查及生产构建通过。五处接点在 Chrome 实测为 4.2 m。几何和局部碰撞检查确认校区低层入口和庭院开口可通过，高处连廊、酒店与剧场罩棚的碰撞分别落在对应高度。
- Mac Chrome 159 的 1× 外部视角以 254° 从前滩 31 东侧飞到上纽大南侧，飞行 16.47 秒，P95 帧时间为 17.4 ms，无瓦片等待、页面错误或外部请求。离线 HTML 在 Mac Chrome 模拟断网下通过首飞、全屏地图和地图导出。待负责人试飞。 [验证数据](evidence/09b/qiantan-additions.json)

在相应预览的 Chrome 会话中运行，地图复建命令见 [地图离线步骤](06-city-visuals.md#操作与复跑)。

```sh
playwright-cli --session flyhood-qt3-production run-code --filename tools/browser/qiantan-details.js
playwright-cli --session flyhood-qt3 run-code --filename tools/browser/qiantan-flight.js
python3 tools/offline/build.py v0.1.2-qiantan-local
node tools/browser/offline-release.mjs output/releases/Flyhood-v0.1.2-qiantan-local-offline.html --chrome
```

## 前滩 31 街区连廊

- 以 2026 年三周年活动实拍、设计方外景和卫星影像复核建筑之间的关系。补建信德中心至北侧商业楼的双层玻璃连廊与屋顶步道，恢复商业楼至剧场的二层露天桥，将剧场侧弧形步道接到雅辰酒店裙房。重做沿广场的办公裙房、降至首层的楼梯、商业楼格栅雨篷与圆形木色格栅体。桥下保留地面出入口。桥宽、标高及部分接点属影像估算。 [资料和建模依据](evidence/09b/qiantan-sources.md#前滩-31-街区连廊复核)
- 「地标观景」新增「前滩31 · 街区俯瞰」和「前滩31 · 广场与连廊」。Mac Chrome 159 核对新机位、演艺中心与上纽大原机位，以及街区五处接地。碰撞核查覆盖五个建筑接点、八根桥柱和四处桥下净空。以 1080p、1× 外部视角从街区东侧飞向上纽大，飞行约 16.47 秒，P95 帧时间 17.7 ms，有 4 帧超过 50 ms，无瓦片等待、页面错误或外部请求。对照图上排左为改造前、右为改造后，下排为新广场机位。 [观景对照](evidence/09b/qiantan-block-comparison.jpg) · [复验证据](evidence/09b/qiantan-block.json)
- 类型检查、生产构建、40 项 TypeScript 测试和 34 项地图测试通过。全图沿用原瓦片，校验 2,542 块瓦片及 4,981 条地形接缝。待负责人试飞。

在生产预览回放观景，在开发预览核查足迹和飞行。

```sh
playwright-cli --session flyhood-qiantan-production-verify run-code --filename tools/browser/qiantan-links.js
playwright-cli --session flyhood-qiantan-geometry run-code --filename tools/browser/qiantan-links-geometry.js
playwright-cli --session flyhood-qiantan-geometry run-code --filename tools/browser/qiantan-flight.js
```

## 前滩中心与香格里拉裙房

- 用两塔共用的精细裙房替换原 23 m 通用体块。朝海阳西路一侧重做波形浅色竖肋和分层玻璃，恢复两处后退入口及雨棚。屋顶加入草坪、种植带及椭圆采光中庭。钱家滩路侧建出通向两塔的高架步道，并留出桥下及首层通道。裙房尺寸和连廊接入细节为影像估算。 [影像与定位](evidence/09b/qiantan-sources.md#前滩中心与香格里拉裙房)
- 生产构建在 1440 × 900 的 Mac Chrome 159 核对「前滩中心与香格里拉 · 裙房」「前滩中心 · 北侧步道」和原有太古里机位。五处基座采样均为 4.2 m。几何回归核对两端接楼、两个桥柱、采光口开孔、桥下通道和两处雨棚净空。对照图上排为南侧俯瞰，下排为北侧近景，左列为改造前。 [同机位对照](evidence/09b/qiantan-podium-comparison.jpg) · [验证数据](evidence/09b/qiantan-podium.json)
- 冻结输入重建与地图包逐字节一致，只更新 `-3_9.tile`，减少 182 B。2,542 块瓦片与 4,981 条接缝通过校验，类型检查、40 项 TypeScript 测试、34 项地图测试和生产构建通过。1080p、1× 外部视角沿裙房南侧飞行 14.5 秒，P95 为 16.8 ms，无超过 50 ms 的帧、瓦片等待、页面错误或外部请求。待负责人试飞。

用[地图离线步骤](06-city-visuals.md#操作与复跑)重建瓦片。生产预览运行观景，开发预览核对几何。飞行回放前，以开发预览打开 `/?map=city&scenery=qiantan-podium`。

```sh
playwright-cli --session flyhood-qi-centre-prod run-code --filename tools/browser/qiantan-podium.js
playwright-cli --session flyhood-qi-centre-geometry run-code --filename tools/browser/qiantan-podium-geometry.js
playwright-cli --session flyhood-qi-centre-geometry run-code --filename tools/browser/qiantan-flight.js
```

## 虹桥良华购物广场与新虹公共建筑

- 良华广场东、西楼分列申滨路两侧。西楼增加弧形立面、带绿化的屋顶退台及两座圆端楼，东楼拆分临街裙房和南北屋顶体量，补采光顶。两座跨街连廊接到两楼。新虹体育中心、新虹图书馆及一栋独立配套楼也按各自轮廓建模。图书馆修正外墙足迹后留出院子，接入两段服务路及 23 株代表性树冠。该组建筑随普通上海瓦片加载。 [影像、估算与机位](evidence/09b/lianghua-sources.md)
- 两次冻结输入重建逐字节一致，只更新 `-19_2.tile`，全图 34,743,817 B，比四区版本增加 1,253 B。2,542 块瓦片及 4,981 条地形接缝通过。五栋模型共 8,357 个三角形，与住宅共用该瓦片的详细建筑批次。两座连廊在游戏地表与模型中的最小净空约为 5.59 m 和 6.37 m。
- Mac Chrome 159 在三个机位核对退台、连廊与院子。开发预览以 1080p、1× 沿 233° 飞越约 13.7 秒，P95 帧时间 17.1 ms。爱博三村原有低空航线复跑 P95 为 17.9 ms。两次均无瓦片等待、页面错误或外部请求。类型检查、40 项 TypeScript 测试、32 项地图测试、生产和离线构建通过。离线 HTML 在模拟断网下通过首飞、全屏地图与地图导出。对照图左列为原版，右列为本次改造。楼高为估算，2026 年整体外立面实拍及负责人试飞待核。 [同机位对照](evidence/09b/lianghua-comparison.jpg) · [验证数据](evidence/09b/lianghua-scenery.json)

### 良华广场接地与地下楼层

- 把地形表面穿入首层的区域修正为六栋楼共用的局部接地标高，参考邻近道路估算为 4.2 m。广场东楼外墙的最大地面侵入从 7.28 m 降为 0，体育中心和西楼分别从 6.54 m 和 5.96 m 降为 0。两座跨街连廊的模型净空复核均为 6.44 m。 [接地前后对照](evidence/09b/lianghua-ground-comparison.jpg) · [复验数据](evidence/09b/lianghua-ground.json)
- 2018 年政府公示图在东、西区两栋商业楼均标示地下两层，申滨路 990 号的公开地址记录也可查到 B1 商铺、B2 停车场。2020 年相邻项目公示取消了拟接往良华的 B2 通道。地下空间现行开放范围待核实。 [图纸与地址](evidence/09b/lianghua-sources.md#地下楼层)
- 只更新 `-19_2.tile`，两次冻结构建逐字节一致，2,542 块瓦片和 4,981 条地形接缝通过。Mac Chrome 核对六个同机位画面，1× 飞越的 P95 帧时间为 17.7 ms，期间无瓦片等待或页面错误。类型检查、40 项 TypeScript 测试、33 项地图测试和生产构建通过。更新后的离线 HTML 通过断网首飞、全屏地图及地图导出。 [复验数据](evidence/09b/lianghua-ground.json)

### 良华西侧下沉广场

- 在申滨路西侧补建可集的露天下沉广场，按改造后的沿街和院内实拍还原弧形 B1 店面、两端宽楼梯、扶手、花池和条纹铺地。开口约 1,680 m²，模型深度约 4.4 m，两者均为观景估算。 [结构图、航拍与实拍](evidence/09b/lianghua-sources.md#西侧可集下沉广场)
- 开口仅裁切六个地形网格单元，发布地图只变更 `-19_2.tile`，增加 422 B。两次冻结构建逐字节一致，2,542 块瓦片和 4,981 条地形接缝通过。四组 Chrome 同机位画面已核对。底面及人行道采样为 −0.2 m、4.2 m，1× 飞越 P95 为 17.0 ms，无瓦片等待或页面错误。类型检查、40 项 TypeScript 测试、34 项地图测试、生产构建与离线断网首飞通过。 [上排低空、下排街边，左改前右改后](evidence/09b/lianghua-court-comparison.jpg) · [复验数据](evidence/09b/lianghua-court.json)

## 国家会展中心西南侧楼高

- 冻结 OSM 快照将西南侧约 1.6 km 处的 A 栋标记为 `building:levels=1235678911121415`。构建忽略超过 500 层的楼层标记，按既有规则估算该楼为 19 m。建筑实际高度待核实。 [OSM 要素](https://www.openstreetmap.org/way/1371593537) · [高度规则](../MAP_PIPELINE.md#城市视觉配置)
- 在生产预览打开 `/?map=city`，进入「地标观景 → 国家会展中心」，向左上拖动，使会展中心西南侧街区出现在场馆后方。复跑地图构建和检查见 [离线步骤](06-city-visuals.md#操作与复跑)。
- 冻结输入重建只更新 `-21_5.tile` 中这一栋楼的高度和来源，交付包与重建结果逐字节一致。已核验全部 2,542 块瓦片和 4,981 条相邻地形边。31 项 Python 地图测试、40 项 TypeScript 测试、类型检查和生产构建通过。Mac Chrome 从生产包加载瓦片并在同一机位确认高柱消失。用 `python3 tools/offline/build.py v0.1.2-height-fix-local` 构建的离线 HTML 在 Mac Chrome 通过断网首飞、全屏地图和地图导出。待负责人体验。
- 上限调到 500 层后，31 项地图测试通过，覆盖 500 层换算、501 层回退和 A 栋的原始异常值。用冻结输入复建的全图与现有交付包逐字节一致。

## 本地地图与弱网飞行

- 主菜单的「下载上海地图」会保存索引、全屏地图水系和 2,542 块瓦片，共 34,662,464 B。可查看已保存大小、暂停以及再次打开页面后续传。「开始飞行」仍可直接进入。更新检查在有整版地图时随主菜单启动。更新失败继续使用旧版，下载完成后新开的飞行使用新版。飞行页和观景页在正常加载后可从本机继续读取地图。
- 构建自动生成同源下载清单，发布时与地图一并上传，现有 Pages 构建命令适用。清单由 `_headers` 配置重新验证。若用户清理网站数据或浏览器回收地图缓存，可回首页重下。删除本地地图保留设置和成绩，使用缓存的飞行或观景标签页关闭后才能删除。
- 生产预览的 Chrome 回放注入下载失败、断网和错误的更新资源。首次续传跳过已保存文件。断网全屏地图可读取水系，以 10× 飞行约 55 模拟秒、2.34 km，新增 15 块瓦片，零地图网络请求且未暂停。模拟只变更水系的新版，校验失败时保留旧版。资源正确后自动完成更新，未重传未变更文件。回放也验证了删除后重下、手动暂停、保存成绩与按需直飞。类型检查、40 项 TypeScript 测试和生产构建通过。开发与生产清单一致，清单中的 2,544 个文件逐一核对大小和摘要。
- 从已打开生产预览的 Chrome 会话运行 `playwright-cli -s=flyhood-map-download run-code --filename tools/browser/map-download.js`。上线后应使用真实 HTTPS 链接验收清单、暂停与续传，下载完成后带着已打开的飞行页面断网跨瓦片。地图预下载的真实弱网耗时和 Windows Chromium 实测待核对。
- 同一生产预览复跑 `tools/browser/phase-08.js`，黄浦江自由飞行、两场四项起降、成绩恢复及出生瓦片失败重试通过。未下载全图的黄浦江首次飞行同源传输 498,945 B。

## 首页与网络质量

- 首页按方案 A 使用铺满窗口的陆家嘴游戏画面。左侧纵向玩法列表保留原生单选，选中时显示金色边线。左侧渐暗遮罩承托操作文字，右下角保留上海全图和数据来源链接。背景 JPEG 为 104,615 B，在网页和离线构建中同源加载。 [取景与复拍方式](../ASSETS.md#首页画面)
- 起飞按钮上方显示信号格及短文字，已有整版地图时显示「本机地图可用」。弱网仍优先突出「下载地图」，「仍然起飞」保留为次要操作，下载管理在原位展开。
- 首次读取本站 `-2_0.tile`，65,770 B。探测预算为 2 秒，HTTP 错误与超时可重试或尝试起飞。当前弱网阈值为首包等待至少 700 ms 或样本正文低于 2 Mbps。一般阈值为至少 350 ms 或低于 4 Mbps，分档待真实 Pages 网络校准。探测中可调整飞行选项，早于结果的起飞操作不会排队。
- 使用已打开生产预览的 Chrome 会话运行 `playwright-cli -s=flyhood-launch run-code --filename tools/browser/home-launch.js`，验证弱网首击、超时、重测、正常网络、1280 × 720 首屏和 540 px 窄页键盘操作。用 `tools/browser/map-download.js` 验证整图缓存就绪时直接放行，以及现有续传、更新、删除和断网飞行。
- Mac Chrome 回放中，未缓存时检测中的点击未触发飞行。注入无响应后约 2.04 秒显示「尝试起飞」。整图已缓存时，按钮在同一慢探测完成前可用。回放确认了异常新版保留旧版、有效新版只传输变更的水系资源，以及断网 10× 飞行约 2.35 km 期间新增 15 块瓦片且无地图网络请求。类型检查、40 项 TypeScript 测试和生产构建通过。
- 同一构建复跑 `tools/browser/phase-08.js`，黄浦江自由飞行、两场四项起降、成绩恢复及出生瓦片失败重试均通过。该次首页同源传输 204,462 B，直飞到首个可操作画面 583,562 B。回放无页面异常及第三方请求。
- 方案 A 在 Mac Chrome 复跑首页和地图下载脚本。1280 × 720 下弱网下载与起飞入口在首屏内，540 px 窗口无横向滚动且可用键盘选玩法。另核对 1680 × 945、1440 × 900、2560 × 1080 下的背景、起飞按钮与署名。断网飞行约 2.34 km，新增 15 块瓦片，地图网络请求为零。类型检查、40 项测试及网页和离线构建通过。
- 方案 A 的离线模式构建在拦截外部请求的 Chrome 中通过首页直接起飞、全屏地图、10× 跨瓦片飞行和两场四项起降挑战。该轮验证使用本机预览，已有 Release ZIP 未重新打包。
- 出发地和出生点使用深青色列表，当前项以金色边线和勾选标记，键盘焦点另有描边。空间充足时列表向上展开，起飞按钮仍可见。沿用原生表单和键盘行为，支持 CSS `base-select` 的浏览器显示主题列表，其余浏览器沿用系统列表。
- 本次在 Mac Chrome 159 生产预览用 `tools/browser/home-launch.js` 验证了 1680 × 945 的鼠标选值和点击外部关闭，以及 540 × 600 的键盘选出生点、Esc 取消、挑战跑道更新和浦东起飞入口。类型检查、40 项测试及网页、离线构建通过。用 `node tools/browser/offline-release.mjs output/releases/Flyhood-v0.1.2-home-picker-local-offline.html --chrome` 验证离线首飞、全屏地图和地图导出。待负责人体验。
- 同一生产预览复跑 `tools/browser/phase-08.js`，黄浦江自由飞行、两机场机位出生与四项起降挑战、成绩恢复和加载失败重试均通过，未发现页面异常或第三方请求。

## GitHub Release 离线游玩包

- 从 GitHub Release **Assets** 下载 `Flyhood-<版本>-offline.html`，双击用桌面 Chrome 或 Edge 打开。Mac 和 Windows 共用同一个附件。游戏、封面、上海全图与许可随文件提供。「数据来源」可导出三套机器可读地图、索引和授权告知。更换离线文件或浏览器后，设置和成绩的可用性由浏览器的 `file://` 存储规则决定。
- 旧版 ZIP 含约 2,600 个文件，实践中逐文件解包影响首次游玩。单 HTML 的地图归档约 35.7 MB，编码后的完整交付文件约 48.6 MB。构建核对全图索引和 2,544 个资源的尺寸与摘要，再逐项验证内嵌归档的读取范围。网页版仍从生产 `dist/` 交付。
- 推送包含工作流的版本标签，例如 `v1.0.0`，GitHub Actions 会检出标签对应提交，执行类型检查、单元测试、离线构建及断网 Chromium 检查，通过后自动公开 Release。带后缀的版本标签发布为预发行版。工作流只上传 HTML。GitHub 还会生成源码归档。 [发布工作流](../../.github/workflows/release.yml) · [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- 2026-12-29 的远端运行在安装 Chromium 时失败：`ubuntu-latest` 使用 Ubuntu 26.04，而 Playwright 1.58.2 不支持该系统。工作流现固定为 Playwright 支持的 `ubuntu-24.04`；修复后的 Actions 运行和公开发布尚待验证。标签检出的是标签指向的提交，旧标签重跑仍使用旧工作流；发布时需使用包含修复的新版本标签。
- 若 Release 上传阶段失败，先在 Actions 和 Release 页面核对同标签的状态。GitHub CLI 先上传到草稿，成功后公开。若留下不完整的草稿，确认归属后再清理草稿并重跑。首次远端发布后应从实际 Release 下载，用从未访问过 Flyhood 的浏览器断网首飞，复核 Mac 和 Windows。

在已安装依赖的工作区可以本地构建并用已安装的桌面 Chrome 复跑。省略 `--full` 使用与 CI 相同的首飞、全屏地图和数据导出检查，保留参数可复跑跨瓦片飞行、观景、两场四项挑战与成绩恢复。

```sh
python3 tools/offline/build.py v1.0.0-local
node tools/browser/offline-release.mjs output/releases/Flyhood-v1.0.0-local-offline.html --chrome --full
```

本地 `v0.1.2-local` 为 48,634,830 B，内嵌地图归档 35,694,107 B，归档中的 2,579 个条目与源文件逐字节一致。Apple Silicon Mac 的 Chrome 159 在全新浏览器上下文模拟断网，验证首飞、全屏地图、观景、地图导出、设置及成绩恢复。10× 飞行约 2.32 km，新增 17 块瓦片。虹桥起飞与降落分别 95、79 分，浦东分别 95、92 分。网页版生产预览复跑四项挑战、成绩恢复和出生瓦片重试通过。两种回放均无外部请求或页面异常。类型检查、40 项测试和网页生产构建通过。Windows 实机和 GitHub Actions 首次远端运行待验。

## 上线验收

1. 在 Pages 日志核对生产分支、提交号、构建退出状态和已发布的 `dist`。使用隐身窗口访问真实 HTTPS 站点，检查首页和黄浦江自由飞行正常进入。
2. 在浏览器 Network 检查站点初次加载及进入场景的请求。资源应全部同源，地图索引应返回 JSON，瓦片应成功加载。可用下方命令校验托管交付的瓦片正文。Chrome 无报错，驾驶舱和小地图可用，打开全屏地图可看到水系和本机位置。
3. 从菜单各跑一次虹桥和浦东的起飞与降落挑战，确认可进入、可结算、可重试。检查数据来源页、地图索引、授权告知与 Three.js 许可的站内链接。
4. 记录上线提交、站点地址、浏览器、设备、网络及首飞结果。邀请朋友从实际可用的网络打开链接并进入自由飞行。大陆普通网络直连按 [产品要求](../PRD.md) 记录结果。

```sh
site='https://你的项目.pages.dev'
curl --compressed -fsS "$site/maps/shanghai-city-v2/0_-1.tile" -o /tmp/flyhood-release.tile
gzip -t /tmp/flyhood-release.tile
```

Cloudflare 构建、正式站点访问及朋友网络均待上线后验证。若云端构建失败、地图无法加载或朋友无法进入首飞，先在本页留下失败证据，待修正并复验后再确认 V1.0 发布。Windows Chromium 实机沿用 09A 的待验证记录。数据许可和站内告知已核查，中国境内公开地图相关要求对本游戏的具体适用性仍待确认。 [地理资源发布记录](../ASSETS.md#本地验证与公开交付)
