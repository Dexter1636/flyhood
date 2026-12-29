# 当前进度

**Phase 00 至 09A 已由项目负责人验收。Phase 09B 本地发布准备完成，等待负责人推送、上线和确认线上验收。**

- V1.0 包含黄浦江自由飞行、虹桥与浦东的四项起降挑战、双视角小地图、本机设置和成绩。09A 已验证约 25 分钟 Mac 连续飞行及 WebGL 画面中断恢复。 [玩法范围](phases/08-gameplay.md) · [09A 验收](phases/09a-quality.md)
- 09B 补齐站内数据告知与许可。独立目录生产构建、包体核验及 Mac Chrome 玩法回放通过。Pages Free 配置按 GitHub 集成记录。 [发布交接](phases/09b-release.md) · [本地证据](phases/evidence/09b/local-release.json)
- 09B 发布前补上可暂停的全屏飞行地图和地区、地标标注，修正第三人称拖动与倍速按键响应，支持在地面和近地选档，并接入滑行建筑碰撞。负责人可在发布前按回放步骤体验。 [本批修复与复验](phases/09b-release.md#发布前飞行修复)
- 发布前扩充虹桥、浦东周边高架和互通匝道，恢复前滩及市区多座塔楼的高度，补上方向键操控。待负责人试飞。 [场景与操控复验](phases/09b-release.md#机场周边前滩与方向键)
- 发布前补齐黄浦江外环内及外环线上的四座公路大桥。新增卢浦双钢拱和徐浦斜拉双塔，两桥可选独立观景机位，四座桥都可设为飞行导航目的地。待负责人试飞。 [桥梁核对与复跑](phases/09b-release.md#黄浦江跨江大桥)
- 发布前修复两场陆侧高架穿入航站楼及停车楼的问题，整理立交层级、虹桥站股道上方支撑及浦东磁浮接驳。四个新增观景机位可复看。待负责人试飞。 [来源与复验](phases/09b-release.md#两场陆侧路网与接驳)
- 主菜单随首屏检查地图连接，用信号格和起飞区提示推荐下载。有完整本机地图时可直接进入。Mac Chrome 已验证超时放行、缓存旁路和断网跨瓦片飞行。朋友实际网络及 Pages 线上回归待发布后核对。 [首页复验](phases/09b-release.md#首页与网络质量) · [本地地图与复验](phases/09b-release.md#本地地图与弱网飞行)
- GitHub Release 离线游玩包已生成 Apple Silicon、Intel Mac 和 Windows x64 的 ZIP。Apple Silicon 上从解压包启动，拦截对外请求后通过首飞、跨瓦片、全屏地图及两场四项挑战。Intel Mac、Windows 实机与 GitHub 下载后的系统提示待验。 [离线包构建和验证](phases/09b-release.md#github-release-离线游玩包)
- 正式 Pages 构建、上线链接及朋友实际网络的首次飞行待负责人操作后验证。Windows Chromium 实机待有设备时补验。公开地图具体适用要求及浦东 15/33 的开放状态仍待核实。 [地理素材记录](ASSETS.md#本地验证与公开交付) · [浦东范围](phases/07b-pudong.md)
- 恢复工作先核对 `git status`，阅读 [协作规范](../AGENTS.md) 和 [09B 发布交接](phases/09b-release.md)，用提交号和线上证据更新本页。API 预算默认 12 美元，实时费用不可见。
