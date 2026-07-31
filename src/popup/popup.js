import { calculateProgress, formatPercent } from "../shared/domain.js";

const $ = (selector) => document.querySelector(selector);
let context;
let trackedCreator;
let activeTab;

function send(message) {
  return chrome.runtime.sendMessage(message).then((response) => {
    if (!response?.ok) throw new Error(response?.error || "扩展请求失败");
    return response.data;
  });
}

async function getContext() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  activeTab = tab;
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTEXT" });
  } catch {
    return null;
  }
}

async function refreshCreator() {
  trackedCreator = await send({
    type: "GET_CREATOR",
    platformCreatorId: context.creator.platformCreatorId,
    platform: context.platform
  });
  $("#name").textContent = context.creator.displayName;
  $("#platform-label").textContent =
    context.platform === "youtube" ? "YOUTUBE" : "BILIBILI";
  $("#avatar").src = context.creator.avatarUrl;
  $("#avatar").hidden = !context.creator.avatarUrl;
  const button = $("#primary-action");
  if (!trackedCreator || trackedCreator.trackingStatus === "archived") {
    $("#progress").textContent =
      trackedCreator?.trackingStatus === "archived" ? "当前已归档" : "尚未收藏";
    button.textContent = "订阅并同步";
    $("#progress-bar").style.width = "0%";
  } else {
    const videos = await send({
      type: "LIST_VIDEOS",
      platformCreatorId: context.creator.platformCreatorId,
      platform: context.platform
    });
    const progress = calculateProgress(videos);
    $("#progress").textContent =
      `已处理 ${progress.processedCount}/${progress.totalCount} · ` +
      `${formatPercent(progress.completionRate)} ｜ ` +
      `看过 ${progress.watchedCount}/${progress.watchTargetCount} · ` +
      formatPercent(progress.watchedRate);
    $("#progress-bar").style.width = formatPercent(progress.completionRate);
    button.textContent = "手动同步";
  }
}

async function runPrimaryAction() {
  const button = $("#primary-action");
  button.disabled = true;
  $("#message").dataset.state = "";
  $("#message").textContent =
    context.platform === "youtube"
      ? "正在逐步读取频道 Videos 页面，请保持页面打开…"
      : trackedCreator
        ? "正在同步完整投稿目录…"
        : "正在收藏并同步…";
  try {
    let videos;
    if (context.platform === "youtube") {
      const collected = await chrome.tabs.sendMessage(activeTab.id, {
        type: "COLLECT_CREATOR_CATALOG"
      });
      if (!collected?.ok) {
        throw new Error(collected?.error || "YouTube 目录读取失败");
      }
      videos = collected.data.videos;
    }
    const result =
      trackedCreator?.trackingStatus === "active"
        ? await send({
            type: "SYNC_CREATOR",
            platformCreatorId: context.creator.platformCreatorId,
            platform: context.platform,
            videos
          })
        : await send({
            type: "SUBSCRIBE_CREATOR",
            creator: context.creator,
            videos
          });
    const sync = result.sync || result;
    $("#message").textContent =
      `同步完成：发现 ${sync.discoveredCount} 个，新增 ${sync.addedCount} 个。`;
    $("#message").dataset.state = "success";
    await refreshCreator();
    await chrome.tabs
      .sendMessage(activeTab.id, { type: "REFRESH_CREATOR_TRACKING" })
      .catch(() => {});
  } catch (error) {
    $("#message").textContent = `同步失败：${error.message}`;
    $("#message").dataset.state = "error";
  } finally {
    button.disabled = false;
  }
}

async function init() {
  $("#open-dashboard").addEventListener("click", () =>
    chrome.runtime.openOptionsPage()
  );
  $("#primary-action").addEventListener("click", runPrimaryAction);
  context = await getContext();
  $("#loading").hidden = true;
  if (!context?.creator) {
    $("#unsupported").hidden = false;
    return;
  }
  $("#creator").hidden = false;
  await refreshCreator();
}

init().catch((error) => {
  $("#loading").textContent = error.message;
});
