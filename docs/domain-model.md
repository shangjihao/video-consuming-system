# 领域模型

> 状态：已确认  
> 日期：2026-07-30

## 1. 领域边界

产品包含三个边界：

1. **目录采集**：从 Bilibili 或 YouTube 识别创作者并获取公开视频目录。
2. **视频消费管理**：保存视频的人工消费状态，计算 UP 主完成度。
3. **本地数据管理**：归档、偏好、导入和导出。

Bilibili、YouTube 的平台关注关系、实际播放进度和推荐系统均在领域边界之外。

## 2. 模型概览

```mermaid
classDiagram
    class TrackedCreator {
      +Platform platform
      +string platformCreatorId
      +string displayName
      +URL profileUrl
      +URL avatarUrl
      +TrackingStatus trackingStatus
      +datetime subscribedAt
      +datetime lastInteractedAt
      +datetime? lastSyncedAt
      +SortOrder preferredSortOrder
    }

    class Video {
      +Platform platform
      +string platformVideoId
      +string platformCreatorId
      +string title
      +URL watchUrl
      +URL coverUrl
      +datetime publishedAt
      +VideoStatus status
      +datetime discoveredAt
      +datetime statusUpdatedAt
    }

    class SyncRun {
      +UUID syncRunId
      +string platformCreatorId
      +datetime startedAt
      +datetime? finishedAt
      +SyncOutcome outcome
      +int discoveredCount
      +int addedCount
      +string? failureReason
    }

    TrackedCreator "1" --> "0..*" Video : owns catalog
    TrackedCreator "1" --> "0..*" SyncRun : has history
```

## 3. 实体

### 3.1 已收藏 UP 主（TrackedCreator）

表示用户在插件内收藏并准备系统性处理的一个 Bilibili 或 YouTube 创作者账号。

身份：

```text
(platform, platformCreatorId)
```

主要属性：

| 属性 | 含义 |
| --- | --- |
| `platform` | `bilibili` 或 `youtube` |
| `platformCreatorId` | 平台稳定创作者 ID；Bilibili 使用 mid，YouTube 优先使用 channel ID |
| `displayName` | 最近一次获取的展示名称 |
| `profileUrl` | UP 主主页 |
| `avatarUrl` | 最近一次获取的头像 |
| `trackingStatus` | `active` 或 `archived` |
| `subscribedAt` | 首次加入插件收藏的时间 |
| `lastInteractedAt` | 最近标记、同步或打开的时间 |
| `lastSyncedAt` | 最近一次成功完成目录同步的时间 |
| `preferredSortOrder` | 该 UP 主投稿页记忆的排序偏好 |

派生属性：

```text
totalCount = 该 UP 主所有已记录视频数
processedCount = status != unmarked 的视频数
completionRate = totalCount == 0 ? 0 : processedCount / totalCount
watchedCount = status == watched 的视频数
watchTargetCount = status ∈ {wanted, watched} 的视频数
watchedRate = watchTargetCount == 0 ? 0 : watchedCount / watchTargetCount
isCompleted = totalCount > 0 && processedCount == totalCount
```

### 3.2 视频（Video）

表示已加入本地目录的一个 Bilibili 或 YouTube 视频。

身份：

```text
(platform, platformVideoId)
```

主要属性：

| 属性 | 含义 |
| --- | --- |
| `platformCreatorId` | 视频所属 UP 主 |
| `title` | 最近一次获取的标题 |
| `watchUrl` | 播放页 URL |
| `coverUrl` | 封面 URL |
| `publishedAt` | 发布时间，用于最新/最早排序 |
| `status` | 唯一的视频消费状态 |
| `discoveredAt` | 首次同步或就地加入时间 |
| `statusUpdatedAt` | 最近一次人工修改状态的时间 |

视频删除、转私密或暂时无法获取时，不删除实体，也不引入特殊可用性状态。

### 3.3 同步运行（SyncRun）

表示一次用户主动触发的目录同步，用于表达进行状态、结果和错误，不负责决定视频消费状态。

一次同步可以：

- 更新 UP 主展示信息；
- 添加此前未知的视频；
- 更新已知视频的非消费型元数据；
- 保留未再次发现的旧视频；
- 保留所有已知视频的消费状态。

播放页“就地加入”只创建单个 Video，不创建完整目录同步的成功记录。

## 4. 值对象与枚举

### Platform

```text
bilibili
youtube
```

平台身份是创作者和视频主键的一部分。不同平台即使出现相同原始 ID，也不得共享记录。

### TrackingStatus

```text
active
archived
```

归档是可逆状态，不等价于删除。

### VideoStatus

```text
unmarked   未标记
wanted     想看
watching   在看
watched    看过
skipped    不想看
```

五个值互斥。状态只能由用户操作改变。

### SortOrder

```text
newest_first
oldest_first
```

默认值为 `newest_first`，按 UP 主分别保存。

### SyncOutcome

```text
running
succeeded
failed
cancelled
```

## 5. 状态转换

视频状态不是强制线性工作流。用户可以纠正决定，因此允许任意人工转换：

```mermaid
stateDiagram-v2
    [*] --> 未标记
    未标记 --> 想看
    未标记 --> 在看
    未标记 --> 看过
    未标记 --> 不想看
    想看 --> 未标记
    想看 --> 在看
    想看 --> 看过
    想看 --> 不想看
    在看 --> 未标记
    在看 --> 想看
    在看 --> 看过
    在看 --> 不想看
    看过 --> 未标记
    看过 --> 想看
    看过 --> 在看
    看过 --> 不想看
    不想看 --> 未标记
    不想看 --> 想看
    不想看 --> 在看
    不想看 --> 看过
```

投稿页直接提供“想看”“不想看”和“看过”三个单视频命令。再次点击当前状态按钮会执行
`SetVideoStatus(unmarked)`。领域层不提供批量状态命令。

## 6. 命令

| 命令 | 结果 |
| --- | --- |
| `SubscribeCreator` | 创建或恢复已收藏 UP 主，并启动首次同步 |
| `SyncCreatorCatalog` | 用户主动扫描完整公开普通投稿目录 |
| `AddCurrentVideo` | 从播放页将一个尚未同步的视频就地加入 |
| `SetVideoStatus` | 手动设置单个视频状态 |
| `ArchiveCreator` | 隐藏 UP 主但保留其全部数据 |
| `RestoreCreator` | 恢复归档 UP 主 |
| `ChangeCreatorSortOrder` | 保存该 UP 主的最新/最早排序偏好 |
| `ExportDatabase` | 导出完整业务数据 |
| `ReplaceDatabaseFromExport` | 二次确认后以导入内容完整覆盖本地数据 |

## 7. 查询

| 查询 | 用途 |
| --- | --- |
| `GetCurrentPageCreator` | 弹窗识别当前平台创作者 |
| `GetCreatorProgress` | 获取总数、已处理数和完成度 |
| `ListTrackedCreators` | 管理中心搜索、筛选和排序 |
| `ListCreatorVideosByStatus` | 从完整本地目录生成状态筛选结果 |
| `GetCurrentVideoStatus` | 播放页展示轻量状态控件 |
| `ListArchivedCreators` | 查看可恢复的归档记录 |

## 8. 领域不变量

1. 同一平台视频 ID 在本地只能对应一个 Video。
2. 一个 Video 必须属于一个 TrackedCreator。
3. 一个 Video 同时只能有一个 VideoStatus。
4. 平台标题、封面或 URL 变化不得重置消费状态。
5. 同步只能新增视频或更新平台元数据，不得覆盖消费状态。
6. 同步未返回旧视频时，不得据此删除或改变旧记录。
7. 所有消费状态变化必须来自显式用户操作。
8. 归档不得删除创作者、视频或状态。
9. 覆盖导入必须在用户确认后以单次原子替换完成，失败时保留原数据库。

## 9. 持久化建议

IndexedDB 至少包含以下对象仓库：

| Store | 主键 | 关键索引 |
| --- | --- | --- |
| `creators` | `[platform, platformCreatorId]` | `trackingStatus`, `lastInteractedAt`, `displayName` |
| `videos` | `[platform, platformVideoId]` | `[platform, platformCreatorId]`, `[platformCreatorId, status]`, `[platformCreatorId, publishedAt]` |
| `syncRuns` | `syncRunId` | `[platformCreatorId, startedAt]`, `outcome` |
| `meta` | `key` | 无 |

视频必须独立存储，不能把数千条视频嵌套在一个 UP 主记录中，否则单条状态更新会造成大对象重写。

## 10. 平台防腐层

领域层不直接依赖 Bilibili 或 YouTube DOM/接口字段。平台适配层负责转换：

```text
Bilibili / YouTube 页面与接口
        ↓
CreatorCandidate / VideoCandidate
        ↓
领域命令
        ↓
TrackedCreator / Video
```

需要隔离的适配能力：

- 识别当前创作者；
- 识别当前播放视频；
- 完整获取普通投稿分页；
- 将状态控件注入原生投稿页和播放页；
- 在启用筛选时渲染完整本地结果。
