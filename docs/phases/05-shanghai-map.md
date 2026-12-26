# Phase 05 · 上海基础全图

## 范围与验收

- 前置为 Phase 04 已人工验收。保留原点与米制瓦片契约，交付冻结数据构建、可浏览地图和实际包体与性能证据。
- 地图范围 `121.270°E–121.900°E、31.060°N–31.415°N`。覆盖上海中心城区、黄浦江入江口、虹桥和浦东机场周边。用提取边界核查输入完整范围，用实际数据检查两条机场至市区路线。此范围用于 V1.0 主城区飞行，远景范围待 Phase 06 核定。
- 复用 OSM 道路、水系、桥梁、绿地、轮廓建筑和陆家嘴四个地标。补生成海岸与基础机场铺面。走查机场跑道方向与江海相接的地理形态。保留高度标签、楼层换算及估算来源。后续机场阶段核验航站楼、跑道阈值及高程，接入真实地面与起降。
- 检查输入指纹、两次构建一致、每条高程接缝、关键路线瓦片及建筑覆盖。生产构建在桌面 Chrome 1080p、DPR 1 测机场路线、短跨块路线和重置前后资源计数。对照 [质量标准](../QUALITY.md) 记录 P50、P95、长帧、首画面传输、全部地图文件大小及个数、最大单文件、同源请求。
- API 预算目标 12 美元，数据与包体探测后汇报，约 3 美元预留验证和修复。实时费用不可读。关键路线数据缺失、依赖不可复现或实际预算偏离无法定因时，记录证据并明确剩余工作。完工后提交本地，等待人工验收与阶段指令。

## 操作

使用生产预览的 `/?map=city`，选择「虹桥机场」「浦东机场」「吴淞口」观察地表。点「虹桥至市区」「浦东至市区」沿实际坐标移动，或点「沿江观察」对照陆家嘴。机场路线按快速观察速度回放。「重置」返回外滩机位。原阶段的地图与试飞场入口仍可访问。

## 构建复跑

在仓库根目录执行。输入下载地址与版本见 [素材登记](../ASSETS.md#05-实际使用)，原始文件保存在 `data/raw/`，构建输出目录须为新路径。产物目录可与仓库中的 `public/maps/shanghai-city-v2` 逐字节对照。

```sh
uv run --project tools/map --locked python tools/map/build.py \
  tools/map/config/shanghai-city.json data/reports/phase-05-rebuild \
  --report data/reports/phase-05-rebuild.json --dem data/raw/shanghai-dem.tif \
  --osm data/raw/shanghai-261201.osm.pbf
diff -qr public/maps/shanghai-city-v2 data/reports/phase-05-rebuild
uv run --project tools/map --locked python tools/map/verify_city.py \
  data/reports/phase-05-rebuild data/reports/phase-05-package.json
uv run --project tools/map --locked python -m unittest discover -s tools/map
pnpm test
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1 --port 4184
```

```sh
mkdir -p output/playwright
playwright-cli --session flyhood-05 open 'http://127.0.0.1:4184/?map=city&measure=1' --browser chrome --headed
playwright-cli --session flyhood-05 run-code --filename tools/browser/phase-05.js
```

## 交付与验证

- **已实现** 投影瓦片范围为 62 × 41 km，包含 2,542 个瓦片和一份清单。基础地图 34,118,128 B，最大文件为 127,537 B 的清单，包含两代观察样本的生产静态目录共 2,582 个文件。普通建筑由 103,186 个有效建筑要素生成，812 个有高度标签，6,719 个由楼层换算，95,655 个使用估算高度。沿用陆家嘴的四个原创地标。海岸线生成一个闭合外海面，从 OSM 黄浦江中心线抽样比较，选区内 50,913.83 m 中有 50,913.82 m 被水面覆盖。 [输入与构建统计](evidence/05/build.json)
- **已自动化验证** 冻结输入重建与仓库地图、构建报告逐字节一致。本机 uv 离线重建耗时 145.51 s，最大常驻内存约 3.34 GB。4,981 条相邻地形边逐点一致。两机场的参考点按 WGS84 测地距离约 45.346 km，投影距离约 45.338 km。19 项 TypeScript 和 9 项 Python 测试通过，类型检查和生产构建通过，04 样本仍能逐字节重建。Vite 保留主 JS 包超过 500 kB 的提示。 [范围、资源和接缝检查](evidence/05/package.json)
- **已浏览器验证** M3、Chrome 159、1080p、DPR 1。沿江、虹桥至市区、浦东至市区从冷缓存各跑一遍。P50 均为 16.7 ms，P95 为 17.2–17.6 ms。最长一帧 33.4 ms，相机所在块持续可用。首个可用画面前传输 290–333 kB，三条路线的总传输为 2.19–4.56 MB。静态资源请求均同源，重置前后稳定在相同的 36 块、143 个几何体和 1 张贴图。现有试飞场的起飞、巡航转弯、倍率切换、进近着陆和重置回归通过。检查了城区、机场和入江口截图，机场铺面合并后弯道缺口明显减少。 [线路实测](evidence/05/chrome-routes.json) · [试飞回归](evidence/05/flight-regression.json) · [陆家嘴](evidence/05/city-centre.jpg) · [虹桥](evidence/05/hongqiao.jpg) · [浦东](evidence/05/pudong.jpg) · [吴淞口](evidence/05/estuary.jpg)
- **待人工验收** 打开 `http://127.0.0.1:4184/?map=city`，先查看陆家嘴及吴淞口，再切换机场机位，播放两条机场至市区路线。确认水系、城区和机场的地理关系、建筑辨识度及跨块表现。
- **尚未验证** 约 93% 的有效建筑要素使用估算高度。机场铺面与水面使用 DSM 地表，跑道平整度、精确起降高程、真实地图上的飞行接触、Windows、60 分钟稳定性和 Cloudflare 部署待后续验证。继续以 [当前进度](../PROGRESS.md) 恢复开发。实时 API 费用未取得。
