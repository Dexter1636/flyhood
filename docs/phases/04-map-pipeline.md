# Phase 04 · 地图工具链

## 实施与验收计划

- 前置为 Phase 01B 和 Phase 03 已人工验收。复用 Phase 01A 的上海中心区 OSM 快照、DEM 及已验收的陆家嘴地标，用相同观察路线对照。交付可逆的独立浏览器验证入口。
- 以可配置离线命令完成 XML 输入合并、几何清洗、裁剪、米制投影及确定性打包。清单记录投影、原点、高程基准、范围、格式和网格，构建报告记录输入与输出校验值、清洗统计和依赖版本。
- 1 km 连续网格，包括只有地表的瓦片。道路、水面与绿地裁切到瓦片和地表三角形，普通建筑和地标保持单一归属。验证高程边界样点一致、跨块图层面积守恒、渲染和地面查询使用同一三角剖分、缺块时地面查询返回未就绪。验证跨区预取所需瓦片的覆盖检查。
- 复用原加载器的 2 并发、回收和重试。本阶段用空间索引消除每帧全量排序。自动化覆盖跨块、空块、损坏瓦片、加载恢复和重置回收。用实际 Chrome 生产构建沿江和城区观察，记录帧时间、传输及资源计数。预算口径见 [质量标准](../QUALITY.md)。重复构建必须得到相同文件集和校验值。
- 全上海下载与产出、DSM 的城区和跑道高程修正、完整 LOD、美术生产以及真实地表接入飞行接触留给后续阶段。本阶段的地面查询供接入准备与验证，试飞场继续使用自己的地面。
- API 预算目标 12 美元。实现地理打包与加载检查后安排检查点，约 3 美元用于验证和修复。实时费用不可读。若样本输入无法复现，或接缝、覆盖、回收和参考性能无法验证，保存已通过证据及剩余工作，按 [路线图](../ROADMAP.md) 停止或拆分。阶段结束提交本地变更并等待人工验收。

## 复跑

从仓库根目录执行。原始 OSM 和高程输入沿用 [素材登记](../ASSETS.md#01a-实际使用) 的本地文件，校验值见 [构建报告](evidence/04/build.json)。输出目录应为尚未创建的路径。

```sh
uv run --project tools/map --locked python -m unittest discover -s tools/map
uv run --project tools/map --locked python tools/map/build.py \
  tools/map/config/shanghai-pipeline.json data/reports/phase-04-rebuild \
  --report data/reports/phase-04-rebuild.json --dem data/raw/shanghai-dem.tif \
  --osm data/raw/core-west.osm data/raw/core-east.osm data/raw/core-water.osm
diff -qr public/maps/shanghai-pipeline-v2 data/reports/phase-04-rebuild
pnpm test
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1 --port 4184
```

浏览器打开 `http://127.0.0.1:4184/?map=pipeline`。切换两个视角并播放「沿江观察」，检查河岸、绿地、道路跨块连续，陆家嘴四座地标可辨认。向远近两档缩放，观察基础地形与建筑接合。用原观察页 `/` 对照，右下角可转入 Phase 03 试飞场。

```sh
mkdir -p output/playwright
playwright-cli --session flyhood-04 open 'http://127.0.0.1:4184/?map=pipeline&measure=1' --browser chrome --headed
playwright-cli --session flyhood-04 run-code --filename tools/browser/phase-04.js
playwright-cli --session flyhood-04 run-code --filename tools/browser/phase-01b.js
playwright-cli --session flyhood-04 run-code --filename tools/browser/phase-02.js
```

## 交付与验证

- **已实现** 版本 2 地图包、格网加载及回收、地面高度和线段覆盖查询。地图范围为 4 km × 4 km，共 16 块，OSM 主题图层只覆盖所选裁剪区，外缘为高程地表。包共 456,686 B，最大瓦片 61,731 B。16,641 个网格点滤波后高程在 −2.3 至 34.8 m。普通建筑及地标的 2,523 个有效 OSM 建筑要素里，34 个有可用高度标签，590 个由楼层换算，1,899 个为估算。样本保留原有四座独立地标。 [构建报告](evidence/04/build.json)
- **已自动化验证** 两次冻结输入构建与工作树中的版本 2 样本产物逐字节一致。Phase 01A 原场景重建仍与归档一致。7 项 Python 与 19 项 TypeScript 测试通过，覆盖裁剪与洞、多边形归属、地形三角面插值、24 条相邻接缝和线段缺块检查。类型检查和生产构建通过。Vite 保留主 JS 包大于 500 kB 的构建提示。
- **已浏览器验证** Chromium 加载坏 gzip 触发重试，缺块时地表覆盖检查失败。重试后两侧高程查询恢复。沿江往返从 15 块、109 个几何体到 10 块、93 个几何体，重置后回到 15 块、109 个几何体。贴图计数回到 1，请求峰值 2。检查了两个固定视角的截图，河道和四座陆家嘴地标清晰可辨。 [恢复与回收](evidence/04/lifecycle.json) · [视角一](evidence/04/bund.jpg) · [视角二](evidence/04/river.jpg)
- **性能** M3、Chrome 159、1080p、DPR 1，两条路线各 3 次冷启动。P50 为 16.7 ms，P95 为 17.9–18.4 ms。一帧超过 50 ms，耗时 50.1 ms。首个可用画面前传输 266,816–346,814 B，单路线总传输 503,782–565,866 B。六次采样的运行时资源请求全部同源。可用画面以相机所在块已就绪计，完整周边继续流送。 [六次路线测量](evidence/04/chrome-routes.json)
- **试飞回归** Chrome 通过 1×、5×、10× 模拟、起飞、巡航、进近、着陆刹停、重置及返回原上海观察页。 [飞行回归](evidence/04/flight-regression.json)
- **待人工验收** 确认两个固定视角和沿江路线的地图连续性及辨识度。当前截图为阶段样本，裁剪范围外可见地图终止线。
- **尚未验证** 全城原始输入和包体、长时间或 Windows 性能、机场平整面与精确起降高程、地物碰撞和飞行接入。样本使用 DSM 和贴地水面，跑道及水系高程基准仍需核对。Cloudflare 预览待部署授权。实时 API 费用未取得。

验收后仍从 [当前进度](../PROGRESS.md) 恢复，并按 [路线图](../ROADMAP.md) 等待 Phase 05 指令。Phase 05 先锁定全图输入获取和范围，再用 04 构建测量地图预算。
