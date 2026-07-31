export const PLATFORM = "bilibili";
export const SUPPORTED_PLATFORMS = Object.freeze(["bilibili", "youtube"]);

export const VIDEO_STATUS = Object.freeze({
  UNMARKED: "unmarked",
  WANTED: "wanted",
  WATCHING: "watching",
  WATCHED: "watched",
  SKIPPED: "skipped"
});

export const VIDEO_STATUS_LABEL = Object.freeze({
  unmarked: "未标记",
  wanted: "想看",
  watching: "在看",
  watched: "看过",
  skipped: "不想看"
});

export const ALL_VIDEO_STATUSES = Object.freeze(Object.values(VIDEO_STATUS));

export function isVideoStatus(value) {
  return ALL_VIDEO_STATUSES.includes(value);
}

export function isPlatform(value) {
  return SUPPORTED_PLATFORMS.includes(value);
}

export function calculateProgress(videos) {
  const totalCount = videos.length;
  const processedCount = videos.filter(
    ({ status }) => status !== VIDEO_STATUS.UNMARKED
  ).length;
  const wantedCount = videos.filter(
    ({ status }) => status === VIDEO_STATUS.WANTED
  ).length;
  const watchedCount = videos.filter(
    ({ status }) => status === VIDEO_STATUS.WATCHED
  ).length;
  const watchTargetCount = wantedCount + watchedCount;

  return {
    totalCount,
    processedCount,
    completionRate: totalCount === 0 ? 0 : processedCount / totalCount,
    watchedCount,
    watchTargetCount,
    watchedRate:
      watchTargetCount === 0 ? 0 : watchedCount / watchTargetCount,
    isCompleted: totalCount > 0 && processedCount === totalCount
  };
}

export function formatPercent(rate) {
  return `${Math.round(rate * 100)}%`;
}
