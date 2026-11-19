"use strict";

const reasonMessages = {
  "social-site-blocked": "抖音、微博和小红书已关闭，继续专注今天的学习内容。",
  "author-not-allowed": "刚才的视频不属于允许的三个账号，已为你返回学习主页。",
  "profile-not-allowed": "刚才的个人空间不在允许名单中，已为你返回学习主页。",
  "page-not-allowed": "B 站首页、热门、搜索、直播和番剧等入口已关闭。",
  "api-timeout": "暂时无法确认视频作者，已按安全规则拦截。",
  "api-http-error": "B 站作者查询暂时不可用，已按安全规则拦截。",
  "api-error": "暂时无法确认视频作者，已按安全规则拦截。",
  "author-unavailable": "没有取得可靠的作者信息，视频已被拦截。",
  "invalid-video-id": "视频编号无效，页面已被拦截。",
  "extension-communication-error": "扩展暂时无法完成校验，页面已被拦截。",
  "internal-error": "扩展校验出现异常，页面已被拦截。"
};

const reason = new URLSearchParams(window.location.search).get("reason");
const status = document.getElementById("status");

if (reason && reasonMessages[reason]) {
  status.textContent = reasonMessages[reason];
  status.classList.add("blocked");
}
