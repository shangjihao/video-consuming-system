# 架构决策记录（ADR）

| ADR | 决策 | 状态 |
| --- | --- | --- |
| [0001](0001-bilibili-chrome-local-first.md) | 首发采用 Bilibili、Chrome MV3 和本地优先架构 | 已接受 |
| [0002](0002-manual-catalog-sync.md) | 视频目录采用首次完整同步、后续手动同步和播放页就地加入 | 已接受 |
| [0003](0003-single-video-status-and-progress.md) | 使用单一互斥视频状态及明确的完成度公式 | 部分被取代 |
| [0004](0004-native-page-integration.md) | 在原生投稿页和播放页增强，并由插件生成完整筛选结果 | 已接受 |
| [0005](0005-archive-and-replace-backup.md) | 取消收藏采用归档，备份导入采用完整覆盖 | 已接受 |
| [0006](0006-direct-status-actions.md) | 取消批量标记，改用视频下方的直接状态按钮 | 已接受 |
| [0007](0007-youtube-platform-support.md) | 增加 YouTube 平台及可见目录采集适配器 | 已接受 |
| [0008](0008-progress-and-watched-ratios.md) | 想看计入已处理，并增加观看完成比例 | 已接受 |

每份 ADR 包含背景、决策、备选方案、后果与状态。已接受 ADR 如需改变，应新增 ADR
取代原决策，而不是静默改写历史。
