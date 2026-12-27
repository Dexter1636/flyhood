# Flyhood

*Your city. Your sky.*

Flyhood（`flyhood`）是一款桌面浏览器 3D 飞行游戏。V1.0 计划让玩家驾驶轻型螺旋桨飞机，以真实地理比例飞过上海，在虹桥、浦东起降，或自由探索熟悉的城市。

## 本地运行

当前提供上海自由飞行、虹桥与浦东的起降挑战、上海全图和地标观景。使用 Node.js `22.18.0`、pnpm `10.28.0` 与桌面 Chrome。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地地址，选择「自由飞行」「起飞挑战」或「降落挑战」。默认从黄浦江上空出发。挑战可选虹桥或浦东，结算显示分项成绩和改进建议。飞行时可按 V 切换视角，按住左键拖动环视，松手后自动回中。右上角可暂停或切换倍率，重新开始和设置位于底部「菜单」。 [Phase 08 玩法](docs/phases/08-gameplay.md)

首页的「上海全图」提供观景、地标机位和机场路线。左键拖动旋转，滚轮缩放。观景页保留 [虹桥试飞](docs/phases/07a-hongqiao.md#人工复验)、[浦东试飞](docs/phases/07b-pudong.md#人工复验) 和平地试飞入口，供独立复验。 [地标验收](docs/phases/06-city-visuals.md)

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
