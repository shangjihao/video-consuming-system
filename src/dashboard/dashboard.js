import { formatPercent } from "../shared/domain.js";

const $ = (selector) => document.querySelector(selector);
let creators = [];

function send(message) {
  return chrome.runtime.sendMessage(message).then((response) => {
    if (!response?.ok) throw new Error(response?.error || "扩展请求失败");
    return response.data;
  });
}

function escapeHtml(value) {
  const node = document.createElement("div");
  node.textContent = value || "";
  return node.innerHTML;
}

function formatDate(value) {
  if (!value) return "尚未同步";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

function visibleCreators() {
  const query = $("#search").value.trim().toLocaleLowerCase();
  const filter = $("#status-filter").value;
  const sort = $("#sort").value;
  return creators
    .filter((creator) => {
      if (!creator.displayName.toLocaleLowerCase().includes(query)) return false;
      if (filter === "archived") return creator.trackingStatus === "archived";
      if (creator.trackingStatus !== "active") return false;
      return filter === "completed"
        ? creator.progress.isCompleted
        : !creator.progress.isCompleted;
    })
    .sort((left, right) => {
      if (sort === "name") return left.displayName.localeCompare(right.displayName, "zh-CN");
      if (sort === "progress") {
        return right.progress.completionRate - left.progress.completionRate;
      }
      return String(right.lastInteractedAt).localeCompare(String(left.lastInteractedAt));
    });
}

function render() {
  const list = visibleCreators();
  const grid = $("#creator-grid");
  grid.innerHTML = "";
  $("#empty").hidden = list.length > 0;
  for (const creator of list) {
    const card = document.createElement("article");
    card.className = "creator-card";
    const percent = formatPercent(creator.progress.completionRate);
    const watchedPercent = formatPercent(creator.progress.watchedRate);
    const archived = creator.trackingStatus === "archived";
    const platformLabel =
      creator.platform === "youtube" ? "YouTube archive" : "Bilibili archive";
    card.innerHTML = `
      <div class="card-topline">
        <span class="platform platform--${creator.platform}">${platformLabel}</span>
        <span class="status">${archived ? "已归档" : creator.progress.isCompleted ? "已完成" : "进行中"}</span>
      </div>
      <a class="creator-main" href="${creator.profileUrl}" target="_blank">
        <span class="avatar-shell"><img src="${creator.avatarUrl}" alt=""></span>
        <div>
          <h2>${escapeHtml(creator.displayName)}</h2>
          <span class="video-count">${creator.progress.processedCount} / ${creator.progress.totalCount} 已处理</span>
        </div>
      </a>
      <div class="progress-row"><span>已处理 / 总视频</span><strong>${creator.progress.processedCount} / ${creator.progress.totalCount} · ${percent}</strong></div>
      <div class="progress-row progress-row--secondary"><span>看过 /（想看 + 看过）</span><strong>${creator.progress.watchedCount} / ${creator.progress.watchTargetCount} · ${watchedPercent}</strong></div>
      <div class="film-progress"><div class="progress-bar" style="width:${percent}"></div></div>
      <div class="card-actions">
        <span class="last-active">最近操作 ${formatDate(creator.lastInteractedAt)}</span>
        <button data-id="${creator.platformCreatorId}">
          ${archived ? "恢复档案" : "归档"}
        </button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", async () => {
      await send({
        type:
          creator.trackingStatus === "archived"
            ? "RESTORE_CREATOR"
            : "ARCHIVE_CREATOR",
        platformCreatorId: creator.platformCreatorId,
        platform: creator.platform
      });
      await load();
    });
    grid.append(card);
  }
}

async function load() {
  const [active, archived] = await Promise.all([
    send({ type: "LIST_CREATORS", options: { archived: false } }),
    send({ type: "LIST_CREATORS", options: { archived: true } })
  ]);
  creators = [...active, ...archived];
  $("#active-count").textContent = active.filter(
    (creator) => !creator.progress.isCompleted
  ).length;
  $("#completed-count").textContent = active.filter(
    (creator) => creator.progress.isCompleted
  ).length;
  $("#video-count").textContent = active.reduce(
    (sum, creator) => sum + creator.progress.totalCount,
    0
  );
  render();
}

async function exportData() {
  const payload = await send({ type: "EXPORT_DATABASE" });
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `creator-video-consumption-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function importData(event) {
  const [file] = event.target.files;
  if (!file) return;
  const confirmed = confirm(
    "导入会完整覆盖当前本地数据，且无法撤销。确定继续吗？"
  );
  if (!confirmed) {
    event.target.value = "";
    return;
  }
  try {
    const payload = JSON.parse(await file.text());
    await send({ type: "REPLACE_DATABASE", payload });
    $("#notice").textContent = "导入完成。";
    await load();
  } catch (error) {
    $("#notice").textContent = `导入失败：${error.message}`;
  } finally {
    event.target.value = "";
  }
}

$("#search").addEventListener("input", render);
$("#status-filter").addEventListener("change", render);
$("#sort").addEventListener("change", render);
$("#export").addEventListener("click", exportData);
$("#import").addEventListener("change", importData);

load().catch((error) => {
  $("#notice").textContent = error.message;
});
