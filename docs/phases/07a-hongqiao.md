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

## 虹桥细节补充

玩家确认基础功能可用，并要求补充机场体验。由一名子 Agent 独立核查航图、航拍与 OSM 锚点。实现采用冻结 OSM、2026 年 CAAC 虹桥机场图和原创几何。费用目标约 12 美元，实时 API 费用不可见。

- CAAC ZSSS AD2.24-1A（图面标示 2026-02-15、EFF2603181600）给出东跑道 45 米宽、阈值及跑道末端各向内 100 米，西跑道 60 米宽、阈值向内 300 米、跑道末端向内 150 米。标线、绿阈值灯、红末端灯和练习出生点采用这些偏移。接触仍覆盖来自 OSM 的完整物理道面。 [CAAC 机场图](https://commons.wikimedia.org/wiki/File:Shanghai_Hongqiao_Airport_CAAC_Chart.png)
- 四个方向均有进近中心灯与横排灯，配有按视角变化的 PAPI 红白灯。铺面内灯具贴地，铺面外灯具沿 DEM 取样。进近灯制式、排布长度与 PAPI 安装位置为场景估算。已查阅的航图确定了阈值和跑道末端。
- 从冻结 OSM 提取 149 个编号机位、468 段停机引导线和 37 处等待线。39 座登机桥的连接依据登机口点、停机位与航站楼外缘推定。263 号机坪出生点使用 OSM `node/3335856179` 对齐引导线。东区塔台由 `node/3342630333` 定位，塔身及玻璃舱比例按实拍估算。
- T2 保留西侧浅银色分叉指廊、屋顶采光带与玻璃幕墙。T1 采用较低灰白轮廓和深色水平窗带。旧照片用于核对塔台外形。照片和航图仅作参考，运行时使用批量生成的几何与程序化纹理。 [机场旅客地图](https://www.shanghaiairport.com/hongqiaoairport4756/index.html) · [2024 虹桥航拍](https://commons.wikimedia.org/wiki/File:Shanghai_Hongqiao_2024_(cropped).jpg) · [东区塔台实拍](https://commons.wikimedia.org/wiki/File:Airport_Shanghai-Hongqiao_1.jpg)

复验时从「菜单」选择「263 号机位 · 机坪」，切换两种镜头，检查编号、引导线、T2 玻璃指廊与登机桥。选择 36L「短五边进近」，在驾驶舱略向下环视可见进近灯，再沿跑道进近并刹停。18L 起飞和 D 滑行道继续使用原复验步骤。

```sh
playwright-cli --session flyhood-07 run-code --filename tools/browser/phase-07a-details.js
playwright-cli --session flyhood-07 run-code --filename tools/browser/phase-07a.js
```

本轮 25 项 TypeScript 测试、15 项 Python 测试、类型检查和生产构建通过。四个方向的练习接地均在内移阈值之后。Chrome 159 在 1080p、DPR 1 下验证双视角、D 滑行道、18L 起飞、36L 落地刹停与地表重试。三个动态窗口的 P95 分别为 18.3、17.9、17.5 ms，无超过 50 ms 的帧，首个可操作状态前传输约 345 kB，运行时请求均同源。上海地图包为 34,137,566 B，增加 85,289 B，两次离线构建逐字节一致。 [验证数据](evidence/07a/details/verification.json) · [起降回归](evidence/07a/details/flight-regression.json)

[263 号机位](evidence/07a/details/stand-263.jpg) · [36L 进近灯和跑道箭头](evidence/07a/details/approach-36l.jpg) · [航站楼与周边俯视](evidence/07a/details/airport-overview.jpg)

## 取舍与遗留

项目负责人已验收 07A（含虹桥细节补充），并授权接入浦东。 [07B 验收记录](07b-pudong.md)

- 虹桥活动区以 OSM 机场高程标签 3 m 作玩法估算，沿跑道和铺面的局部 DSM 节点进行平整过渡。跑道地形原样本混入地表设施的高度，采用单一地面标高。测绘纵断面、精确灯型及实测制动资料仍待核查。
- 07A 的障碍体覆盖虹桥两座航站楼。新增登机桥与灯具作为视觉设施。全城建筑、桥梁及其他机场构筑物尚未接入飞行碰撞。虹桥地面为轮组支点近似，轮轴与高程接触由单一净空高度计算。
- 需要回归虹桥时，从本页机场入口及浏览器脚本复跑。
