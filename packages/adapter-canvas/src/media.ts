import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";

import { loadMedia } from "./assets.js";

export async function showMediaCard(container: HTMLElement, event: AtlasEvent, project: AtlasProject): Promise<void> {
  container.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = event.title;
  title.tabIndex = -1;
  container.append(title);
  if (event.summary) {
    const summary = document.createElement("p");
    summary.textContent = event.summary;
    container.append(summary);
  }
  const media = event.media?.[0];
  if (media) {
    const element = await loadMedia(media);
    element.className = "event-atlas-media";
    container.append(element);
    if (media.credit) {
      const credit = document.createElement("p");
      credit.className = "event-atlas-credit";
      credit.textContent = media.credit;
      container.append(credit);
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
      if (source.url) {
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = source.title;
        item.append(link);
      } else item.textContent = source.title;
      list.append(item);
    }
    container.append(list);
  }
  container.hidden = false;
}
