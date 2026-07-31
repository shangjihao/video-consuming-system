const PAGE_SIZE = 50;
const RETRYABLE_CODES = new Set([-799, -352, -412]);

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function timestampToIso(timestamp) {
  return new Date(Number(timestamp) * 1000).toISOString();
}

function normalizeVideo(item) {
  const videoId = item.bvid || item.aid;
  return {
    platformVideoId: String(videoId),
    title: item.title || "",
    watchUrl: `https://www.bilibili.com/video/${videoId}`,
    coverUrl: item.pic?.startsWith("//") ? `https:${item.pic}` : item.pic || "",
    publishedAt: timestampToIso(item.created || item.pubdate),
    duration: item.length || ""
  };
}

async function fetchPage(platformCreatorId, pageNumber, attempt = 0) {
  const url = new URL("https://api.bilibili.com/x/space/arc/search");
  url.search = new URLSearchParams({
    mid: String(platformCreatorId),
    pn: String(pageNumber),
    ps: String(PAGE_SIZE),
    order: "pubdate",
    index: "1"
  });
  const response = await fetch(url, {
    credentials: "include",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error(`Bilibili 请求失败：HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.code !== 0) {
    if (RETRYABLE_CODES.has(payload.code) && attempt < 3) {
      await wait(600 * 2 ** attempt);
      return fetchPage(platformCreatorId, pageNumber, attempt + 1);
    }
    throw new Error(payload.message || `Bilibili 接口错误：${payload.code}`);
  }
  return payload.data;
}

export async function fetchCreatorCatalog(platformCreatorId) {
  const firstPage = await fetchPage(platformCreatorId, 1);
  const total = Number(firstPage.page?.count || 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const videos = [...(firstPage.list?.vlist || []).map(normalizeVideo)];

  for (let page = 2; page <= pages; page += 1) {
    await wait(250);
    const data = await fetchPage(platformCreatorId, page);
    videos.push(...(data.list?.vlist || []).map(normalizeVideo));
  }
  return videos;
}
