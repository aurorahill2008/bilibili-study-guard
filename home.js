"use strict";

const reasonMessages = {
  "youtube-blocked": "仅允许白名单频道的普通视频和直播。Shorts、非名单内容和无法核验的视频已拦截。",
  "pause-expired": "暂停时间已结束，已恢复学习守护。",
  "social-site-blocked": "Instagram、X、抖音、微博和小红书已关闭，继续专注今天的学习内容。",
  "author-not-allowed": "刚才的视频作者不在学习名单中，已为你返回学习主页。",
  "profile-not-allowed": "刚才的个人空间不在允许名单中，已为你返回学习主页。",
  "page-not-allowed": "B 站首页、热门、搜索、直播和番剧等入口已关闭。",
  "api-timeout": "暂时无法确认视频作者，已按安全规则拦截。",
  "api-http-error": "B 站作者查询暂时不可用，已按安全规则拦截。",
  "api-error": "暂时无法确认视频作者，已按安全规则拦截。",
  "author-unavailable": "没有取得可靠的作者信息，视频已被拦截。",
  "invalid-video-id": "视频编号无效，页面已被拦截。",
  "extension-communication-error": "扩展暂时无法完成校验，页面已被拦截。",
  "internal-error": "扩展校验出现异常，页面已被拦截。",
  "config-error": "无法读取学习名单，已默认拦截。请尝试重新读取或重新加载扩展。",
  "config-changing": "名单正在更新，请从学习主页重新进入视频。"
};

const reason = new URLSearchParams(window.location.search).get("reason");
const status = document.getElementById("status");

if (reason && reasonMessages[reason]) {
  status.textContent = reasonMessages[reason];
  status.classList.add("blocked");
}

const list = document.getElementById("creators");
const form = document.getElementById("add-form");
const feedback = document.getElementById("feedback");
const retry = document.getElementById("retry");
const focusForm = document.getElementById("focus-form");
const focusEnabled = document.getElementById("focus-enabled");
const focusStart = document.getElementById("focus-start");
const focusEnd = document.getElementById("focus-end");
const focusSave = document.getElementById("focus-save");
const focusFeedback = document.getElementById("focus-feedback");
const focusStatus = document.getElementById("focus-status");
const focusBadge = document.getElementById("focus-badge");
const pauseButton = document.getElementById("pause-bilibili");
const resumeButton = document.getElementById("resume-bilibili");
let busy = false;
let loadEpoch = 0;
let focusEpoch = 0;
let focusState = null;
let focusDirty = false;

const errors = {
  "invalid-creator-id": "请输入有效 UID 或 space.bilibili.com 个人空间链接。",
  "invalid-creator-name": "请填写 1–80 个字符的显示名称。",
  "creator-exists": "这个 UP 主已在名单中。",
  "not-authorized": "请从扩展自己的学习主页管理名单。",
  "config-error": "无法读取或保存名单，修改未确认生效。请重试；若持续失败，请重新加载扩展。"
};

const focusErrors = {
  "invalid-schedule": "请填写有效的开始和结束时间；开始时间不能等于结束时间。",
  "schedule-locked": "专注进行中，结束后才能修改定时；当前专注时段不能暂停。",
  "pause-unavailable": "当前在专注时段或尚未设置定时，暂时不能使用暂停。",
  "pause-used": "本次非专注时段已经使用过暂停。",
  "already-paused": "两站已经处于暂停状态。",
  "not-paused": "当前没有正在进行的暂停。",
  "not-authorized": "请从扩展自己的学习主页管理专注定时。",
  "focus-config-error": "无法读取专注定时，请尝试重新读取或重新加载扩展。",
  "config-error": "无法读取或保存专注定时，请重试。"
};

async function request(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response) throw new Error("config-error");
  return response;
}

async function sendConfig(message) {
  const response = await request(message);
  if (!response.ok) throw new Error(response.reason || "config-error");
  return response.config;
}

async function sendFocus(message) {
  const response = await request(message);
  if (!response.ok) throw new Error(response.reason || "config-error");
  return response.focus;
}

function showError(error) {
  feedback.textContent = errors[error.message] || errors["config-error"];
  feedback.className = "error";
  retry.hidden = false;
}

function showFocusError(error) {
  focusFeedback.textContent = focusErrors[error.message] || focusErrors["focus-config-error"];
  focusFeedback.className = "error";
  retry.hidden = false;
}

function showFocusSuccess(message) {
  focusFeedback.textContent = message;
  focusFeedback.className = "success";
}

function render(config) {
  list.replaceChildren();
  document.getElementById("count").textContent = `${config.creators.length} 位 UP 主`;
  document.getElementById("empty").hidden = config.creators.length !== 0;
  for (const creator of config.creators) {
    const card = document.createElement("article");
    card.className = "creator-card";
    const link = document.createElement("a");
    link.className = "creator";
    link.href = `https://space.bilibili.com/${creator.id}/upload/video`;
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "学习入口 →";
    const name = document.createElement("strong");
    name.textContent = creator.name;
    const uid = document.createElement("small");
    uid.textContent = `UID ${creator.id}`;
    link.append(badge, name, uid);
    const actions = document.createElement("div");
    actions.className = "card-actions";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "移除";
    remove.setAttribute("aria-label", `移除 ${creator.name}`);
    remove.disabled = busy;
    remove.addEventListener("click", () => {
      actions.replaceChildren();
      const prompt = document.createElement("span");
      prompt.textContent = "移除后将拦截其视频。";
      const yes = document.createElement("button");
      yes.type = "button";
      yes.className = "remove";
      yes.textContent = "确认移除";
      const no = document.createElement("button");
      no.type = "button";
      no.textContent = "取消";
      no.addEventListener("click", () => actions.replaceChildren(remove));
      yes.addEventListener("click", () => mutate({ type: "REMOVE_CREATOR", id: creator.id }, "已移除，该作者的视频和空间将被拦截。"));
      actions.append(prompt, yes, no);
    });
    actions.append(remove);
    card.append(link, actions);
    list.append(card);
  }
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatClock(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil((milliseconds || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function setBusy(value) {
  busy = value;
  for (const element of document.querySelectorAll("input, button")) element.disabled = value;
  if (focusState) renderFocus(focusState, false);
}

function renderFocus(state, syncForm = true) {
  focusState = state;
  if (syncForm) {
    focusEnabled.checked = state.enabled;
    focusStart.value = state.start || "";
    focusEnd.value = state.end || "";
  }
  focusBadge.className = "focus-badge";

  if (state.paused) {
    focusBadge.textContent = "两站暂停中";
    focusBadge.classList.add("paused");
    focusStatus.textContent = `两站暂停中，剩余 ${formatClock(state.pauseRemainingMs)}；本次非专注时段暂停次数已使用，娱乐网站仍被拦截。`;
  } else if (state.active) {
    focusBadge.textContent = "专注中";
    focusBadge.classList.add("active");
    focusStatus.textContent = `专注进行中，剩余 ${formatClock(state.remainingMs)}；专注时段不能暂停，结束后才能获得缓冲。`;
  } else if (!state.enabled) {
    focusBadge.textContent = "已关闭";
    focusStatus.textContent = "定时已关闭；当前仍执行现有白名单守护。";
  } else if (!state.configured) {
    focusBadge.textContent = "待设置";
    focusStatus.textContent = "定时已开启；请设置每天的专注开始和结束时间，设置后才会生效。";
  } else {
    focusBadge.textContent = "非专注时段";
    focusStatus.textContent = `每天 ${state.start}–${state.end}；当前不在专注时段，${state.pauseUsed ? "本次非专注时段暂停次数已用完。" : "可暂停两站 10 分钟。"}`;
  }

  const editable = state.editable && !busy;
  focusEnabled.disabled = !editable;
  focusStart.disabled = !editable;
  focusEnd.disabled = !editable;
  focusSave.disabled = !editable;

  pauseButton.hidden = true;
  resumeButton.hidden = true;
  if (state.paused) {
    resumeButton.hidden = false;
    resumeButton.disabled = busy;
    resumeButton.textContent = `立即恢复守护（${formatClock(state.pauseRemainingMs)}）`;
  } else if (!state.active && state.enabled && state.configured) {
    pauseButton.hidden = false;
    pauseButton.disabled = busy || !state.canPause;
    pauseButton.textContent = state.pauseUsed ? "本次非专注时段暂停次数已用完" : "暂停两站 10 分钟";
  }
}

async function refreshFocus() {
  const epoch = ++focusEpoch;
  try {
    const state = await sendFocus({ type: "GET_FOCUS_STATE" });
    if (epoch !== focusEpoch) return;
    renderFocus(state, !focusDirty);
  } catch (error) {
    if (epoch !== focusEpoch) return;
    focusBadge.className = "focus-badge";
    focusBadge.textContent = "读取失败";
    focusStatus.textContent = "无法读取专注定时，请重试。";
    showFocusError(error);
  }
}

async function refresh() {
  const epoch = ++loadEpoch;
  try {
    const config = await sendConfig({ type: "GET_CONFIG" });
    if (epoch !== loadEpoch) return;
    render(config);
    retry.hidden = true;
  } catch (error) {
    if (epoch !== loadEpoch) return;
    list.replaceChildren();
    document.getElementById("count").textContent = "读取失败";
    document.getElementById("empty").hidden = true;
    showError(error);
  }
}

async function mutate(message, success) {
  if (busy) return;
  setBusy(true);
  loadEpoch++;
  try {
    await sendConfig(message);
    if (message.type === "ADD_CREATOR") form.reset();
    feedback.textContent = success;
    feedback.className = "success";
  } catch (error) {
    showError(error);
  } finally {
    await refresh();
    setBusy(false);
  }
}

async function mutateFocus(message, success) {
  if (busy) return;
  setBusy(true);
  focusEpoch++;
  try {
    const next = await sendFocus(message);
    focusDirty = false;
    renderFocus(next);
    showFocusSuccess(success);
  } catch (error) {
    showFocusError(error);
  } finally {
    setBusy(false);
    if (focusState) renderFocus(focusState, !focusDirty);
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  mutate({ type: "ADD_CREATOR", input: document.getElementById("creator-input").value, name: document.getElementById("creator-name").value }, "已添加，可以从上方卡片进入学习。");
});

for (const element of [focusEnabled, focusStart, focusEnd]) {
  element.addEventListener("input", () => { focusDirty = true; });
  element.addEventListener("change", () => { focusDirty = true; });
}

focusForm.addEventListener("submit", event => {
  event.preventDefault();
  mutateFocus({
    type: "SET_FOCUS_SCHEDULE",
    enabled: focusEnabled.checked,
    start: focusStart.value,
    end: focusEnd.value
  }, "定时已保存；每天会按此时间进入专注状态。");
});

pauseButton.addEventListener("click", () => {
  if (!window.confirm("暂停两站 10 分钟？本次非专注时段只能使用一次。")) return;
  mutateFocus({ type: "PAUSE_BILIBILI" }, "两站已暂停 10 分钟；Instagram、X、抖音、微博、小红书仍会拦截。暂停结束或进入专注时段时自动恢复。");
});

resumeButton.addEventListener("click", () => {
  mutateFocus({ type: "RESUME_BILIBILI" }, "已恢复守护，本次非专注时段暂停次数不会返还。");
});

retry.addEventListener("click", () => {
  refresh();
  refreshFocus();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.creatorConfig) refresh();
  if (changes.focusSchedule || changes.focusPause) refreshFocus();
});

refresh();
refreshFocus();
setInterval(() => {
  if (!document.hidden) refreshFocus();
}, 1000);
