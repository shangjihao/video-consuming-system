(() => {
  const CURRENT_PLATFORM = location.hostname.includes("youtube.com")
    ? "youtube"
    : "bilibili";
  const IS_YOUTUBE = CURRENT_PLATFORM === "youtube";
  const STATUS_LABELS = {
    unmarked: "未标记",
    wanted: "想看",
    watching: "在看",
    watched: "看过",
    skipped: "不想看"
  };
  const CARD_STATUSES = ["wanted", "skipped", "watched"];
  const YOUTUBE_CARD_SELECTOR =
    "yt-lockup-view-model, ytd-rich-item-renderer, " +
    "ytd-grid-video-renderer, ytd-rich-grid-media";
  const YOUTUBE_VIDEO_LINK_SELECTOR =
    "a.yt-lockup-metadata-view-model__title[href*='/watch?v='], " +
    "a#video-title-link[href*='/watch?v='], " +
    "a#video-title[href*='/watch?v='], " +
    "h3 a[href*='/watch?v='], " +
    "a#thumbnail[href*='/watch?v=']";
  const PAGE_SIZE = 24;
  let currentCreator;
  let currentFilter = "";
  let currentPage = 1;
  let currentVideos = [];
  let catalogVideos = [];
  let videoById = new Map();
  let catalogPromise;
  let observer;
  let enhanceTimer;
  let syncingCatalog = false;
  let nativeControlsLayer;
  const nativeControlEntries = new Map();
  let positionTimer;

  function send(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
        } else if (!response?.ok) {
          reject(new Error(response?.error || "扩展请求失败"));
        } else {
          resolve(response.data);
        }
      });
    });
  }

  function creatorIdFromUrl(url = location.href) {
    const parsed = new URL(url);
    if (parsed.hostname === "space.bilibili.com") {
      return parsed.pathname.match(/^\/(\d+)/)?.[1] || null;
    }
    if (!parsed.hostname.includes("youtube.com")) return null;
    const pathIdentity = parsed.pathname.match(
      /^\/(@[^/]+|channel\/UC[\w-]+|c\/[^/]+|user\/[^/]+)/
    )?.[1];
    const channelId =
      document.querySelector("meta[itemprop='channelId']")?.content ||
      document
        .querySelector("link[itemprop='url'][href*='/channel/']")
        ?.href.match(/\/channel\/([^/?]+)/)?.[1];
    return channelId || pathIdentity || null;
  }

  function creatorFromPage() {
    if (
      IS_YOUTUBE &&
      !/^\/(?:@|channel\/|c\/|user\/)/.test(location.pathname)
    ) {
      return null;
    }
    const platformCreatorId = creatorIdFromUrl();
    if (!platformCreatorId) return null;
    if (IS_YOUTUBE) {
      const nameNode = document.querySelector(
        "#channel-name #text, ytd-channel-name #text, " +
          "yt-formatted-string.ytd-channel-name"
      );
      const avatarNode = document.querySelector(
        "#avatar img, yt-img-shadow#avatar img, " +
          "yt-avatar-shape img"
      );
      const pathMatch = location.pathname.match(
        /^\/(@[^/]+|channel\/UC[\w-]+|c\/[^/]+|user\/[^/]+)/
      );
      const channelPath = pathMatch ? `/${pathMatch[1]}` : location.pathname.split("/videos")[0];
      return {
        platform: CURRENT_PLATFORM,
        platformCreatorId,
        displayName:
          nameNode?.textContent?.trim() ||
          document.title.replace(/\s*-\s*YouTube.*$/, "") ||
          platformCreatorId,
        profileUrl: `${location.origin}${channelPath.replace(/\/$/, "")}/videos`,
        avatarUrl: avatarNode?.currentSrc || avatarNode?.src || ""
      };
    }
    const nameNode = document.querySelector(
      "#h-name, .nickname, .h-name, [class*='nickname']"
    );
    const avatarNode = document.querySelector(
      ".h-avatar img, .bili-avatar img, [class*='avatar'] img"
    );
    const fallbackName = document.title
      .replace(/的个人空间.*$/, "")
      .replace(/个人主页.*$/, "")
      .trim();
    return {
      platform: CURRENT_PLATFORM,
      platformCreatorId,
      displayName: nameNode?.textContent?.trim() || fallbackName || `UP ${platformCreatorId}`,
      profileUrl: `https://space.bilibili.com/${platformCreatorId}/video`,
      avatarUrl: avatarNode?.currentSrc || avatarNode?.src || ""
    };
  }

  function videoIdFromUrl(url = location.href) {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtube.com")) {
      return (
        parsed.searchParams.get("v") ||
        parsed.pathname.match(/^\/(?:shorts|live)\/([^/?]+)/)?.[1] ||
        null
      );
    }
    return parsed.pathname.match(/\/video\/(BV[\w]+|av\d+)/i)?.[1] || null;
  }

  function videoFromPage() {
    const platformVideoId = videoIdFromUrl();
    if (!platformVideoId) return null;
    const title = IS_YOUTUBE
      ? document
          .querySelector(
            "h1.ytd-watch-metadata yt-formatted-string, " +
              "h1 yt-formatted-string"
          )
          ?.textContent?.trim() ||
        document.title.replace(/\s*-\s*YouTube.*$/, "")
      : document.querySelector("h1.video-title, h1")?.textContent?.trim() ||
        document.title.replace(/_哔哩哔哩_bilibili.*$/, "");
    const coverUrl =
      document.querySelector("meta[property='og:image']")?.content || "";
    const publishedAt =
      document.querySelector("meta[itemprop='uploadDate']")?.content ||
      new Date().toISOString();
    return {
      platformVideoId,
      title,
      watchUrl: IS_YOUTUBE
        ? `https://www.youtube.com/watch?v=${platformVideoId}`
        : location.href.split("?")[0],
      coverUrl,
      publishedAt
    };
  }

  function creatorFromVideoPage() {
    if (IS_YOUTUBE) {
      const link = document.querySelector(
        "ytd-video-owner-renderer a[href^='/@'], " +
          "ytd-video-owner-renderer a[href^='/channel/'], " +
          "#channel-name a"
      );
      const channelId =
        document.querySelector("meta[itemprop='channelId']")?.content ||
        document
          .querySelector("link[itemprop='url'][href*='/channel/']")
          ?.href.match(/\/channel\/([^/?]+)/)?.[1];
      const platformCreatorId =
        channelId ||
        link?.href.match(
          /\/(@[^/?]+|channel\/UC[\w-]+|c\/[^/?]+|user\/[^/?]+)/
        )?.[1] ||
        creatorIdFromUrl();
      if (!platformCreatorId || !link) return null;
      const avatar = document.querySelector(
        "ytd-video-owner-renderer #avatar img, " +
          "ytd-video-owner-renderer yt-img-shadow img"
      );
      return {
        platform: CURRENT_PLATFORM,
        platformCreatorId,
        displayName: link.textContent?.trim() || platformCreatorId,
        profileUrl: `${link.href.replace(/\/$/, "")}/videos`,
        avatarUrl: avatar?.currentSrc || avatar?.src || ""
      };
    }
    const preferredLink = document.querySelector(
      ".up-name[href*='space.bilibili.com/'], " +
      ".up-info-container a[href*='space.bilibili.com/'], " +
      "[class*='up-info'] a[href*='space.bilibili.com/']"
    );
    const link =
      preferredLink ||
      [...document.querySelectorAll("a[href*='space.bilibili.com/']")].find(
        (node) =>
          /space\.bilibili\.com\/\d+/.test(node.href) &&
          !node.closest("header, nav, .international-header")
      );
    const platformCreatorId = link?.href.match(/space\.bilibili\.com\/(\d+)/)?.[1];
    if (!platformCreatorId) return null;
    const avatar = document.querySelector(
      ".up-avatar img, [class*='up-info'] img, [class*='avatar'] img"
    );
    return {
      platform: CURRENT_PLATFORM,
      platformCreatorId,
      displayName: link.textContent?.trim() || `UP ${platformCreatorId}`,
      profileUrl: `https://space.bilibili.com/${platformCreatorId}/video`,
      avatarUrl: avatar?.currentSrc || avatar?.src || ""
    };
  }

  function statusOptions(selected) {
    return Object.entries(STATUS_LABELS)
      .map(
        ([value, label]) =>
          `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`
      )
      .join("");
  }

  function sortCatalog(videos) {
    const direction =
      currentCreator?.preferredSortOrder === "oldest_first" ? 1 : -1;
    return [...videos].sort(
      (left, right) =>
        direction *
        String(left.publishedAt || "").localeCompare(
          String(right.publishedAt || "")
        )
    );
  }

  async function loadCatalog({ force = false } = {}) {
    if (!force && catalogPromise) return catalogPromise;
    catalogPromise = send({
      type: "LIST_VIDEOS",
      platformCreatorId: currentCreator.platformCreatorId,
      platform: CURRENT_PLATFORM,
      options: { sortOrder: currentCreator.preferredSortOrder }
    }).then((videos) => {
      catalogVideos = videos;
      videoById = new Map(
        videos.map((video) => [video.platformVideoId, video])
      );
      updateToolbarStats();
      return videos;
    });
    return catalogPromise;
  }

  function catalogStats() {
    const counts = Object.fromEntries(
      Object.keys(STATUS_LABELS).map((status) => [status, 0])
    );
    for (const video of catalogVideos) counts[video.status] += 1;
    const processedCount =
      counts.wanted + counts.watching + counts.watched + counts.skipped;
    const totalCount = catalogVideos.length;
    const watchTargetCount = counts.wanted + counts.watched;
    return {
      counts,
      processedCount,
      totalCount,
      completionRate: totalCount === 0 ? 0 : processedCount / totalCount,
      watchedCount: counts.watched,
      watchTargetCount,
      watchedRate:
        watchTargetCount === 0 ? 0 : counts.watched / watchTargetCount
    };
  }

  function updateToolbarStats() {
    const toolbar = document.querySelector(".cvc-toolbar");
    if (!toolbar) return;
    const stats = catalogStats();
    toolbar.querySelector("[data-processed]").textContent = stats.processedCount;
    toolbar.querySelector("[data-total]").textContent = stats.totalCount;
    toolbar.querySelector("[data-completion]").textContent =
      `${Math.round(stats.completionRate * 100)}%`;
    toolbar.querySelector("[data-watched]").textContent = stats.watchedCount;
    toolbar.querySelector("[data-watch-total]").textContent =
      stats.watchTargetCount;
    toolbar.querySelector("[data-watched-rate]").textContent =
      `${Math.round(stats.watchedRate * 100)}%`;
    toolbar.querySelector(".cvc-toolbar__film span").style.width =
      `${stats.completionRate * 100}%`;
    const filter = toolbar.querySelector(".cvc-filter");
    for (const option of filter.options) {
      const status = option.dataset.status;
      option.textContent = status
        ? `${STATUS_LABELS[status]} · ${stats.counts[status]}`
        : `全部视频 · ${stats.totalCount}`;
    }
  }

  function showToast(message, state = "success") {
    let toast = document.querySelector(".cvc-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "cvc-toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    toast.dataset.state = state;
    toast.textContent = message;
    toast.classList.remove("cvc-toast--visible");
    requestAnimationFrame(() => toast.classList.add("cvc-toast--visible"));
    clearTimeout(toast.__hideTimer);
    toast.__hideTimer = setTimeout(
      () => toast.classList.remove("cvc-toast--visible"),
      1800
    );
  }

  function updateControlsUI(controls, status) {
    controls.dataset.status = status;
    const readout = controls.querySelector(".cvc-status-readout");
    readout.dataset.status = status;
    readout.querySelector("span").textContent = STATUS_LABELS[status];
    controls.querySelectorAll("[data-status]").forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.status === status)
      );
    });
  }

  function updateAllControls(platformVideoId, status) {
    document.querySelectorAll(".cvc-video-controls").forEach((controls) => {
      if (controls.dataset.videoId === platformVideoId) {
        updateControlsUI(controls, status);
      }
    });
  }

  async function setStatus(video, nextStatus, controls) {
    const previousStatus = video.status;
    video.status = nextStatus;
    updateAllControls(video.platformVideoId, nextStatus);
    controls.setAttribute("aria-busy", "true");
    controls.querySelectorAll("button").forEach((button) => {
      button.disabled = true;
    });
    updateToolbarStats();

    try {
      await send({
        type: "SET_VIDEO_STATUS",
        platformVideoId: video.platformVideoId,
        platform: CURRENT_PLATFORM,
        status: nextStatus
      });
      showToast(
        nextStatus === "unmarked"
          ? "已恢复为未标记"
          : `已标记为「${STATUS_LABELS[nextStatus]}」`
      );
      if (currentFilter) {
        await renderFilteredVideos({ scroll: false });
      }
    } catch (error) {
      video.status = previousStatus;
      updateAllControls(video.platformVideoId, previousStatus);
      updateToolbarStats();
      showToast(`没有保存：${error.message}`, "error");
    } finally {
      controls.removeAttribute("aria-busy");
      controls.querySelectorAll("button").forEach((button) => {
        button.disabled = false;
      });
    }
  }

  function createControls(video) {
    const controls = document.createElement("div");
    controls.className = "cvc-video-controls";
    controls.dataset.videoId = video.platformVideoId;
    controls.innerHTML = `
      <span class="cvc-status-readout" data-status="${video.status}">
        <i aria-hidden="true"></i>
        <span>${STATUS_LABELS[video.status]}</span>
      </span>
      <div class="cvc-status-actions" aria-label="视频状态">
        ${CARD_STATUSES.map(
          (status) => `
            <button
              type="button"
              data-status="${status}"
              aria-pressed="${video.status === status}"
              title="再次点击可恢复为未标记"
            >${STATUS_LABELS[status]}</button>
          `
        ).join("")}
      </div>
    `;
    controls.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    controls.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    controls.querySelectorAll("[data-status]").forEach((button) => {
      button.addEventListener("click", async () => {
        const currentStatus = video.status;
        const nextStatus =
          currentStatus === button.dataset.status
            ? "unmarked"
            : button.dataset.status;
        await setStatus(video, nextStatus, controls);
      });
    });
    return controls;
  }

  function ensureNativeControlsLayer() {
    if (nativeControlsLayer?.isConnected) return nativeControlsLayer;
    nativeControlsLayer = document.createElement("div");
    nativeControlsLayer.className = "cvc-native-controls-layer";
    document.body.append(nativeControlsLayer);
    return nativeControlsLayer;
  }

  function positionNativeControl(card, controls) {
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      controls.hidden = true;
      return;
    }
    controls.hidden = false;
    controls.style.left = `${Math.round(window.scrollX + rect.left)}px`;
    controls.style.top = `${Math.round(window.scrollY + rect.bottom + 7)}px`;
    controls.style.width = `${Math.round(rect.width)}px`;
  }

  function setNativeControlsVisible(visible) {
    if (nativeControlsLayer) nativeControlsLayer.hidden = !visible;
    for (const { card } of nativeControlEntries.values()) {
      card.classList.toggle("cvc-native-card--marked", visible);
    }
  }

  function positionNativeControls() {
    positionTimer = null;
    for (const [videoId, entry] of nativeControlEntries) {
      const { card, controls } = entry;
      if (!card.isConnected) {
        controls.remove();
        nativeControlEntries.delete(videoId);
        continue;
      }
      positionNativeControl(card, controls);
    }
  }

  function scheduleNativeControlsPosition() {
    if (positionTimer) return;
    positionTimer = requestAnimationFrame(positionNativeControls);
  }

  function findNativeCard(videoLink) {
    if (IS_YOUTUBE) {
      return (
        videoLink.closest("yt-lockup-view-model") ||
        videoLink.closest("ytd-rich-item-renderer") ||
        videoLink.closest("ytd-grid-video-renderer") ||
        videoLink.closest("ytd-rich-grid-media")
      );
    }
    return (
      videoLink.closest(".bili-video-card") ||
      videoLink.closest(".video-card") ||
      videoLink.closest(".small-item") ||
      videoLink.closest("li") ||
      videoLink.closest("[class~='video-card']")
    );
  }

  function enhanceNativeCards() {
    if (!currentCreator || currentFilter) return;
    const layer = ensureNativeControlsLayer();
    document
      .querySelectorAll(
        ".cvc-video-controls:not(.cvc-video-controls--detached)"
      )
      .forEach((controls) => {
        if (!controls.closest(".cvc-filter-panel")) controls.remove();
      });
    for (const [videoId, entry] of nativeControlEntries) {
      const { card, controls } = entry;
      const stillMatches = [
        ...card.querySelectorAll(
          IS_YOUTUBE ? YOUTUBE_VIDEO_LINK_SELECTOR : "a[href*='/video/']"
        )
      ].some((link) => videoIdFromUrl(link.href) === videoId);
      if (!card.isConnected || !stillMatches) {
        controls.remove();
        card.classList.remove("cvc-native-card--marked");
        nativeControlEntries.delete(videoId);
      }
    }
    const links = document.querySelectorAll(
      IS_YOUTUBE ? YOUTUBE_VIDEO_LINK_SELECTOR : "a[href*='/video/']"
    );
    for (const link of links) {
      const videoId = videoIdFromUrl(link.href);
      const video = videoById.get(videoId);
      if (!video) continue;
      if (nativeControlEntries.has(videoId)) continue;
      const card = findNativeCard(link);
      if (!card) continue;
      for (const [existingVideoId, entry] of nativeControlEntries) {
        if (entry.card === card) {
          entry.controls.remove();
          nativeControlEntries.delete(existingVideoId);
        }
      }
      const controls = createControls(video);
      controls.classList.add("cvc-video-controls--detached");
      layer.append(controls);
      card.classList.add("cvc-native-card--marked");
      nativeControlEntries.set(videoId, { card, controls });
    }
    const trackedControls = new Set(
      [...nativeControlEntries.values()].map(({ controls }) => controls)
    );
    layer.querySelectorAll(".cvc-video-controls--detached").forEach((controls) => {
      if (!trackedControls.has(controls)) controls.remove();
    });
    const trackedCards = new Set(
      [...nativeControlEntries.values()].map(({ card }) => card)
    );
    document.querySelectorAll(".cvc-native-card--marked").forEach((card) => {
      if (!trackedCards.has(card)) {
        card.classList.remove("cvc-native-card--marked");
      }
    });
    setNativeControlsVisible(true);
    scheduleNativeControlsPosition();
  }

  function scheduleEnhanceNativeCards() {
    if (enhanceTimer || currentFilter || syncingCatalog) return;
    enhanceTimer = setTimeout(() => {
      enhanceTimer = null;
      enhanceNativeCards();
    }, 80);
  }

  async function renderFilteredVideos({ scroll = false } = {}) {
    document.querySelector(".cvc-filter-panel")?.remove();
    document.documentElement.classList.toggle(
      "cvc-youtube-filtering",
      IS_YOUTUBE && Boolean(currentFilter)
    );
    if (!currentFilter) {
      setNativeControlsVisible(true);
      enhanceNativeCards();
      return;
    }
    setNativeControlsVisible(false);
    currentVideos = sortCatalog(
      catalogVideos.filter(({ status }) => status === currentFilter)
    );
    const pageCount = Math.max(1, Math.ceil(currentVideos.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, pageCount);
    const pageVideos = currentVideos.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );
    const panel = document.createElement("section");
    panel.className = "cvc-filter-panel";
    if (IS_YOUTUBE) {
      panel.classList.add("cvc-filter-panel--youtube");
    }
    panel.innerHTML = `
      <div class="cvc-filter-panel__header">
        <h2>${STATUS_LABELS[currentFilter]} · ${currentVideos.length} 个视频</h2>
        <span class="cvc-muted">LOCAL VIDEO ARCHIVE</span>
      </div>
      <div class="cvc-filter-grid"></div>
      <div class="cvc-pagination">
        <button data-page="-1" ${currentPage <= 1 ? "disabled" : ""}>上一页</button>
        <span>${currentPage} / ${pageCount}</span>
        <button data-page="1" ${currentPage >= pageCount ? "disabled" : ""}>下一页</button>
      </div>
    `;
    const grid = panel.querySelector(".cvc-filter-grid");
    for (const video of pageVideos) {
      const card = document.createElement("article");
      card.className = "cvc-filter-card";
      card.innerHTML = `
        <a href="${video.watchUrl}" target="_blank" rel="noreferrer">
          <img src="${video.coverUrl}" alt="">
          <h3>${escapeHtml(video.title)}</h3>
        </a>
      `;
      card.append(createControls(video));
      grid.append(card);
    }
    panel.querySelectorAll("[data-page]").forEach((button) => {
      button.addEventListener("click", () => {
        currentPage = Math.max(
          1,
          Math.min(pageCount, currentPage + Number(button.dataset.page))
        );
        renderFilteredVideos({ scroll: false });
      });
    });
    const mount = IS_YOUTUBE
      ? document.body
      : document.querySelector("#app, main, .space-main") || document.body;
    mount.prepend(panel);
    if (scroll && !IS_YOUTUBE) {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function escapeHtml(value) {
    const node = document.createElement("div");
    node.textContent = value || "";
    return node.innerHTML;
  }

  async function refreshView() {
    if (currentFilter) await renderFilteredVideos({ scroll: false });
    else enhanceNativeCards();
  }

  function mountCreatorToolbar() {
    if (document.querySelector(".cvc-toolbar")) return;
    const toolbar = document.createElement("aside");
    toolbar.className = "cvc-toolbar";
    toolbar.innerHTML = `
      <div class="cvc-toolbar__identity">
        <strong>放映档案</strong>
        <span class="cvc-completion">
          <b data-completion>0%</b>
          <span><i data-processed>0</i> / <i data-total>0</i> 已处理</span>
          <b data-watched-rate>0%</b>
          <span><i data-watched>0</i> / <i data-watch-total>0</i> 看过</span>
        </span>
      </div>
      <div class="cvc-toolbar__film" aria-hidden="true"><span></span></div>
      <label class="cvc-toolbar__field">
        <span>只看</span>
        <select class="cvc-filter" aria-label="筛选状态">
          <option value="" data-status="">全部视频</option>
          ${Object.entries(STATUS_LABELS)
            .map(
              ([status, label]) =>
                `<option value="${status}" data-status="${status}">${label}</option>`
            )
            .join("")}
        </select>
      </label>
      <label class="cvc-toolbar__field">
        <span>顺序</span>
        <select class="cvc-sort" aria-label="视频排序">
          <option value="newest_first">最新优先</option>
          <option value="oldest_first">最早优先</option>
        </select>
      </label>
    `;
    toolbar.querySelector(".cvc-sort").value =
      currentCreator.preferredSortOrder || "newest_first";
    toolbar.querySelector(".cvc-filter").addEventListener("change", (event) => {
      currentFilter = event.target.value;
      currentPage = 1;
      renderFilteredVideos({ scroll: Boolean(currentFilter) });
    });
    toolbar.querySelector(".cvc-sort").addEventListener("change", async (event) => {
      currentCreator.preferredSortOrder = event.target.value;
      await send({
        type: "SET_CREATOR_SORT",
        platformCreatorId: currentCreator.platformCreatorId,
        platform: CURRENT_PLATFORM,
        preferredSortOrder: event.target.value
      });
      currentPage = 1;
      refreshView();
    });
    document.body.append(toolbar);
    updateToolbarStats();
  }

  function waitForCondition(check, timeout = 12000) {
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        if (check()) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - startedAt > timeout) {
          clearInterval(timer);
          reject(new Error("YouTube Videos 页面加载超时"));
        }
      }, 150);
    });
  }

  async function ensureYoutubeVideosTab() {
    if (/\/videos\/?$/.test(location.pathname)) return;
    const creator = creatorFromPage();
    if (!creator) throw new Error("请打开 YouTube 频道页面后再同步");
    const targetPath = new URL(creator.profileUrl).pathname.replace(/\/$/, "");
    const link = [...document.querySelectorAll("a[href]")].find((candidate) => {
      try {
        return new URL(candidate.href).pathname.replace(/\/$/, "") === targetPath;
      } catch {
        return false;
      }
    });
    if (!link) {
      throw new Error("请先进入该频道的 Videos 标签页，再点击同步");
    }
    link.click();
    await waitForCondition(() => /\/videos\/?$/.test(location.pathname));
  }

  function collectVisibleYoutubeVideos(target) {
    const cards = document.querySelectorAll(YOUTUBE_CARD_SELECTOR);
    for (const [index, card] of [...cards].entries()) {
      const link = card.querySelector(YOUTUBE_VIDEO_LINK_SELECTOR);
      if (!link) continue;
      const platformVideoId = videoIdFromUrl(link.href);
      if (!platformVideoId || target.has(platformVideoId)) continue;
      const titleNode = card.querySelector(
        "a.yt-lockup-metadata-view-model__title, " +
          "#video-title, #video-title-link, " +
          "yt-formatted-string#video-title, h3"
      );
      const image = card.querySelector("ytd-thumbnail img, yt-core-image img, img");
      const durationNode = card.querySelector(
        "ytd-thumbnail-overlay-time-status-renderer #text, " +
          "ytd-thumbnail-overlay-time-status-renderer, " +
          "yt-thumbnail-badge-view-model .yt-badge-shape__text, " +
          ".badge-shape-wiz__text"
      );
      target.set(platformVideoId, {
        platformVideoId,
        title:
          titleNode?.textContent?.trim() ||
          link.title ||
          link.getAttribute("aria-label") ||
          "",
        watchUrl: `https://www.youtube.com/watch?v=${platformVideoId}`,
        coverUrl: image?.currentSrc || image?.src || "",
        duration: durationNode?.textContent?.trim() || "",
        discoveryOrder: target.size + index
      });
    }
  }

  function mountSyncProgress() {
    let progress = document.querySelector(".cvc-sync-progress");
    if (!progress) {
      progress = document.createElement("div");
      progress.className = "cvc-sync-progress";
      if (document.querySelector(".cvc-toolbar")) {
        progress.classList.add("cvc-sync-progress--with-toolbar");
      }
      progress.setAttribute("role", "status");
      progress.innerHTML = `
        <strong>YouTube 目录同步</strong>
        <span data-sync-count>正在准备 Videos 页面…</span>
        <i aria-hidden="true"></i>
      `;
      document.body.append(progress);
    }
    return progress;
  }

  async function collectYoutubeCatalog() {
    await ensureYoutubeVideosTab();
    await waitForCondition(
      () =>
        document.querySelector(
          YOUTUBE_CARD_SELECTOR
        ) ||
        document.querySelector(
          "ytd-continuation-item-renderer, ytd-message-renderer"
        )
    );
    const progress = mountSyncProgress();
    syncingCatalog = true;
    setNativeControlsVisible(false);
    const videos = new Map();
    const originalScrollY = window.scrollY;
    let previousHeight = 0;
    let previousCount = 0;
    let stableRounds = 0;

    try {
      for (let round = 0; round < 300 && stableRounds < 4; round += 1) {
        collectVisibleYoutubeVideos(videos);
        progress.querySelector("[data-sync-count]").textContent =
          `已发现 ${videos.size} 个视频，继续向下读取…`;
        const height = document.documentElement.scrollHeight;
        if (height === previousHeight && videos.size === previousCount) {
          stableRounds += 1;
        } else {
          stableRounds = 0;
        }
        previousHeight = height;
        previousCount = videos.size;
        window.scrollTo({ top: height, behavior: "auto" });
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      collectVisibleYoutubeVideos(videos);
      const now = Date.now();
      return [...videos.values()].map((video, index) => ({
        ...video,
        publishedAt: new Date(now - index * 1000).toISOString()
      }));
    } finally {
      window.scrollTo({ top: originalScrollY, behavior: "auto" });
      progress.remove();
      syncingCatalog = false;
      if (currentCreator?.trackingStatus === "active") {
        setNativeControlsVisible(true);
        scheduleEnhanceNativeCards();
      }
    }
  }

  async function initCreatorPage() {
    observer?.disconnect();
    const candidate = creatorFromPage();
    if (!candidate) return;
    currentCreator = await send({
      type: "GET_CREATOR",
      platformCreatorId: candidate.platformCreatorId,
      platform: CURRENT_PLATFORM
    });
    if (!currentCreator || currentCreator.trackingStatus !== "active") return;
    mountCreatorToolbar();
    await loadCatalog({ force: true });
    enhanceNativeCards();
    observer = new MutationObserver(scheduleEnhanceNativeCards);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  async function initVideoPage() {
    const video = videoFromPage();
    const creator = creatorFromVideoPage();
    if (!video || !creator) return;
    const tracked = await send({
      type: "GET_CREATOR",
      platformCreatorId: creator.platformCreatorId,
      platform: CURRENT_PLATFORM
    });
    if (!tracked || tracked.trackingStatus !== "active") return;
    let videos = await send({
      type: "LIST_VIDEOS",
      platformCreatorId: creator.platformCreatorId,
      platform: CURRENT_PLATFORM
    });
    let savedVideo = videos.find(
      ({ platformVideoId }) => platformVideoId === video.platformVideoId
    );
    if (!savedVideo) {
      await send({ type: "ADD_CURRENT_VIDEO", creator, video });
      savedVideo = { ...video, status: "unmarked" };
    }
    const control = document.createElement("div");
    control.className = "cvc-player-control";
    control.innerHTML = `
      <strong>放映档案</strong>
      <select aria-label="视频状态">${statusOptions(savedVideo.status)}</select>
    `;
    control.querySelector("select").addEventListener("change", async (event) => {
      await send({
        type: "SET_VIDEO_STATUS",
        platformVideoId: video.platformVideoId,
        platform: CURRENT_PLATFORM,
        status: event.target.value
      });
    });
    const mount = IS_YOUTUBE
      ? document.querySelector(
          "ytd-watch-metadata #title, #above-the-fold #title"
        ) || document.body
      : document.querySelector(".video-info-container, .video-info-detail, h1")
          ?.parentElement || document.body;
    mount.append(control);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "GET_PAGE_CONTEXT") {
      const pageIsVideo = IS_YOUTUBE
        ? location.pathname === "/watch"
        : location.pathname.startsWith("/video/");
      const creator = pageIsVideo
        ? creatorFromVideoPage()
        : creatorFromPage();
      sendResponse({
        creator,
        video: pageIsVideo ? videoFromPage() : null,
        platform: CURRENT_PLATFORM,
        pageType: creator
          ? pageIsVideo
            ? "video"
            : "creator"
          : "other"
      });
      return;
    }
    if (message.type === "COLLECT_CREATOR_CATALOG" && IS_YOUTUBE) {
      collectYoutubeCatalog()
        .then((videos) => sendResponse({ ok: true, data: { videos } }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error?.message || String(error)
          })
        );
      return true;
    }
    if (message.type === "REFRESH_CREATOR_TRACKING") {
      initCreatorPage()
        .then(() => sendResponse({ ok: true }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error?.message || String(error)
          })
        );
      return true;
    }
  });

  window.addEventListener("resize", scheduleNativeControlsPosition);

  if (
    location.hostname === "space.bilibili.com" ||
    (IS_YOUTUBE && /^\/(?:@|channel\/|c\/|user\/)/.test(location.pathname))
  ) {
    initCreatorPage().catch(console.error);
  } else if (
    location.pathname.startsWith("/video/") ||
    (IS_YOUTUBE && location.pathname === "/watch")
  ) {
    setTimeout(() => initVideoPage().catch(console.error), 1200);
  }
})();
