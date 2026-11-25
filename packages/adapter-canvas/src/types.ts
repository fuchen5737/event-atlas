import type { ControllerEvent, ControllerFrame } from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";
import type { AtlasTheme } from "./theme.js";

export type AtlasEventName = ControllerEvent | "select";
export type AtlasThemeInput = Partial<AtlasTheme>;

export interface CreateAtlasOptions {
  project: AtlasProject;
  mode?: "story" | "explore";
  controls?: boolean;
  reduceMotion?: boolean;
  theme?: AtlasThemeInput;
}

export interface AtlasInstance {
  readonly ready: Promise<void>;
  readonly duration: number;
  readonly playing: boolean;
  readonly frame: ControllerFrame;
  readonly visibleFrame: ControllerFrame;
  readonly mode: "story" | "explore";
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  seekProject(time: string | number): void;
  setLayers(ids: string[]): void;
  setMode(mode: "story" | "explore"): void;
  on(event: AtlasEventName, handler: (payload: unknown) => void): () => void;
  destroy(): void;
}
