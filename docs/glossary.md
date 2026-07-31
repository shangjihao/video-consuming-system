# 术语表

> 状态：已确认  
> 日期：2026-07-30

| 术语 | 英文/代码名 | 明确定义 |
| --- | --- | --- |
| 创作者 | Creator | Bilibili UP 主或 YouTube 频道主体 |
| 已收藏创作者 | TrackedCreator | 用户加入插件内部管理范围的创作者；与平台原生订阅无关 |
| 收藏 | Subscribe | 将 UP 主加入插件并执行首次目录同步 |
| 归档 | Archive | 从默认管理列表隐藏 UP 主，同时保留其视频、状态和偏好 |
| 恢复 | Restore | 将归档 UP 主重新变为活跃收藏 |
| 视频目录 | Creator Catalog | 插件已经记录的某位 UP 主普通投稿集合 |
| 普通视频 | Regular Video | Bilibili“投稿 → 视频”或 YouTube Videos 标签中的公开视频 |
| 首次同步 | Initial Sync | 收藏 UP 主时完整翻页获取其普通投稿目录 |
| 手动同步 | Manual Sync | 用户主动触发的目录刷新；不会在后台自动运行 |
| 就地加入 | Add Current Video | 在播放页把尚未同步的当前视频单独加入目录，不扫描其他投稿 |
| 视频消费状态 | VideoStatus | 视频当前唯一的人工处理状态 |
| 未标记 | `unmarked` | 尚未决定是否观看，不计入已处理 |
| 想看 | `wanted` | 已决定以后观看，计入已处理 |
| 在看 | `watching` | 已开始但尚未完成，计入已处理 |
| 看过 | `watched` | 用户认为已经消费完成，计入已处理 |
| 不想看 | `skipped` | 用户决定跳过，计入已处理 |
| 已处理 | Processed | 已经具有任意人工状态、状态不为“未标记”的视频 |
| 已处理比例 | Completion Rate | 已处理视频数除以已记录视频总数 |
| 观看完成比例 | Watched Rate | 看过视频数除以“想看 + 看过”视频数 |
| 已完成 UP 主 | Completed Creator | 至少有一个已记录视频，且完成度为 100% 的 UP 主 |
| 直接状态按钮 | Direct Status Action | 视频下方的“想看 / 不想看 / 看过”按钮；再次点击当前按钮恢复为未标记 |
| 完整状态筛选 | Full-catalog Status Filter | 基于本地完整目录重组筛选结果，不局限于 Bilibili 原始当前页 |
| 管理中心 | Dashboard | 独立扩展页面，用于查看、搜索、排序和归档 UP 主 |
| 工具栏弹窗 | Popup | 点击扩展图标出现的轻量界面，用于识别、收藏、同步和查看简要进度 |
| 覆盖导入 | Replace Import | 用户二次确认后，用备份内容完整替换当前本地业务数据 |
| 平台防腐层 | Anti-corruption Layer | 将 Bilibili 页面和接口变化隔离在领域模型之外的适配边界 |
