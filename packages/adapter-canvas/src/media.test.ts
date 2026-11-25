import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { minimalProject, type AtlasEvent, type AtlasProject } from "@event-atlas/schema";

import { loadMedia } from "./assets.js";
import { showMediaCard } from "./media.js";
import { installTestDom, TestElement } from "../test/test-dom.js";

vi.mock("./assets.js", () => ({ loadMedia: vi.fn() }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function mediaElement(label: string): HTMLImageElement {
  const element = new TestElement("img");
  element.dataset.label = label;
  return element as unknown as HTMLImageElement;
}

function eventWithMedia(id: string): AtlasEvent {
  return {
    id,
    time: "2020-06-01",
    type: "moment",
    title: `${id} title`,
    summary: `${id} summary`,
    media: [{ type: "image", src: `${id}.jpg`, credit: `${id} credit` }],
    sourceIds: ["source"],
  };
}

function projectWithSource(url?: string): AtlasProject {
  const project = minimalProject();
  project.sources.push({ id: "source", title: "Source title", url });
  return project;
}

beforeEach(() => {
  installTestDom();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("showMediaCard", () => {
  test("commits only the current selection when an older media load finishes last", async () => {
    const container = new TestElement("aside") as unknown as HTMLElement;
    container.hidden = true;
    const existing = document.createElement("h3");
    existing.textContent = "Existing event";
    container.append(existing);

    const older = deferred<HTMLImageElement | HTMLVideoElement>();
    const newer = deferred<HTMLImageElement | HTMLVideoElement>();
    vi.mocked(loadMedia).mockImplementation((ref) => ref.src === "older.jpg" ? older.promise : newer.promise);
    const selection = { current: 1 };
    const project = projectWithSource("https://example.com/source");

    const olderRequest = showMediaCard(container, eventWithMedia("older"), project, selection);
    expect(container.textContent).toBe("Existing event");
    expect(container.hidden).toBe(true);

    selection.current = 2;
    const newerRequest = showMediaCard(container, eventWithMedia("newer"), project, selection);
    expect(container.textContent).toBe("Existing event");
    expect(container.hidden).toBe(true);

    newer.resolve(mediaElement("newer"));
    await newerRequest;
    expect(container.querySelector("h3")?.textContent).toBe("newer title");
    expect(container.querySelector("img")?.dataset.label).toBe("newer");
    expect(container.hidden).toBe(false);

    older.resolve(mediaElement("older"));
    await olderRequest;
    expect(container.querySelector("h3")?.textContent).toBe("newer title");
    expect(container.querySelector("img")?.dataset.label).toBe("newer");
    expect(container.textContent).not.toContain("older");
  });

  test("keeps event details and sources when media loading rejects", async () => {
    const container = new TestElement("aside") as unknown as HTMLElement;
    container.hidden = true;
    vi.mocked(loadMedia).mockRejectedValue(new Error("media unavailable"));

    await expect(showMediaCard(container, eventWithMedia("event"), projectWithSource("/archive/source")))
      .resolves.toBeUndefined();

    expect(container.hidden).toBe(false);
    expect(container.querySelector("h3")?.textContent).toBe("event title");
    expect(container.textContent).toContain("event summary");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("媒体加载失败");
    expect(container.querySelector("a")?.href).toBe("/archive/source");
    expect(container.textContent).toContain("Source title");
  });

  test.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "mailto:someone@example.com",
    "http://[",
  ])("renders unsafe source URL %s as plain text", async (url) => {
    const container = new TestElement("aside") as unknown as HTMLElement;
    const event = eventWithMedia("event");
    event.media = [];

    await showMediaCard(container, event, projectWithSource(url));

    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.querySelector("li")?.textContent).toBe(`Source title (${url})`);
  });

  test.each([
    "/archive/source",
    "../archive/source",
    "https://example.com/source",
    "http://example.com/source",
    "//example.com/source",
  ])("keeps safe source URL %s as a link", async (url) => {
    const container = new TestElement("aside") as unknown as HTMLElement;
    const event = eventWithMedia("event");
    event.media = [];

    await showMediaCard(container, event, projectWithSource(url));

    const link = container.querySelector("a");
    expect(link?.href).toBe(url);
    expect(link?.textContent).toBe("Source title");
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noreferrer");
  });
});
