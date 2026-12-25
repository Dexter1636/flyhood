# Flyhood

*Your city. Your sky.*

Flyhood（`flyhood`）是一款桌面浏览器 3D 飞行游戏。V1.0 计划让玩家驾驶轻型螺旋桨飞机，以真实地理比例飞过上海，在虹桥、浦东起降，或自由探索熟悉的城市。

## 开发与使用

开发状态及跨会话恢复入口见 [当前进度](docs/PROGRESS.md)。本地操作和发布方式在验证后登记。

| 项目 | 状态 |
| --- | --- |
| 浏览器 | 面向 PC 和 Mac 桌面 Chromium，Chrome 优先。实际支持基线由浏览器验证确定。 |
| 开发环境 | 计划使用 Node.js、pnpm、Chrome，以及地图构建用的 Python 和 uv。版本由 Phase 01A 锁定。 |
| 本地运行、测试、类型检查和构建 | 命令待 Phase 01A 建立并执行验证后登记。 |
| 部署 | 计划部署纯静态产物至 Cloudflare Pages Free，使用 Wrangler Direct Upload。操作与验证步骤待 Phase 01B 记录。 |

## 项目入口

- 跨会话协作与操作边界见 [AGENTS.md](AGENTS.md)。
- 已确认的产品范围与体验目标见 [产品需求](docs/PRD.md)。
- 阶段依赖及验收安排见 [开发路线](docs/ROADMAP.md) 和 [Phase 01 验证计划](docs/phases/01-feasibility.md)。
