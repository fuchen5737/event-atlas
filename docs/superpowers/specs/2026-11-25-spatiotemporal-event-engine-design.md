# 时空事件叙事引擎（Event Atlas）设计

- 状态：Draft，待用户评审
- 日期：2026-11-25
- 范围：第一版可嵌入 JS 引擎
- 代码许可：Apache-2.0
- 示例数据许可：与代码分离，逐数据集标注

## 1. 结论

做一个不绑定战争题材的开源引擎：输入带时间、地点、事件、路线和区域状态的数据，输出可在网页中嵌入、播放和探索的时空叙事。战争、疫情、迁徙、灾害共用同一套核心模型；题材差异通过数据与图层配置表达。

第一版不换掉现有 `war-map`，而是把它作为第一个真实数据集和设计参照。引擎先独立成包，现有页面后续再迁移。

已否决的第一版形态：

- 纯视频生成器：只出 MP4，失去网页交互和嵌入价值。
- 可视化编辑器：没有稳定数据模型前做编辑器，会把 schema 锁死在 UI 里。
- 三维地球优先：渲染复杂度和数据成本高，不能先解决核心问题。

## 2. 目标

### 2.1 产品目标

- 数据进、地图出：只要提供符合 schema 的数据，就能生成时间轴、播放、镜头和基础交互。
- 同一份数据既能手动探索，也能自动成片。
- 完全离线运行，不依赖在线瓦片、商业密钥或远程服务。
- 可嵌入任意网页，不要求 React、Vue 或构建框架。
- 代码许可清楚，示例数据许可单独说明。

### 2.2 第一版必须做到

1. 点事件：在时间轴上出现、消失或改变状态。
2. 路线：按时间逐步画出移动、扩散、进攻或撤离路径。
3. 区域状态：某个区域的归属、等级或数值随时间变化。
4. 时间轴叙事：没有手写剧本时自动分镜；有剧本时可覆盖镜头、字幕和停留时长。
5. 镜头：按叙事节拍移动和缩放，过渡有明确终点。
6. 来源：事件与媒体可挂来源，界面可追溯。
7. 离线：断网后除用户自己的数据与资产外，不发起请求。

### 2.3 第一版不做

- 可视化编辑器、拖拽时间轴、在线发布。
- MP4/视频导出 CLI。
- 服务端、账号、协作、评论。
- 地理编码、地址搜索、数据抓取。
- 三维地球、实时数据流、商业地图瓦片管线。
- 插件市场。

## 3. 用户与场景

- 开发者：在新闻、教育、博物馆或研究页面嵌入一张可播放的事件地图。
- 研究者：把 CSV/GeoJSON 转成可追溯的时间叙事，验证某一时刻发生了什么。
- 内容创作者：用自动分镜快速得到可录屏或后续出片的时间轴版本。
- 开源贡献者：为自己的题材新增图层类型或数据适配器，而不改核心。

## 4. 核心设计

### 4.1 两个时间

- `projectTime`：数据中的历史时间，统一解析为 UTC 毫秒。第一版支持 ISO 8601 的公元 0001—9999 年，不支持公元前。
- `presentationTime`：播放器上的秒数，从 0 开始。

叙事计划把 `presentationTime` 映射到 `projectTime`。地图状态只依赖 `projectTime`，因此网页播放、拖动时间轴和未来离线出片能得到同一帧。

### 4.2 确定性

- `stateAt(project, projectTime)` 是纯函数，不读取系统时钟、不生成随机数、不依赖网络。
- 所有视觉抖动、星点、纹理等如需随机，使用以事件 id 为种子的确定性哈希。
- 同一数据、同一时间、同一视口、同一 DPR，输出同一帧。
- 镜头动画只影响呈现过程，不影响最终时间点的地图状态。
- `prefers-reduced-motion` 下镜头直接到终点，但最终状态不变。

### 4.3 自动叙事

没有 `story.scenes` 时，`buildNarrative()` 从状态变化生成镜头：

1. 收集事件发生、路线节点、区域状态变化的时间点。
2. 相邻时间点间隔小于 `gapMs` 时合并为一个节拍。
3. 每个节拍的最大镜头数由 `maxScenes` 限制，超出时优先保留事件数量多、空间范围大的节拍。
4. 每节镜头框住该节全部变化点的外接矩形，并留安全边距。
5. 停留时长按该节变化数量计算，夹在 `minSceneSeconds` 与 `maxSceneSeconds` 之间。
6. 镜头之间使用固定时长过渡，过渡结束必须精确到达目标。

有 `story.scenes` 时，手写镜头优先；自动节拍只用于补齐未覆盖的时间段。两种模式都产出同一个 `NarrativePlan`。

### 4.4 四类图层

- 点事件：位置、时间、类型、主体、规模、媒体、来源。
- 路线：一组带时间的坐标点；渲染时按当前时间截断，支持线、箭头、扩散三种语义。
- 区域状态：区域引用加时间序列，支持分类值（控制方、风险等级）和数值（感染率、强度）。
- 叙事覆盖层：镜头、字幕、章节标题、媒体卡；不直接属于地图图层。

## 5. 数据模型

第一版使用 JSON，提供 TypeScript 类型与 JSON Schema。所有对象都有稳定 `id`，跨文件引用用 `id`。

```ts
type Geometry = { type: string; coordinates: unknown };

interface AtlasProject {
  id: string;
  version: 1;
  title: string;
  summary?: string;
  time: { start: string; end: string };
  map: {
    bbox: [number, number, number, number];
    projection: "equirectangular" | "mercator" | "albers";
    projectionParams?: Record<string, number>;
    basemap: BasemapRef;
  };
  entities: Entity[];
  places: Place[];
  events: AtlasEvent[];
  routes: Route[];
  regions: RegionSeries[];
  layers: Layer[];
  story?: Story;
  sources: Source[];
  extensions?: Record<string, unknown>;
}

interface Entity {
  id: string;
  name: string;
  kind: string;
  color?: string;
  description?: string;
  extensions?: Record<string, unknown>;
}

interface Place {
  id: string;
  name: string;
  coords?: [number, number];
  geometry?: Geometry;
  parentId?: string;
  extensions?: Record<string, unknown>;
}

interface AtlasEvent {
  id: string;
  time: string;
  endTime?: string;
  placeId?: string;
  geometry?: Geometry;
  type: string;
  title: string;
  summary?: string;
  entityIds?: string[];
  magnitude?: number;
  media?: MediaRef[];
  sourceIds?: string[];
  tags?: string[];
  extensions?: Record<string, unknown>;
}

interface Route {
  id: string;
  entityId?: string;
  mode: "line" | "arrow" | "flow";
  points: Array<{ time: string; coords: [number, number] }>;
  style?: LayerStyle;
  sourceIds?: string[];
  extensions?: Record<string, unknown>;
}

interface RegionSeries {
  id: string;
  placeId?: string;
  geometry?: Geometry;
  scale: { type: "categorical" | "sequential"; stops: Array<{ value: string | number; color: string }> };
  states: Array<{ time: string; value: string | number; entityId?: string; label?: string }>;
  sourceIds?: string[];
  extensions?: Record<string, unknown>;
}

interface Layer {
  id: string;
  kind: "points" | "routes" | "regions";
  from: "events" | "routes" | "regions";
  filter?: { types?: string[]; entityIds?: string[]; tags?: string[] };
  style?: LayerStyle;
  visible?: boolean;
}

interface Story {
  auto?: {
    gapMs?: number;
    maxScenes?: number;
    minSceneSeconds?: number;
    maxSceneSeconds?: number;
  };
  scenes?: Array<{
    id: string;
    from: string;
    to: string;
    title?: string;
    subtitle?: string;
    caption?: string;
    layers?: string[];
    camera?: { bbox?: [number, number, number, number]; center?: [number, number]; zoom?: number };
    durationSeconds?: number;
  }>;
}

interface Source {
  id: string;
  title: string;
  url?: string;
  author?: string;
  license?: string;
  accessedAt?: string;
}

interface MediaRef {
  type: "image" | "video";
  src: string;
  alt?: string;
  credit?: string;
  sourceId?: string;
}

interface BasemapRef {
  kind: "geojson" | "raster";
  src: string;
  attribution?: string;
  bbox?: [number, number, number, number];
}

interface LayerStyle {
  color?: string;
  opacity?: number;
  width?: number;
  dash?: number[];
  size?: number;
  label?: "none" | "always" | "auto";
}

interface FrameState {
  presentationTime: number;
  projectTime: number;
  scene: NarrativeScene | null;
  events: AtlasEvent[];
  routes: Array<{ route: Route; progress: number }>;
  regions: RegionSeries[];
}

interface NarrativeScene {
  id: string;
  start: number;
  end: number;
  projectFrom: number;
  projectTo: number;
  camera: { bbox: [number, number, number, number] };
  layerIds: string[];
}

interface NarrativePlan {
  duration: number;
  scenes: NarrativeScene[];
}

interface AtlasHost {
  seekProject(time: string | number): void;
  play(): void;
  pause(): void;
  on(event: string, handler: (payload: unknown) => void): () => void;
}
```

`MediaRef` 与 `BasemapRef` 只允许本地相对路径或用户传入的对象；第一版不支持远程自动抓取。Basemap 支持本地 GeoJSON 多边形或带 bbox 的本地栅格。

`extensions` 用于题材扩展。核心只读取自己认识的字段；扩展字段不能改变时间、地点和层级语义。

## 6. 引擎 API

```ts
const project = await loadProject("./data/war.json");

const atlas = createAtlas(container, {
  project,
  mode: "explore" | "story",
  theme,
  reduceMotion,
  controls: true,
  assets,
});

await atlas.ready;

atlas.play();
atlas.pause();
atlas.seek(seconds);            // presentation time
atlas.seekProject("1937-08-13");
atlas.setMode("explore");
atlas.setLayers(["points-main", "routes-main"]); // project.layers 中的 id
atlas.on("scenechange", handler);
atlas.on("timechange", handler);
atlas.on("select", handler);
atlas.destroy();
```

约束：

- `createAtlas` 不依赖全局 `window` 以外的框架；服务端渲染环境调用返回错误，而不是崩溃。
- `theme` 与 CSS 变量控制颜色、字体、密度；不要求用户改源码。
- 控件可关：`controls: false` 时只输出画布，由宿主页面驱动。
- 事件只传数据，不传 DOM。
- 所有文本以 `textContent` 或 Canvas `fillText` 绘制，不拼 HTML。

## 7. 渲染架构

包结构：

```text
packages/
  core/               纯 TS：时间、状态、叙事、相机、事件总线
  schema/             JSON Schema、类型、校验器
  adapter-canvas/     Canvas 2D 渲染器、组件、控件、响应式布局
  examples-war/       战争示例数据
  examples-pandemic/  疫情示例数据
docs/
```

适配器接口：

```ts
interface AtlasAdapter {
  mount(container: HTMLElement, host: AtlasHost): Promise<void>;
  render(frame: FrameState): void;
  resize(size: { width: number; height: number; dpr: number }): void;
  destroy(): void;
}
```

Canvas 适配器组件：

- `BasemapLayer`：本地底图，支持等距圆柱、墨卡托、Albers。
- `RegionLayer`：区域分色、斜纹、透明度、图例。
- `RouteLayer`：按时间截断路线，箭头与扩散语义。
- `PointLayer`：事件点、规模、聚集与避让。
- `LabelLayer`：地点和事件标签，避让规则。
- `NarrativeOverlay`：章节、字幕、年份、来源。
- `MediaCard`：本地图片/视频，带署名。
- `Controls`：播放、拖动、模式切换、键盘。

性能约束：

- 静态底图与路径按视口缓存，镜头静止时不重算。
- 冻结时的画布不重绘。
- DPR 上限 2；阴影只允许在单条复杂路径上使用一次。
- 第一版预算：10,000 个事件、1,000 个路线点、30 个区域序列，桌面中端设备每帧 JS 绘制小于 8ms；不以固定 60fps 作为所有设备承诺。
- 低端设备允许自动降到 30fps 或减少标签，但状态与叙事不变。

## 8. 离线与资源

- 运行时不请求外部服务。
- 字体、图标、底图、示例照片全部本地。
- 外部 URL 只作为来源链接展示，不自动加载。
- 断网测试必须通过。
- 大型数据建议拆分 JSON 分片；第一版提供 `loadProject(url)`，但不做流式增量。

## 9. 可访问性

- 所有控件可键盘操作，焦点可见。
- 提供文字版事件列表，屏幕阅读器可读。
- 播放状态、当前章节、当前时间通过 ARIA 更新。
- `prefers-reduced-motion` 关闭镜头动画，不关闭内容。
- 颜色不是唯一编码：点形状、线型、标签同时表达类别。

## 10. 许可与数据治理

- 代码：Apache-2.0，附 NOTICE，接受 DCO 贡献，不要求 CLA。
- 示例数据：每个数据集单独 LICENSE；推荐 CC BY 4.0，允许商用但必须署名。
- 第三方底图、照片、字体：逐项记录来源、作者、许可和访问日期。
- 不把 GPL/禁止再分发的地图数据打进核心包或默认示例。
- README 明确区分「引擎代码许可」和「示例数据许可」，避免下游误用。

## 11. 第一版验收

必须同时满足：

1. 用战争数据与疫情数据各跑通一次，同一套 API、同一套状态引擎。
2. 断网状态下可完整播放。
3. 同一时间点连续 seek 两次，截图一致。
4. 自动叙事在没有手写剧本时生成可播放章节；手写剧本能覆盖镜头与字幕。
5. 点事件、路线、区域状态三类图层同时开启时仍满足性能预算。
6. 键盘可完成播放、暂停、前后跳转、切换模式。
7. 文字版事件列表可读。
8. 公开 API、schema、快速开始、数据许可说明齐全。
9. 示例数据中的每个事件都能追溯到来源，或明确标注「编辑判断」。
10. CI 跑类型检查、单元测试、浏览器端到端测试和离线检查。

## 12. 风险

- schema 过度通用会让作者难写：核心固定四类，扩展字段只做增量，不做任意脚本。
- 自动叙事可能不好看：手写 story 永远优先，自动只负责可用。
- 历史/疫情数据许可复杂：默认示例只放许可清楚的数据，来源清单随数据发布。
- 通用投影与底图会拖慢第一版：第一版只支持三种投影与本地底图，不接瓦片服务。
- 跨框架 API 容易膨胀：第一版只暴露挂载、播放、跳转、图层、事件、销毁。

## 13. 第一版默认决定

- 仓库与包工作名使用 `event-atlas`；发布前可重命名，不改变包边界。
- 战争示例从现有 `war-map` 抽取 8–12 个镜头的最小数据集；对外发布前逐项完成底图、照片和字体许可审计，未通过的项目不进入公开示例。
- 疫情示例使用明确标注为演示数据的合成数据集，随仓库以 CC0 发布；它只验证 schema 和渲染，不表达真实疫情结论。
- 第一版附带一个最小静态站点示例，展示挂载、数据加载、播放和来源列表；不建完整文档站。

这些默认决定不影响核心架构，若要改变，只需替换示例数据或仓库名。
