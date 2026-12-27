# Flyhood

*Your city. Your sky.*

Flyhood（`flyhood`）是一款桌面浏览器 3D 飞行游戏。V1.0 计划让玩家驾驶轻型螺旋桨飞机，以真实地理比例飞过上海，在虹桥、浦东起降，或自由探索熟悉的城市。

## 本地运行

当前提供上海全图与地标观景、虹桥和浦东机场试飞及独立平地试飞场。使用 Node.js `22.18.0`、pnpm `10.28.0` 与桌面 Chrome。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地地址，点击「上海全图」可观察两机场、吴淞口及两条机场至市区路线。「地标观景」可前往外滩、东方体育中心、上海虹桥火车站、上海迪士尼乐园等机位。左键拖动旋转，滚轮缩放。「重置」会重新加载初始机位周边分块。 [地标验收](docs/phases/06-city-visuals.md)

点击「虹桥机场试飞」或「浦东机场试飞」，选择跑道起飞、巡航、进近、滑行道或机坪出生点。独立平地试飞从「进入试飞场」启动。试飞出生时暂停，点击右上角「已暂停」开始。按 V 切换视角，按住左键拖动环视，松手 3 秒后视角自动回中。点击右上角倍率可在 1×、5×、10× 间循环。出生点和重置位于底部「菜单」。 [虹桥试飞](docs/phases/07a-hongqiao.md#人工复验) · [浦东试飞](docs/phases/07b-pudong.md#人工复验)

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1
```

生产产物输出到 `dist/`。地图开发环境使用 Python `3.14.3` 和 uv `0.9.8`，依赖以 `tools/map/uv.lock` 为准。使用 `/?map=pipeline` 打开含地形的上海构建样本。样本见 [Phase 04](docs/phases/04-map-pipeline.md)，全图构建命令见 [Phase 07B](docs/phases/07b-pudong.md#重建与浏览器回放)。Cloudflare Pages 预览待获得外部部署授权。 [Phase 01 验证](docs/phases/01-feasibility.md)

## 项目入口

- [当前进度](docs/PROGRESS.md) 与 [协作规范](AGENTS.md) 提供跨会话恢复入口。
- [产品需求](docs/PRD.md)、[总体架构](docs/ARCHITECTURE.md) 和 [开发路线](docs/ROADMAP.md) 记录 V1.0 的范围、设计和阶段依赖。
