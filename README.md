# Flyhood

*Your city. Your sky.*

Flyhood（`flyhood`）是一款桌面浏览器 3D 飞行游戏。V1.0 计划让玩家驾驶轻型螺旋桨飞机，以真实地理比例飞过上海，在虹桥、浦东起降，或自由探索熟悉的城市。

## 本地运行

Phase 01A 提供上海小范围航拍场景。使用 Node.js `22.18.0`、pnpm `10.28.0` 与桌面 Chrome。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地地址。使用「视角一」「视角二」恢复固定机位，拖动旋转镜头，滚轮缩放。仓库随附运行所需的小地图。

```sh
pnpm typecheck
pnpm build
pnpm preview --host 127.0.0.1
```

生产产物输出到 `dist/`。地图开发环境使用 Python `3.14.3` 和 uv `0.9.8`，依赖以 `tools/map/uv.lock` 为准。地图构建、样本测试、实际浏览器证据见阶段页。Cloudflare Pages 预览验证排在 Phase 01B。 [Phase 01 验证](docs/phases/01-feasibility.md)

## 项目入口

- [当前进度](docs/PROGRESS.md) 与 [协作规范](AGENTS.md) 提供跨会话恢复入口。
- [产品需求](docs/PRD.md)、[总体架构](docs/ARCHITECTURE.md) 和 [开发路线](docs/ROADMAP.md) 记录 V1.0 的范围、设计和阶段依赖。
