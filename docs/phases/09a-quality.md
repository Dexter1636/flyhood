# Phase 09A 质量与回归

项目负责人已验收 Phase 08 并授权启动 Phase 09。09A 以 Phase 08 本地提交 `26dac90` 为基线，复验上海、双视角和两机场的四项挑战，修复可复现缺陷。09B 依赖 09A 验收及外部发布授权。玩法扩展留待 V1.0 后。API 预算按 [路线图](../ROADMAP.md) 的默认 12 美元，约 6 美元处检查，约 3 美元用于验证和修正。实时费用不可见。

## 验收与交付

| 项目 | 验收方式 |
| --- | --- |
| 核心与场景 | 类型检查、TypeScript 与地图测试、生产构建。Mac 的实际 Chromium 在生产包复跑默认江面、双视角及虹桥 18L/36R、浦东 17L/35R，验证存档、失误后重开、限速、瓦片故障和同源请求。 |
| 异常恢复 | 注入 WebGL 丢失，冻结模拟步、清除输入、显示提示。渲染恢复后保留视角和飞行状态，手动继续。验证失焦、倍率循环与重置。 |
| 画面与体感 | 人工在 1080p 复飞江面，观察陆家嘴和外滩构图与跨瓦片过渡。V 切驾驶舱，左键拖动后松开，检查方向、下视舱底和回中。试飞两机场核对跑道、航站楼和停车反馈。 |
| 长时间运行 | 按负责人确认，将原 60 分钟长跑调整为约 25 分钟。生产预览在 1× 下同步记录墙钟与模拟钟。沿固定航点横跨市区与郊区，持续记录帧时间、瓦片装卸、JS 堆估计及渲染几何与纹理计数。对照已通过航段和复位后的资源量，观察瓦片与网格是否持续增长。 |
| 性能与包体 | 以 [质量标准](../QUALITY.md) 记录 1920 × 1080、DPR 1 的帧时间、首飞传输、地图与最大文件体积。记录长帧、错误和未验证环境。 |

关键玩法或性能回退、未测质量门槛与实际发布阻塞均记录在本页和当前进度。通过适用检查的独立修改在本地提交。09A 交付 Mac 实测与当前待验证项，由负责人验收，再决定是否启动 09B。

## 复跑

```sh
pnpm typecheck
pnpm test
uv run --project tools/map --locked python -m unittest discover -s tools/map
pnpm build
pnpm preview --host 127.0.0.1 --port 4198
```

使用实际桌面 Chrome。Windows 记录操作系统、CPU/GPU、浏览器版本、窗口和 DPR。两个回放应顺序执行，连续飞行期间保持该测试窗口处于前台。

```sh
playwright-cli --session flyhood-09-regression open 'http://127.0.0.1:4198/?measure=1' --browser chrome --headed
playwright-cli --session flyhood-09-regression run-code --filename tools/browser/phase-08.js
playwright-cli --session flyhood-09-regression run-code --filename tools/browser/phase-09a-recovery.js
playwright-cli --session flyhood-09-regression run-code --filename tools/browser/phase-03.js
playwright-cli --session flyhood-09-regression close
playwright-cli --session flyhood-09-soak open 'http://127.0.0.1:4198/?measure=1&soakMinutes=25' --browser chrome --headed
playwright-cli --session flyhood-09-soak run-code --filename tools/browser/phase-09a-soak.js
playwright-cli --session flyhood-09-soak eval '() => ({ finished: flyhoodSoak.finished, seconds: flyhoodFlight().seconds })'
playwright-cli --session flyhood-09-soak run-code --filename tools/browser/phase-09a-soak-finish.js
```

连续飞行脚本通过现有键盘输入路径绕飞。回放期间由生产代码处理模拟、音效、地图装卸和渲染。连续飞行启动脚本返回初始采样后，页面继续飞行。运行收尾脚本前先确认达到验证时长，收尾时检查复位后的瓦片和 GPU 对象数量。最终证据记录 `finished: true`、约 1,500 秒的墙钟和模拟钟，以及零错误、零外部请求。该测量记录的是当前浏览器的 JS 堆估计与渲染资源对象计数，显卡字节占用仍待有可用工具时测量。

## 验证结果

- **基线复跑通过** Apple M3、Chrome 159、1080p、DPR 1。三种玩法、四项挑战、退出及重试、存档、旧入口与出生瓦片 503 恢复通过。首飞页面传输合计 706,985 B，典型场景 P50 16.7 ms、P95 17.0–17.2 ms，请求均同源。 [基线回放](evidence/09a/mac-baseline.json)
- **已修复并复验** WebGL 丢失时，修复前在 0.5 秒内由第 11 步推进至第 41 步。修复后在第 92 步停止，画面恢复后仍停在第 92 步，确认继续才推进。保留驾驶舱视角，清除滚转输入。另验证失焦清油门键、1×/5×/10× 与重置。 [复现](evidence/09a/graphics-before.json) · [复验](evidence/09a/graphics-recovery.json) · [中断提示](evidence/09a/graphics-lost.jpg)
- **静态检查通过** 37 项 TypeScript 测试、15 项 Python 测试、类型检查与生产构建通过。上海包 34,397,684 B，静态产物 2,588 个文件、35,956,018 B。最大文件为 627,679 B 的共享三维代码，构建仍提示超过工具默认 500 kB 阈值。生产实测首飞与包体低于当前项目预算。
- **修复版回放通过** Apple M3、无头 Chrome 159、1080p、DPR 1。复跑三种玩法和两场四项挑战，评分与基线一致。首飞 655,475 B，P95 16.7–16.8 ms。运行时请求同源，回放无异常。 [修复版回放](evidence/09a/mac-regression.json)
- **视角和声音回放通过** 复跑左右拖动方向、两种视角约 3 秒后回中、舱底遮挡、地面刹车高亮、静音及接地声音。 [体验回放](evidence/09a/mac-experience.json)
- **连续飞行通过** Apple M3、前台 Chrome 159、1920 × 1080、DPR 1。在 1× 下沿黄浦江向西，经过虹桥周边后向南并横穿市区南部，飞行 51.7 km。因负责人调整时长，在 25 分 04 秒墙钟、25 分 03 秒模拟钟时主动结束。90,217 帧的 P50/P95 为 16.7/17.7 ms，最长 33.4 ms，无超过 50 ms 的帧，零浏览器异常、零外部请求。 [连续飞行原始记录](evidence/09a/mac-soak.json)
- **资源回收通过** 连续飞行最多同时加载 41 块瓦片，累计加载 378、释放 341。几何计数峰值 431，结束为 249。重置到黄浦江后保留 34 块瓦片、215 个几何、4 个纹理，地表恢复就绪，模拟回到第 0 步，累计加载 412、释放 378。结束及重置后显式 GC 的 JS 堆分别约 12.8 和 13.4 MiB，对应两个不同场景。航段未飞回同一检查点，回收判断使用瓦片计数、沿程样本及重置前后的资源。 [地图、渲染与堆采样](evidence/09a/mac-soak.json)
- **验收交接** 已完成约定的 Mac 回归和截图检查，手感与画面待项目负责人复飞确认。负责人确认当前没有 Windows 设备，Windows Chromium 实机记为待验证。正式外部部署和朋友网络访问属于 09B。
