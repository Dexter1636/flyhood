# Phase 07B 浦东接入

项目负责人已验收 07A 并授权启动 07B。本阶段基于已冻结的上海地图，完成浦东机场第二个完整起降闭环，并在同一静态包回归虹桥。阶段 API 预算目标 12 美元，约 3 美元留给验证、修复和审查。实时费用不可见。

## 范围与验收

- 从冻结 OSM 核对五条跑道、方向和道面，和既有 OurAirports 快照交叉核对编号、宽度及长度。以沿海道面、两座航站楼和 S1/S2 卫星厅为主要场景，接入编号机位、滑行引导和进近灯。记录实际数据来源与估算范围。
- 两机场共用机场清单、地表扫掠、模拟、出生场景与镜头。完整挑战、评分和正式模式菜单由 08 处理。
- 自动化检查全部浦东跑道方向起降、触地标高、接地范围与刹停。生产浏览器复跑浦东滑行、起飞、沿海进近与刹停，并复跑虹桥 07A 场景。核查两种镜头、加载失败时的恢复行为及同源请求。
- 按 [质量标准](../QUALITY.md) 测量典型场景和首次可操作传输，参考 P50 ≤ 16.7 ms、P95 ≤ 33.3 ms、首飞 ≤ 5 MB、地图包 ≤ 50 MB、单文件 ≤ 20 MiB。将离线重建及性能证据随阶段记录交接。
- 如果跑道与海岸几何冲突、跑道触地不稳定、虹桥出现回归或需要大幅改写核心物理，先记录证据并停止扩展。交付后等待人工试飞验收。

## 数据与场景

- 使用 2026 年 CAAC 浦东机场图 ZSPD AD2.24-1A（图面标示 2026-01-15、EFF2602181600），对应四条运营跑道 17L/35R、17R/35L、16R/34L、16L/34R，均宽 60 m，长度分别约 4,000、3,400、3,800、3,800 m。端点来自冻结 OSM，OurAirports 仅作对照。图中最东的 15/33 标在施工范围，游戏保留 OSM 道面，试飞菜单提供其余八个方向。 [CAAC 机场图](https://commons.wikimedia.org/wiki/File:Shanghai_Pudong_Airport_CAAC_Chart.png) · [早期跑道对照](evidence/01a/airports.json)
- 浦东活动区基于航图机场标高 3.8 m 整平，真实各跑道端点标高不同。铺面和地面接触使用同一三角网格。阈值采用 OSM 轴线端点，进近灯排布、长度和 PAPI 位置为游戏近似，其中 17L/35R 和 16R/34L 使用红侧排灯。海岸使用同一冻结图的水面和陆地范围。
- T1、T2 与 S1/S2 保留 OSM 足迹。对照航拍，使用银白屋顶、蓝灰玻璃、顺指廊朝向的采光带和简化的立面分层。航站楼以足迹和估算楼高参与接触，登机桥与灯具是视觉设施。 [2024 浦东航拍](https://commons.wikimedia.org/wiki/File:Shanghai_Pudong_Airport_2024_(cropped).jpg)
- 航站区有 160 个编号机位、1,015 段停机引导线、67 条等待线及 49 座推定登机桥。编号来自冻结 OSM 的停车点或引导线标签。带编号引导线靠航站楼一端在铺面内、方向明确时作为估算停车点。96 号机位出生点沿引导线朝向 T2，E 滑行道出生点来自 OSM way 372262032。 [浦东配置](../../tools/map/config/shanghai-city.json)

## 人工复验

运行 `pnpm build`，再运行 `pnpm preview --host 127.0.0.1 --port 4197`。从首页点击「浦东机场试飞」，也可直接打开 `http://127.0.0.1:4197/?mode=flight&airport=ZSPD`。用底部「菜单」切换，出生时暂停，点击右上角「已暂停」开始。

1. **航站区**　选「96 号机位 · 机坪」。按 V 切换驾驶舱与第三人称。观察机位编号、引导线、T2 航站楼及登机桥，再选「滑行道练习」在 E 滑行道用 R 加油、A/D 转向、F 收油和空格停车。
2. **17L 起飞**　选择 17L「跑道起飞」，用 R 增至全油门。空速约 48 kt 时用 S 抬头，离地后松开，观察侧方平行跑道。
3. **34R 沿海进近**　选 34R「短五边进近」。在驾驶舱检查进近灯、跑道编号和周边海岸。保持对正，收油后在接地时按住空格刹停。近地与地面实际倍率保持 1×。
4. **虹桥回归**　沿用 07A 流程试飞 18L 和 36L。 [虹桥人工复验](07a-hongqiao.md#人工复验)

## 重建与浏览器回放

```sh
uv run --project tools/map --locked python tools/map/build.py \
  tools/map/config/shanghai-city.json data/reports/phase-07b-rebuild \
  --visuals tools/map/config/shanghai-visuals.json \
  --report data/reports/phase-07b-rebuild.json --dem data/raw/shanghai-dem.tif \
  --osm data/raw/shanghai-261201.osm.pbf
diff -qr public/maps/shanghai-city-v2 data/reports/phase-07b-rebuild
uv run --project tools/map --locked python tools/map/verify_city.py \
  public/maps/shanghai-city-v2 data/reports/phase-07b-package.json
uv run --project tools/map --locked python -m unittest discover -s tools/map
pnpm test
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1 --port 4197
```

```sh
playwright-cli --session flyhood-07b open 'http://127.0.0.1:4197/?mode=flight&airport=ZSPD&measure=1' --browser chrome --headed
playwright-cli --session flyhood-07b run-code --filename tools/browser/phase-07a.js
playwright-cli --session flyhood-07b goto 'http://127.0.0.1:4197/?mode=flight&airport=ZSSS&measure=1'
playwright-cli --session flyhood-07b run-code --filename tools/browser/phase-07a.js
```

## 验证结果与交接

- **已自动化验证** 27 项 TypeScript 测试、15 项 Python 测试、类型检查和生产构建通过。模拟覆盖浦东八个及虹桥四个方向的离地、接地和刹停。沿海测试核对跑道与水面的分离、灯具地形高度和触水撞击。Vite 仍报告入口 JavaScript 超过 500 kB 的默认压缩前阈值。
- **已浏览器验证** Apple M3 与 Chrome 159，1920 × 1080、DPR 1。浦东验证 96 号机坪双视角、E 滑行道、17L 起飞、34R 降落及刹停，虹桥复跑 D 滑行道、18L 起飞、36L 降落及刹停，并复查机坪及灯光。两机场均验证暂停、重置、地空倍率限制及出生瓦片失败后恢复。实测请求均同源。 [Chrome 证据](evidence/07b/chrome.json)
- 浦东离地空速约 26.5 m/s，接地约 31.7 m/s，约 139 m 刹停。浦东地面滑跑、进近和巡航的 P95 分别为 17.6、18.5、18.6 ms，虹桥三个窗口均为 18.6 ms。两机场抽样无超过 50 ms 或地表未就绪的帧，首飞传输分别约 446 kB 和 439 kB。
- 地图包大小 34,397,684 B，增加 260,118 B。最大单文件为 521,648 B。两次独立构建的地图和报告逐字节一致，虹桥机场定义一致。核验 4,981 条地形接缝及 360 个跨瓦片桥面连接。 [构建摘要](evidence/07b/build.json) · [地图包核验](evidence/07b/package.json)
- 截图复查覆盖机位引导、两座航站楼的指廊布局、跑道标线及近地灯光。 [96 号机位](evidence/07b/stand-96.jpg) · [17L 起飞](evidence/07b/takeoff-17l.jpg) · [34R 进近](evidence/07b/approach-34r.jpg) · [航站区俯视](evidence/07b/terminal-overview.jpg)
- **已由项目负责人验收** 07B 通过，已获准启动 Phase 08 的玩法设计，详情见 [当前阶段](08-gameplay.md)。本页人工复验路线仍适用。试飞时由所选机场提供跑道导引、灯光和航站楼碰撞。全城障碍碰撞、Windows、60 分钟稳定性和部署待验证。浦东 15/33 的实际开放情况及灯位测绘精度仍待查证。
