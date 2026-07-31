# 创作者视频消费助手

一个本地优先的 Chrome Manifest V3 扩展，用于收藏 Bilibili UP 主和 YouTube
频道、同步视频目录，并手动管理每个视频的消费状态。

产品和领域决策见 [docs/README.md](docs/README.md)。

## 当前开发状态

首个纵向切片已经包含：

- UP 主主页识别、收藏和手动同步；
- YouTube 频道 Videos 页可见滚动同步；
- IndexedDB 数据模型；
- 五种互斥视频状态和完成度计算；
- 原生投稿页“想看 / 不想看 / 看过”直接按钮和完整目录筛选；
- 视频播放页轻量状态控件和新视频就地加入；
- 管理中心、归档恢复、搜索与排序；
- JSON 完整导出和覆盖导入。

当前 Bilibili 适配器使用公开投稿分页接口。Bilibili 可能触发限流或调整接口，适配层已独立放在 `src/background/bilibili.js`，便于后续替换为 WBI 签名接口。

## 本地验证

要求 Node.js 18 或更高版本，不需要安装依赖。

```bash
npm test
npm run check
```

## 在 Chrome 中加载

1. 打开 `chrome://extensions`。
2. 开启“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本仓库根目录。
5. 打开 Bilibili UP 主投稿页或 YouTube 频道 Videos 页，点击扩展图标。

修改扩展文件后，在扩展管理页点击“重新加载”。内容脚本修改后还需要刷新对应的平台页面。

## 目录结构

```text
manifest.json
src/
  background/   IndexedDB、同步适配器和消息服务
  content/      Bilibili 与 YouTube 页面识别、采集和增强
  dashboard/    独立管理中心
  popup/        工具栏弹窗
  shared/       领域状态和完成度计算
test/           纯领域测试
docs/           产品、领域模型、术语表和 ADR
```
