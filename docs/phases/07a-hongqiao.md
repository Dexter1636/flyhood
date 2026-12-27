# Phase 07A 虹桥与起降系统

Phase 06 已由项目负责人验收。07A 验证上海实景上的首个机场飞行闭环，满足 [路线图](../ROADMAP.md) 的机场分段验收。浦东接入由 07B 单独验收，玩法评分和完整模式界面由 08 处理。

## 交付与验收

- 虹桥两条平行跑道、四个方向、滑行道、停机坪和两座航站楼以冻结地图落位。跑道纹理包括编号、入口、中心线、接地区和道肩灯。滑行道黄线采用冻结中心线。航站楼使用足迹、估算楼高和简化玻璃及屋顶体量。
- 利用同一城市坐标和地形格网完成滑行、转向、起飞、进近、接地和停车。地面显示当前位于跑道、其他铺装活动区，或跑道外非铺装地面。非铺装地面增加滚动阻力。两航站楼的碰撞体使用足迹和简化楼高，撞楼、触水和硬着陆会暂停会话。
- 地形扫掠使用渲染网格一致的三角剖分，检查线段与格网及对角线的交点。模拟步所需地表不可用时保持原状态和步数，暂停并提供重试或重置。进近和地面按 1× 模拟。
- 机场及跑道参数经城市清单读入。方向使用投影坐标计算，磁北跑道编号沿用 OSM 标签。短五边为游戏练习出生点。跑道采用 OSM way 16714125、1477848219，滑行练习从 way 520931650 的 D 滑行道开始。T1/T2 使用 way 93184730、relation 21913345。
- 飞行体验沿用 [质量标准](../QUALITY.md)。Chrome 1080p、DPR 1 的观察目标为 P50 ≤ 16.7 ms、P95 ≤ 33.3 ms，首飞传输 ≤ 5 MB，上海地图 ≤ 50 MB，单文件 ≤ 20 MiB。阶段 API 预算目标 12 美元，按路线图保留验证预算。实时计费不可见。
- 停止条件为地表或接触判定不稳定、真实跑道无法对位、明显性能回退，或需要改动已确认的核心架构。交付后按本页场景等待人工复验。

## 人工复验

打开 `http://127.0.0.1:4186/?mode=flight&airport=ZSSS`，从底部「菜单」选跑道和出生点。各出生点初始暂停。点击右上角「已暂停」开始。用 V 切换驾驶舱或追尾视角。

1. **滑行道练习**　在 D 滑行道使用 R 徐增油门，以小幅 A/D 沿黄线修正。减到慢车后用空格停车，观察底栏刹车指示及小地图下方的铺面状态。
2. **跑道起飞**　选择 18L，从跑道出生。R 增至全油门，空速超过约 48 kt 后用 S 抬头，离地后松开。确认跑道标线在驾驶舱前方持续可见，离地后可复查追尾镜头。
3. **短五边进近**　选择 36L，保持对正并根据速度调油门。此练习出生点可松开俯仰键、用 F 收至慢车，让飞机接地后按住空格刹停。可切换其余方向复飞。倍率点击到 5× 或 10× 时，实际进近仍为 1×。

## 重建与验证命令

从仓库根目录执行。用于构建的冻结 PBF 和 DSM 见 [素材登记](../ASSETS.md#05-实际使用)。

```sh
uv run --project tools/map --locked python tools/map/build.py \
  tools/map/config/shanghai-city.json data/reports/phase-07a-rebuild \
  --visuals tools/map/config/shanghai-visuals.json \
  --report data/reports/phase-07a-rebuild.json --dem data/raw/shanghai-dem.tif \
  --osm data/raw/shanghai-261201.osm.pbf
diff -qr public/maps/shanghai-city-v2 data/reports/phase-07a-rebuild
uv run --project tools/map --locked python tools/map/verify_city.py \
  public/maps/shanghai-city-v2 data/reports/phase-07a-package.json
uv run --project tools/map --locked python -m unittest discover -s tools/map
pnpm test
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1 --port 4186
```

```sh
playwright-cli --session flyhood-07 open 'http://127.0.0.1:4186/?mode=flight&airport=ZSSS&measure=1' --browser chrome --headed
playwright-cli --session flyhood-07 run-code --filename tools/browser/phase-07a.js
playwright-cli --session flyhood-07 run-code --filename tools/browser/phase-02.js
```

## 验证结果

- **已自动化验证** 24 项 TypeScript 测试及 15 项 Python 测试通过，类型检查与生产构建通过。四个跑道方向的接地和刹停均在跑道范围内。专项覆盖跑道侧界和端界、三角地形的高速扫掠、硬着陆、触水与航站楼碰撞，以及等待瓦片时不消耗模拟步。生产构建仍报告入口 JavaScript 超过默认的 500 kB 压缩前阈值。
- **已浏览器验证** Apple M3、Chrome 159、1920 × 1080、DPR 1。D 滑行道转向与制动正常，18L 离地约 26.5 m/s，36L 接地约 31.7 m/s，接地后约 139 m 刹停。地面及进近保持实际 1×，空中复测进入 10×。注入出生瓦片 503 后，被阻止的会话可重试并恢复飞行。常规运行请求均同源。原平地试飞场的起飞、转弯、落地、暂停和倍率回归通过。 [Chrome 证据](evidence/07a/chrome.json) · [平地回归](evidence/07a/flight-regression.json)
- 首个操作状态前传输约 315 kB，抽样窗口的 P50 均为 16.7 ms。地面滑跑、进近和空中巡航的 P95 分别为 16.9、17.0、17.1 ms，各窗口地表持续可用，无超过 50 ms 的帧。已检查截取的双视角画面中标线、中心线和飞机的相对位置。 [D 滑行道](evidence/07a/taxi.jpg) · [18L 起飞](evidence/07a/takeoff.jpg) · [36L 进近](evidence/07a/approach.jpg)
- 两次独立构建的地图和报告逐字节一致。上海地图包为 34,052,277 B，增加 40,388 B。更新虹桥附近 15 个瓦片及城市清单，4,981 条地形接缝和 360 个跨瓦片桥面连接通过检查。 [构建摘要](evidence/07a/build.json) · [地图包核验](evidence/07a/package.json)

## 取舍与遗留

- 虹桥活动区以 OSM 机场高程标签 3 m 作玩法估算，沿跑道和铺面的局部 DSM 节点进行平整过渡。跑道地形原样本混入地表设施的高度，采用单一地面标高。没有测绘纵断面、移位入口、机场灯光运行或实测制动数据作为依据。
- 07A 的障碍体覆盖虹桥两座航站楼。全城建筑、桥梁及其他机场构筑物尚未接入飞行碰撞。虹桥地面为轮组支点近似，轮轴与高程接触由单一净空高度计算。
- 玩家操控及机场辨识度待人工验收。恢复本阶段时，从本页机场入口及浏览器脚本复跑。收到下一阶段指令后，使用同一构建与模拟路径接入浦东。
