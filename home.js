"use strict";

const reasonMessages = {
  "social-site-blocked": "抖音、微博和小红书已关闭，继续专注今天的学习内容。",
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
let busy = false;
let loadEpoch = 0;

const errors = {
  "invalid-creator-id": "请输入有效 UID 或 space.bilibili.com 个人空间链接。",
  "invalid-creator-name": "请填写 1–80 个字符的显示名称。",
  "creator-exists": "这个 UP 主已在名单中。",
  "not-authorized": "请从扩展自己的学习主页管理名单。",
  "config-error": "无法读取或保存名单，修改未确认生效。请重试；若持续失败，请重新加载扩展。"
};

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.reason || "config-error");
  return response.config;
}

function showError(error) {
  feedback.textContent = errors[error.message] || errors["config-error"];
  feedback.className = "error";
  retry.hidden = false;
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

function setBusy(value) {
  busy = value;
  for (const element of document.querySelectorAll("input, button")) element.disabled = value;
}

async function refresh() {
  const epoch = ++loadEpoch;
  try {
    const config = await send({ type: "GET_CONFIG" });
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
    await send(message);
    if (message.type === "ADD_CREATOR") form.reset();
    feedback.textContent = success;
    feedback.className = "success";
  } catch (error) { showError(error); }
  finally {
    await refresh();
    setBusy(false);
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  mutate({ type: "ADD_CREATOR", input: document.getElementById("creator-input").value, name: document.getElementById("creator-name").value }, "已添加，可以从上方卡片进入学习。");
});
retry.addEventListener("click", refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.creatorConfig) refresh();
});
refresh();
