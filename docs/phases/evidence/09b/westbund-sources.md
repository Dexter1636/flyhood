# 西岸片区

## 对照资料

| 资料 | 核对内容 |
| --- | --- |
| 上海市政府 2026 年 11 月 13 日报道，图中活动举行于 11 月 10–15 日 | 实拍确认西岸漩心、西岸艺术中心和梦中心为同期实际使用的场馆。现场图主要覆盖展厅与公共装置，永久建筑外形另用项目资料与影像核对。 [西岸艺术与设计周](https://www.shanghai.gov.cn/nw17239/20261113/e80e326ba6da46429e070dbc1c575b74.html) |
| 上海市政府 2026 年 1 月报道，活动从 2025 年 12 月 31 日深夜跨到 2026 年元旦 | 船坞钢结构顶、筒仓、步行主街及滨水活动区。现场图片逐张拍摄时刻未公开。 [西岸梦中心跨年活动](https://www.shanghai.gov.cn/nw15343/20260104/4897fd5b9217470a991d846aa4651106.html) |
| 2026 年 2 月 16 日新闻转载所附沿江斜航拍、2025 年 2 月 27 日上海市文旅局所附大剧院照片 | 对照梦中心低层街廓、穹顶、大剧院、滨水岸线和后方高楼的相对高低。大剧院从街侧呈斜升外壳，从临江侧呈连续浅色条带和贯通的玻璃层。航拍与建筑照片未标注明确拍摄日。 [造梦西岸](https://www.163.com/dy/article/KLTIGAJB055040N3.html) · [西岸大剧院](https://whlyj.sh.gov.cn/gqfc/20250227/da484cff89434070b412635a05b924b5.html) |
| 2026 年 6 月 14 日发布的龙美术馆外景照片，原片拍摄日未标注 | 对照两层清水混凝土伞拱、深灰竖向立面、平顶院落、保留的装煤构件及底层柱廊。 [现场照片](https://www.sina.cn/news/detail/5309634053407184.html) · [设计访谈](https://www.sohu.com/a/206793879_188910) |
| 建筑事务所图纸、实拍和航拍 | 西岸美术馆用三个互相错位的展厅围绕双层中厅，核对回收玻璃墙、临江薄挑檐和玻璃入口。漩心采用缩进的玻璃主体、浅色波形露台和通顶楼梯，项目页列有文件名含 2023 年 9 月及 12 月日期的航拍。油罐艺术中心用旧航空油罐改造，核对罐体与绿坡连廊。 [西岸美术馆](https://davidchipperfield.com/projects/west-bund-museum) · [西岸漩心](https://heatherwick.com/project/west-bund-orbit/) · [油罐建筑及景观](https://www.landscape.cn/landscape/11142.html) |
| Esri World Imagery 正射卫星影像 | 目检南北两块正射影像以对照展厅屋面、油罐群、梦中心裙房、沿江步道及绿地。西岸美术馆采样点的元数据给出 Vantor Vivid Advanced、2025-04-07、0.34 m。 [南段](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.452%2C31.1603%2C121.4635%2C31.1725&bboxSR=4326&imageSR=3857&size=1280%2C1440&format=jpg&f=image) · [北段](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.4554%2C31.173%2C121.4631%2C31.1878&bboxSR=4326&imageSR=3857&size=1280%2C1440&format=jpg&f=image) · [采样点元数据](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify?geometry=121.459305%2C31.169553&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1&mapExtent=121.452%2C31.1603%2C121.4635%2C31.1725&imageDisplay=1200%2C1440%2C96&returnGeometry=false&f=json) |
| 2026-12-01 Geofabrik OSM 冻结快照 | 建筑足迹、道路中心线及桥隧标签。西岸美术馆用 way/745277168，龙美术馆用保留两个内院的 relation/9653742，西岸漩心用 way/1376876640。传媒港双塔原始楼高标签为 248 m 和 279 m，游戏沿用。 [冻结快照](https://download.geofabrik.de/asia/china/shanghai/shanghai-261201.osm.pbf) · [片区配置](../../../../tools/map/config/westbund-detail.json) |

## 场景与估算

- 从龙美术馆和西岸漩心向南，补上西岸艺术中心、西岸美术馆、油罐、穹顶、大剧院、梦中心和传媒港双塔。共 15 处足迹模型，四座有顶油罐沿用 OSM 足迹，第五座无顶罐的环墙在连廊足迹内按影像布置。
- 补绘 27 条路径的路面，包括沿江步道、龙腾大道两侧自行车道和场馆接驳步道。既有龙腾大道双向道路及跨河桥用原地图中心线。47 株沿江树按正射影像中的树冠位置布置，并按道路中心线与建筑足迹筛除重叠位置。
- 13 处低层场地基面参考现有 DEM 周边网格，按地形三角形校平。低层建筑标高、屋面分段、廊柱、开敞罐环、步道宽度与树冠尺寸为观景估算。连廊的近地碰撞按 1.87 m 的基座处理，开敞罐环为观景几何。卫星影像和现场照片用于人工比对，游戏加载项目生成的几何。
- 西岸美术馆用场馆足迹质心 `[-3979, 7312]` 作为地图目的地。独立机位与滨江回放从黄浦江上看向岸线。其他西岸模型供飞行观景。

## 核对结果

- 在冻结快照上独立提取片区，15 个模型的足迹及朝向锚点齐全，27 条路径均由构建提取器读出。13 个场地的局部地形校平通过重叠检查，47 株树的中心均位于 OSM 水面以外。模型工厂共生成 54,128 个三角形和 104 个材质批次，顶点坐标与法线均为有限数值。
