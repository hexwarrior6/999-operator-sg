# Event Engine

独立的 TypeScript 接警调度模拟。默认目录包含六类虚构事件和六类车辆。默认排程在 0、28、57 秒接入三通电话。引擎实例持有自己的游戏时钟、随机序列和状态，无需浏览器、网络或 AI 服务。

样例坐标已用地图的 `positionAt()` 转换为共享 `Position`，因此引擎可独立运行。地图渲染时使用 `mapCoordinate()` 转回经纬度。

## 运行测试

从仓库根目录运行。使用项目已有的 TypeScript 和 Node.js 22+ 自带的测试运行器。

```sh
sh src/game/engine/test.sh
npm run typecheck
```

## 调度台接入

`createEventEngine(options)` 构造后立即处于运行状态，并处理时间为 0 的来电。宿主持有完整引擎，用 `engine.operator` 处理调度台的命令与查询。新班次创建新实例。

```ts
import { createEventEngine } from './src/game/engine';

const engine = createEventEngine({ seed: 42, shiftDurationMs: 150_000 });
const operator = engine.operator;
const [incident] = operator.getWorldSnapshot().incidents;

const answered = operator.updateIncident(incident.id, { type: 'answer' });
if (answered.ok) {
  for (const { factId } of answered.value.availableQuestions) {
    operator.updateIncident(incident.id, { type: 'reveal_fact', factId });
  }
  operator.createDispatch(incident.id, 'F-06');
  operator.createDispatch(incident.id, 'M-03');
}

const update = operator.advanceSimulation(1000);
if (update.ok) {
  // Publish update.value to the dispatch console.
}
```

命令返回 `{ ok: true, value }` 或 `{ ok: false, error: { code, message } }`。每次成功命令后可重新查询 `getWorldSnapshot()`，tick 则直接返回新快照。快照与查询结果可序列化，调用方对其修改不会影响引擎。引擎固有命令是同步的。网络接入时，由宿主验证输入形状并按收到的顺序执行命令。

| 调度台旧字段或行为 | 新引擎接入方式 |
| --- | --- |
| `shift.time`（秒） | `snapshot.timeMs / 1000` |
| `shift.phase` | `snapshot.phase`。由调度台自行维护开班前的 `ready` |
| 来电列表与接听 | `snapshot.incidents`，用 `incident.call` 显示排队、接听、挂起和结束 |
| `scenario.questions` 与 ask 动作 | 当前事件的 `availableQuestions` 提供问题和 `factId`，以 `updateIncident(id, { type: 'reveal_fact', factId })` 获取信息。答案在 `knowledge.facts` |
| `incident.answered` 与 `incident.located` | 使用 `knowledge.opening !== undefined` 与 `knowledge.location !== undefined` |
| 事件地图标记 | 使用公开的 `incident.knowledge.location?.position`。引擎复用 `src/game/types.ts` 的 `Position`，继续调用 `src/game/geography.ts` 的 `mapCoordinate(position)` |
| 车辆标记与路线 | 用 `unit.position` 渲染标记。`en_route` 时用 `[unit.position, unit.destination]` 画线，`etaMs` 是剩余游戏毫秒 |
| 车辆样式 | `police`、`fire`、`ambulance` 保持原标识。迁移期可用 `traffic_police → police`、`red_rhino → fire`、`rescue → fire` 映射旧样式，显示名称和派车命令仍使用实际类型和 ID |
| 派车、召回与结算 | `createDispatch(incidentId, unitId)`、`cancelDispatch(unitId, incidentId)`、`calculateIncidentScore(id)` 和 `calculateSessionScore()` |

事件状态新增 `incoming`、`call_in_progress` 和 `information_gathering`。旧面板如需保留 `reported` 和 `located` 样式，可按 `knowledge.location` 为这三个状态选择旧样式。可见信息由 `knowledge` 控制。真实事件名称、严重度、优先级、所需资源与截止时间均保留在引擎内部。调度台可显示从 `createdAtMs` 起经过的时间，以及已接听来电的开场白和后续信息。

## 宿主与 AI 调用

- 宿主通过 `createIncident(scenarioId)` 生成预设事件，省略 ID 时从 Scenario 目录按 seed 抽样。有放回抽样，显式选择不消耗随机序列。传入 `schedule: [{ atMs, scenarioId? }]` 可预排来电，同一时刻按传入顺序生成。传入自定义 `scenarios` 时默认排程为空。默认目录和车辆见 `scenarios.ts`。
- 宿主用 `createCallerSession(id)` 取得只绑定该事件的接口。来电激活时，`getKnowledge()` 可读人物设定、开场白、来电者已知事实和可用的报告地点。适配器提交候选 `factId` 给 `revealFact`，引擎核对当前通话状态和事实归属。
- Scenario 分别定义真实位置和来电报告位置。只有指定事实被披露时，报告位置才进入调度台快照。如果来电者只知道大致区域，可写入事实文本并省略可派车的 `locationReport`。报告错误坐标时，车辆会前往报告坐标，事件仍需满足真实位置的处置条件。
- 要对浏览器玩家隐藏 Scenario 真相，宿主应在服务端持有引擎，通过传输层只发送调度台快照和已验证命令的结果。向 AI 发送 `CallerSession.getKnowledge()` 的结果。不要把 Scenario 目录或完整引擎实例作为客户端数据或模型上下文。

## 模拟规则与评分

- 通话状态与事件状态并行。接听另一通电话会挂起当前通话。报告地点确认后才允许派车。派车后车辆以预设速度沿局部坐标直线行驶，`on_scene` 代表抵达派车目的地。
- 事件需要在真实坐标部署足量的对应类型车辆，并保持覆盖直到处置结束。召回可发生在途中或抵达后，撤走关键资源将重置处置进度。取消任务或结案后，车辆从当前位置直接恢复可调度。
- `advanceSimulation(deltaMs)` 接受非负整数毫秒，按速率换算为游戏时间。支持 0.25×、0.5×、1×、2×、4×。暂停时不推进或积累时间。可设班次上限或显式调用 `finishShift()`，班次结束时所有未结事件被判失败，尚未触发的排程不计分。
- 处置完成与事件截止同一时刻算成功。截止时刚集齐车辆、仍需处置的事件算失败。班次结束前会先处理该时刻的既有事件和车辆边界。相同 seed、配置和命令时间可复现整班结果。
- `scoreWeights` 可覆盖各项权重，总和需为 100。默认响应时效 25、类型与数量匹配 20、信息收集 15、资源使用 10、解决结果 25、接听覆盖 5。响应时效基于首次在真实坐标集齐所需车辆的耗时。匹配率看结案时仍派驻的正确车辆数量，资源使用将该数量与总派车次数比较。信息收集基于已披露的必要事实，未接听事件计入 `unhandled`。
- 单事件在结案时冻结分数。班次分数为已结事件的平均分，并报告解决、失败、待处理和未接听计数。班次结束时，漏接事件的零分会计入平均值。
