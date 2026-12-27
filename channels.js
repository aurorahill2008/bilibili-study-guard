"use strict";
(() => {
  const form = document.getElementById("channel-form");
  const list = document.getElementById("channels");
  const feedback = document.getElementById("channel-feedback");
  async function update(message = { type: "GET_CHANNELS" }) {
    try {
      const response = await chrome.runtime.sendMessage(message);
      if (!response?.ok) {
        feedback.textContent = response?.reason === "creator-exists" ? "这个频道已经在名单中。" : "无法确认频道，请检查链接或使用 UC 开头的频道 ID。";
        return;
      }
      list.replaceChildren();
      if (!response.items.length) list.textContent = "名单为空，所有 YouTube 视频均被拦截。";
      for (const item of response.items) {
        const card = document.createElement("article");
        card.className = "creator-card";
        const link = document.createElement("a");
        link.href = "https://www.youtube.com/channel/" + encodeURIComponent(item.id) + "/videos";
        link.className = "creator";
        const title = document.createElement("strong");
        title.textContent = item.name;
        const id = document.createElement("small");
        id.textContent = item.id;
        link.append(title, id);
        const actions = document.createElement("div");
        actions.className = "card-actions";
        const remove = document.createElement("button");
        remove.className = "remove";
        remove.textContent = "移除频道";
        remove.onclick = () => {
          if (confirm("移除 " + item.name + "？")) update({ type: "REMOVE_CHANNEL", id: item.id });
        };
        actions.append(remove);
        card.append(link, actions);
        list.append(card);
      }
      if (message.type === "ADD_CHANNEL") {
        form.reset();
        feedback.textContent = "频道已加入白名单。";
      } else if (message.type === "REMOVE_CHANNEL") feedback.textContent = "已移除频道。";
    } catch { feedback.textContent = "无法读取频道，请重新加载扩展。"; }
  }
  form.onsubmit = async event => {
    event.preventDefault();
    feedback.textContent = "正在核实频道…";
    await update({ type: "ADD_CHANNEL", input: form.elements.channel.value, name: form.elements.label.value });
  };
  chrome.storage.onChanged.addListener(changes => { if (changes.youtubeChannels) update(); });
  update();
})();
