import { isVideoStatus } from "../shared/domain.js";
import {
  exportDatabase,
  getCreator,
  listCreators,
  listVideos,
  replaceDatabase,
  setCreatorSortOrder,
  setCreatorTrackingStatus,
  setVideoStatus,
  upsertCreator,
  upsertVideos
} from "./db.js";
import { fetchCreatorCatalog } from "./bilibili.js";

async function syncCreator(platformCreatorId, platform = "bilibili") {
  if (platform !== "bilibili") {
    throw new Error("YouTube 请在频道 Videos 页面执行手动同步");
  }
  const videos = await fetchCreatorCatalog(platformCreatorId);
  return upsertVideos(platformCreatorId, videos, platform);
}

async function handleMessage(message) {
  switch (message.type) {
    case "GET_CREATOR":
      return getCreator(message.platformCreatorId, message.platform);
    case "LIST_CREATORS":
      return listCreators(message.options);
    case "LIST_VIDEOS":
      return listVideos(
        message.platformCreatorId,
        message.options,
        message.platform
      );
    case "SUBSCRIBE_CREATOR": {
      const creator = await upsertCreator(message.creator);
      const sync = message.videos
        ? await upsertVideos(
            creator.platformCreatorId,
            message.videos,
            creator.platform
          )
        : await syncCreator(creator.platformCreatorId, creator.platform);
      return { creator, sync };
    }
    case "SYNC_CREATOR":
      return message.videos
        ? upsertVideos(
            message.platformCreatorId,
            message.videos,
            message.platform
          )
        : syncCreator(message.platformCreatorId, message.platform);
    case "ADD_CURRENT_VIDEO":
      await upsertCreator(message.creator);
      return upsertVideos(
        message.creator.platformCreatorId,
        [message.video],
        message.creator.platform
      );
    case "SET_VIDEO_STATUS":
      if (!isVideoStatus(message.status)) throw new Error("无效的视频状态");
      await setVideoStatus(
        [message.platformVideoId],
        message.status,
        message.platform
      );
      return true;
    case "ARCHIVE_CREATOR":
      await setCreatorTrackingStatus(
        message.platformCreatorId,
        "archived",
        message.platform
      );
      return true;
    case "RESTORE_CREATOR":
      await setCreatorTrackingStatus(
        message.platformCreatorId,
        "active",
        message.platform
      );
      return true;
    case "SET_CREATOR_SORT":
      await setCreatorSortOrder(
        message.platformCreatorId,
        message.preferredSortOrder,
        message.platform
      );
      return true;
    case "EXPORT_DATABASE":
      return exportDatabase();
    case "REPLACE_DATABASE":
      await replaceDatabase(message.payload);
      return true;
    default:
      throw new Error(`未知消息：${message.type}`);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) =>
      sendResponse({ ok: false, error: error?.message || String(error) })
    );
  return true;
});
