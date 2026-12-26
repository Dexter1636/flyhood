# Phase 06 · 上海地标与城市视觉

## 范围与验收

Phase 03 和 05 已人工验收。本阶段沿用已确认的上海范围、投影、机场位置和陆家嘴四座地标，扩大重点地标的外观还原。交付城市观景、地标和道路模型、可重建地图与浏览器证据。真实机场起降在 Phase 07 接入，完整飞行玩法在 Phase 08 汇合。

| 场景 | 验收要点 |
| --- | --- |
| 外滩 | 江海关大楼的钟塔、原汇丰银行大楼的穹顶和柱廊、和平饭店北楼的绿色金字塔塔冠。以河面上空看外滩的方向检查三座建筑的相对位置和轮廓。 |
| 世博滨江 | 中华艺术宫的红色斗冠和支柱，世博文化中心的碟形轮廓和环带。查看两座建筑与岸线的比例。 |
| 南浦与杨浦 | 南浦 H 形桥塔、斜拉索和浦西盘旋引桥。杨浦倒 Y 形主塔和更长的主跨。从两个方向观察桥塔，并在南浦沿江回放检查跨块。 |
| 延安东路立交 | 延安高架与南北高架的分层主线、匝道和桥墩。用低角度检查桥面连接、上下层遮挡和承托关系。其余高架沿用基础图层。 |
| 城市整体 | 以既有沿江和两条机场路线复查陆家嘴四座地标、动态水面、天空和远景雾化。 |

性能以既有 Chrome 1080p、DPR 1 路线为基线，沿用 P50 ≤ 16.7 ms、P95 ≤ 33.3 ms、首飞 ≤ 5 MB 和地图包 ≤ 50 MB 的初始目标。确认几何接缝、重置回收及请求同源。验收者按常用机位检查无场景标签时的辨识度。

API 预算目标 12 美元，约 3 美元预留给验收与修复。首次构建后检查变更范围和包体，浏览器对照后检查回退。实时费用不可读。发现明显超预算、辨识度不足或显著性能退化时记录证据并拆出剩余工作。

## 操作与复跑

打开 `http://127.0.0.1:4186/?map=city`，从「地标观景」依次切换五组机位。左键拖动旋转，滚轮缩放。「南浦沿江回放」沿实际米制坐标移动并穿过瓦片边界。「重置」回到陆家嘴。

从仓库根目录运行，报告与输出目录使用新路径。原始输入版本见 [素材登记](../ASSETS.md#05-实际使用)。

```sh
uv run --project tools/map --locked python tools/map/build.py \
  tools/map/config/shanghai-city.json data/reports/phase-06-rebuild \
  --visuals tools/map/config/shanghai-visuals.json \
  --report data/reports/phase-06-rebuild.json --dem data/raw/shanghai-dem.tif \
  --osm data/raw/shanghai-261201.osm.pbf
diff -qr public/maps/shanghai-city-v2 data/reports/phase-06-rebuild
uv run --project tools/map --locked python tools/map/verify_city.py \
  data/reports/phase-06-rebuild data/reports/phase-06-package.json
uv run --project tools/map --locked python -m unittest discover -s tools/map
pnpm test
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1 --port 4186
```

```sh
mkdir -p output/playwright
playwright-cli --session flyhood-06 open 'http://127.0.0.1:4186/?map=city&measure=1' --browser chrome --headed
playwright-cli --session flyhood-06 run-code --filename tools/browser/phase-06.js
playwright-cli --session flyhood-06 run-code --filename tools/browser/phase-05.js
playwright-cli --session flyhood-06 run-code --filename tools/browser/phase-02.js
```

## 交付与取舍

- **已实现** 五座新地标替换对应的普通挤出体，全部九座地标从图块加载。两座跨江桥和一处高架交会段复用 78 条原始道路及匝道。桥面、桥墩和缆塔按材质合批。水面使用连续世界坐标的程序化波纹，天空和试飞场共用渐变着色器。地图远景通过雾化及瓦片覆盖衔接。
- **模型精度** 平面位置从冻结 OSM 足迹及道路取得。外立面、屋顶各部件、桥塔形状及道路高程为观景用近似。当前保留 DSM 水面，同时保留原版地图范围。立交使用逐节点的视觉高程。新增道路和桥梁图层仅用于渲染。上海体育场、卢浦大桥和其他高架建模留作候选。
- **来源核对** 模型定位使用同一冻结数据。核对了原汇丰银行大楼、和平饭店北楼的多边形关系与南浦、杨浦主跨上的 OSM 车道。公开桥梁参考页面探测超时，桥塔和主跨尺度为可视化估算。 [模型位置与参数](../../tools/map/config/shanghai-visuals.json) · [素材登记](../ASSETS.md#06-实际使用)

## 验证与交接

- **已自动化验证** TypeScript 19 项、Python 11 项、类型检查和生产构建通过。Phase 06 冻结输入重建与地图文件和构建报告逐字节一致，Phase 04 样本也能逐字节重建。地图 34,111,803 B、2,542 块，最大文件 127,537 B。相比 Phase 05 有 16 个瓦片更新，清单字节一致。地形接缝 4,981 条逐点一致，检查到 32 个连通的跨块桥面断面。生产构建仍有主 JS 包体提示。 [构建输入与变更](evidence/06/build.json) · [地图检查](evidence/06/package.json)
- **已浏览器验证** Apple M3、Chrome 159、1080p、DPR 1。三条对照路线的 P50 均为 16.7 ms，P95 为 17.2–17.6 ms，与 Phase 05 相当。冷缓存首个可操作画面传输约 294–337 kB。南浦回放 P95 为 17.7 ms。四条路线相机所在瓦片均持续可用，未出现超过 50 ms 的帧。检查期间请求均同源，重置恢复至初始的 42 块、151 个几何体和 1 张贴图。既有试飞场起飞、转弯、倍率和着陆回归通过。 [对照路线](evidence/06/chrome-routes.json) · [观景检查](evidence/06/chrome-views.json) · [试飞回归](evidence/06/flight-regression.json)
- **待人工验收** 项目负责人在「地标观景」核对实际辨识度，重点看和平饭店塔冠、海关钟塔、南浦盘旋引桥、杨浦倒 Y 形主塔和立交分层。 [外滩](evidence/06/bund.jpg) · [世博滨江](evidence/06/expo.jpg) · [南浦](evidence/06/nanpu.jpg) · [杨浦](evidence/06/yangpu.jpg) · [延安东路立交](evidence/06/interchange.jpg)
- **尚未验证** 桥面测绘高程、实际飞机在上海地图上的起降和碰撞、Windows、60 分钟稳定性及 Cloudflare 部署。实时 API 费用未取得。验收通过并收到启动指令后，按 [路线图](../ROADMAP.md) 进入 Phase 07A。

## 地标接地修正

人工体验反馈部分新地标悬空或被地表切入。旧模型按中心点的 DSM 高程落位。和平饭店中心点为 33 m，而基座范围内的插值地表有约 18 m 高差。中华艺术宫基座附近的 DSM 网格最高为 16.3 m，明显高过基座的地面位置。

- 离线构建整平五座新地标基座下的地形三角形，让外围的较高节点逐渐过渡。外滩三座地标统一至 5.4 m，中华艺术宫至 4.4 m，世博文化中心至 5.1 m。标高取周边地表参考值作视觉修正。补齐世博文化中心底座和汇丰柱廊的接地几何。 [修正参数与采样](evidence/06/grounding.json)
- 已在生产预览以 15 个地表采样点核对五座地标，并检查外滩和世博的低角度画面。南浦路线回归通过。此次仅更新 4 个地图瓦片，冻结输入二次构建的地图和报告逐字节一致。地形接缝 4,981 条逐点一致，32 处桥面跨块连接均保留。19 项 TypeScript 测试、12 项 Python 测试、类型检查和生产构建通过。 [外滩低角度](evidence/06/bund-ground.jpg) · [世博低角度](evidence/06/expo-ground.jpg)

## 外滩位置与朝向修正

人工体验发现三座外滩地标与周围街区不对齐。原来以 OSM 足迹质心为锚点，用概略矩形和手工角度建模。由冻结 OSM 的临江边线反算后，海关大楼、原汇丰银行大楼和和平饭店北楼分别有约 12.1°、15.6° 和 10.6° 的朝向偏差。

- 现在以各自临江边线的中点和方向定位，按实际外墙轮廓挤出建筑，保留原汇丰大楼的内院和和平饭店北楼的三个内院。和平饭店沿南京东路的楼身随街道斜边展开。海关钟塔按 OSM 的独立塔位轮廓定位，穹顶和和平饭店塔冠仍按外形近似建模。
- 回投导出的三座楼底面，与冻结 OSM 对应轮廓的相交面积除以并集面积均超过 99.9%。Chrome 已复核外滩俯视和临江低角度画面，15 个地面采样点及南浦回放回归通过。只更新一个瓦片，4,981 条地形接缝逐点一致，重新构建的地图与报告逐字节一致。19 项 TypeScript 测试、13 项 Python 测试、类型检查和生产构建通过。 [对位数据](evidence/06/bund-fit.json) · [俯视](evidence/06/bund-plan.jpg) · [临江](evidence/06/bund-aligned.jpg)
