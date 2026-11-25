import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";

import { loadMedia } from "./assets.js";

function isSafeSourceUrl(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const url = new URL(value, "https://event-atlas.invalid/");
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function showMediaCard(
  container: HTMLElement,
  event: AtlasEvent,
  project: AtlasProject,
  selection?: { current: number },
): Promise<void> {
  const version = selection?.current;
  const content = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = event.title;
  title.tabIndex = -1;
  content.append(title);
  if (event.summary) {
    const summary = document.createElement("p");
    summary.textContent = event.summary;
    content.append(summary);
  }
  const media = event.media?.[0];
  if (media) {
    try {
      const element = await loadMedia(media);
      element.className = "event-atlas-media";
      content.append(element);
    } catch {
      const error = document.createElement("p");
      error.className = "event-atlas-media-error";
      error.setAttribute("role", "alert");
      error.textContent = "媒体加载失败，请稍后重试。";
      content.append(error);
    }
    if (media.credit) {
      const credit = document.createElement("p");
      credit.className = "event-atlas-credit";
      credit.textContent = media.credit;
      content.append(credit);
    }
  }
  const sources = (event.sourceIds ?? []).flatMap((id) => {
    const source = project.sources.find((item) => item.id === id);
    return source ? [source] : [];
  });
  if (sources.length) {
    const list = document.createElement("ul");
    list.className = "event-atlas-sources";
    for (const source of sources) {
      const item = document.createElement("li");
      if (source.url && isSafeSourceUrl(source.url)) {
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = source.title;
        item.append(link);
      } else {
        item.textContent = source.url ? `${source.title} (${source.url})` : source.title;
      }
      list.append(item);
    }
    content.append(list);
  }
  if (selection && selection.current !== version) return;
  container.replaceChildren(...content.childNodes);
  container.hidden = false;
}
