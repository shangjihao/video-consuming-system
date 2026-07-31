import {
  PLATFORM,
  VIDEO_STATUS,
  calculateProgress,
  isPlatform,
  isVideoStatus
} from "../shared/domain.js";

const DB_NAME = "creator-video-consumption";
const DB_VERSION = 1;

let databasePromise;

function platformKey(platform) {
  return platform || PLATFORM;
}

function defaultCreatorUrl(platform, creatorId) {
  return platform === "youtube"
    ? `https://www.youtube.com/channel/${creatorId}/videos`
    : `https://space.bilibili.com/${creatorId}/video`;
}

function defaultVideoUrl(platform, videoId) {
  return platform === "youtube"
    ? `https://www.youtube.com/watch?v=${videoId}`
    : `https://www.bilibili.com/video/${videoId}`;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function openDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      const creators = database.createObjectStore("creators", {
        keyPath: ["platform", "platformCreatorId"]
      });
      creators.createIndex("trackingStatus", "trackingStatus");
      creators.createIndex("lastInteractedAt", "lastInteractedAt");
      creators.createIndex("displayName", "displayName");

      const videos = database.createObjectStore("videos", {
        keyPath: ["platform", "platformVideoId"]
      });
      videos.createIndex(
        "creator",
        ["platform", "platformCreatorId"],
        { unique: false }
      );
      videos.createIndex(
        "creatorStatus",
        ["platform", "platformCreatorId", "status"],
        { unique: false }
      );
      videos.createIndex(
        "creatorPublishedAt",
        ["platform", "platformCreatorId", "publishedAt"],
        { unique: false }
      );

      const syncRuns = database.createObjectStore("syncRuns", {
        keyPath: "syncRunId"
      });
      syncRuns.createIndex(
        "creatorStartedAt",
        ["platform", "platformCreatorId", "startedAt"],
        { unique: false }
      );

      database.createObjectStore("meta", { keyPath: "key" });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return databasePromise;
}

export async function upsertCreator(candidate) {
  const database = await openDatabase();
  const transaction = database.transaction("creators", "readwrite");
  const store = transaction.objectStore("creators");
  const platform = platformKey(candidate.platform);
  const key = [platform, String(candidate.platformCreatorId)];
  const existing = await requestResult(store.get(key));
  const now = new Date().toISOString();
  const creator = {
    platform,
    platformCreatorId: String(candidate.platformCreatorId),
    displayName: candidate.displayName || existing?.displayName || `UP ${key[1]}`,
    profileUrl:
      candidate.profileUrl ||
      existing?.profileUrl ||
      defaultCreatorUrl(platform, key[1]),
    avatarUrl: candidate.avatarUrl || existing?.avatarUrl || "",
    trackingStatus: "active",
    subscribedAt: existing?.subscribedAt || now,
    lastInteractedAt: now,
    lastSyncedAt: existing?.lastSyncedAt || null,
    preferredSortOrder: existing?.preferredSortOrder || "newest_first"
  };
  store.put(creator);
  await transactionDone(transaction);
  return creator;
}

export async function getCreator(platformCreatorId, platform = PLATFORM) {
  const database = await openDatabase();
  const transaction = database.transaction("creators", "readonly");
  return requestResult(
    transaction
      .objectStore("creators")
      .get([platformKey(platform), String(platformCreatorId)])
  );
}

export async function listCreators({ archived = false } = {}) {
  const database = await openDatabase();
  const transaction = database.transaction(["creators", "videos"], "readonly");
  const creators = await requestResult(
    transaction.objectStore("creators").getAll()
  );
  const videos = await requestResult(transaction.objectStore("videos").getAll());
  const wantedStatus = archived ? "archived" : "active";

  return creators
    .filter(({ trackingStatus }) => trackingStatus === wantedStatus)
    .map((creator) => {
      const creatorVideos = videos.filter(
        (video) =>
          video.platform === creator.platform &&
          video.platformCreatorId === creator.platformCreatorId
      );
      return { ...creator, progress: calculateProgress(creatorVideos) };
    });
}

export async function listVideos(platformCreatorId, options = {}, platform = PLATFORM) {
  const database = await openDatabase();
  const transaction = database.transaction("videos", "readonly");
  const index = transaction.objectStore("videos").index("creator");
  const videos = await requestResult(
    index.getAll(
      IDBKeyRange.only([platformKey(platform), String(platformCreatorId)])
    )
  );
  const filtered = options.status
    ? videos.filter(({ status }) => status === options.status)
    : videos;
  const direction = options.sortOrder === "oldest_first" ? 1 : -1;
  return filtered.sort(
    (left, right) =>
      direction *
      String(left.publishedAt || "").localeCompare(String(right.publishedAt || ""))
  );
}

export async function upsertVideos(
  platformCreatorId,
  candidates,
  platform = PLATFORM
) {
  const database = await openDatabase();
  const transaction = database.transaction(["videos", "creators"], "readwrite");
  const videoStore = transaction.objectStore("videos");
  const creatorStore = transaction.objectStore("creators");
  const creatorId = String(platformCreatorId);
  const resolvedPlatform = platformKey(platform);
  const now = new Date().toISOString();
  let addedCount = 0;

  for (const candidate of candidates) {
    const key = [resolvedPlatform, String(candidate.platformVideoId)];
    const existing = await requestResult(videoStore.get(key));
    if (!existing) addedCount += 1;
    videoStore.put({
      platform: resolvedPlatform,
      platformVideoId: String(candidate.platformVideoId),
      platformCreatorId: creatorId,
      title: candidate.title || existing?.title || "",
      watchUrl:
        candidate.watchUrl ||
        existing?.watchUrl ||
        defaultVideoUrl(resolvedPlatform, key[1]),
      coverUrl: candidate.coverUrl || existing?.coverUrl || "",
      publishedAt: candidate.publishedAt || existing?.publishedAt || now,
      duration: candidate.duration || existing?.duration || "",
      status: existing?.status || VIDEO_STATUS.UNMARKED,
      discoveredAt: existing?.discoveredAt || now,
      statusUpdatedAt: existing?.statusUpdatedAt || now
    });
  }

  const creator = await requestResult(
    creatorStore.get([resolvedPlatform, creatorId])
  );
  if (creator) {
    creatorStore.put({
      ...creator,
      lastInteractedAt: now,
      lastSyncedAt: now
    });
  }
  await transactionDone(transaction);
  return { discoveredCount: candidates.length, addedCount };
}

export async function setVideoStatus(
  platformVideoIds,
  status,
  platform = PLATFORM
) {
  const database = await openDatabase();
  const transaction = database.transaction(["videos", "creators"], "readwrite");
  const videoStore = transaction.objectStore("videos");
  const creatorStore = transaction.objectStore("creators");
  const now = new Date().toISOString();
  const resolvedPlatform = platformKey(platform);
  const touchedCreators = new Set();

  for (const videoId of platformVideoIds) {
    const video = await requestResult(
      videoStore.get([resolvedPlatform, String(videoId)])
    );
    if (!video) continue;
    videoStore.put({ ...video, status, statusUpdatedAt: now });
    touchedCreators.add(video.platformCreatorId);
  }

  for (const creatorId of touchedCreators) {
    const creator = await requestResult(
      creatorStore.get([resolvedPlatform, creatorId])
    );
    if (creator) creatorStore.put({ ...creator, lastInteractedAt: now });
  }
  await transactionDone(transaction);
}

export async function setCreatorTrackingStatus(
  platformCreatorId,
  trackingStatus,
  platform = PLATFORM
) {
  const database = await openDatabase();
  const transaction = database.transaction("creators", "readwrite");
  const store = transaction.objectStore("creators");
  const creator = await requestResult(
    store.get([platformKey(platform), String(platformCreatorId)])
  );
  if (!creator) throw new Error("找不到该 UP 主");
  store.put({
    ...creator,
    trackingStatus,
    lastInteractedAt: new Date().toISOString()
  });
  await transactionDone(transaction);
}

export async function setCreatorSortOrder(
  platformCreatorId,
  preferredSortOrder,
  platform = PLATFORM
) {
  const database = await openDatabase();
  const transaction = database.transaction("creators", "readwrite");
  const store = transaction.objectStore("creators");
  const creator = await requestResult(
    store.get([platformKey(platform), String(platformCreatorId)])
  );
  if (!creator) throw new Error("找不到该 UP 主");
  store.put({ ...creator, preferredSortOrder });
  await transactionDone(transaction);
}

export async function exportDatabase() {
  const database = await openDatabase();
  const transaction = database.transaction(
    ["creators", "videos", "syncRuns", "meta"],
    "readonly"
  );
  const data = {};
  for (const storeName of ["creators", "videos", "syncRuns", "meta"]) {
    data[storeName] = await requestResult(
      transaction.objectStore(storeName).getAll()
    );
  }
  return {
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    data
  };
}

export async function replaceDatabase(payload) {
  if (payload?.schemaVersion !== DB_VERSION || !payload?.data) {
    throw new Error("备份文件版本或格式无效");
  }
  const creators = payload.data.creators || [];
  const videos = payload.data.videos || [];
  if (!Array.isArray(creators) || !Array.isArray(videos)) {
    throw new Error("备份文件中的 UP 主或视频数据无效");
  }
  const creatorKeys = new Set();
  for (const creator of creators) {
    const key = `${creator.platform}:${creator.platformCreatorId}`;
    if (
      !isPlatform(creator.platform) ||
      !creator.platformCreatorId ||
      creatorKeys.has(key)
    ) {
      throw new Error("备份文件包含无效或重复的 UP 主");
    }
    creatorKeys.add(key);
  }
  const videoKeys = new Set();
  for (const video of videos) {
    const key = `${video.platform}:${video.platformVideoId}`;
    const creatorKey = `${video.platform}:${video.platformCreatorId}`;
    if (
      !isPlatform(video.platform) ||
      !video.platformVideoId ||
      videoKeys.has(key) ||
      !creatorKeys.has(creatorKey) ||
      !isVideoStatus(video.status)
    ) {
      throw new Error("备份文件包含无效、重复或失去引用的视频");
    }
    videoKeys.add(key);
  }
  const storeNames = ["creators", "videos", "syncRuns", "meta"];
  const database = await openDatabase();
  const transaction = database.transaction(storeNames, "readwrite");
  for (const storeName of storeNames) {
    const store = transaction.objectStore(storeName);
    store.clear();
    for (const record of payload.data[storeName] || []) store.put(record);
  }
  await transactionDone(transaction);
}
