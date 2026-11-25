import type { ControllerFrame } from "@event-atlas/core";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const char of Array.from(text)) {
    if (line && ctx.measureText(line + char).width > maxWidth) {
      lines.push(line);
      line = char;
    } else line += char;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawNarrativeOverlay(ctx: CanvasRenderingContext2D, frame: ControllerFrame, view: ViewTransform, theme: AtlasTheme): void {
  const gradient = ctx.createLinearGradient(0, view.height * 0.7, 0, view.height);
  gradient.addColorStop(0, "rgba(3,7,11,0)");
  gradient.addColorStop(1, theme.panel);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, view.height * 0.7, view.width, view.height * 0.3);
  ctx.save();
  ctx.fillStyle = theme.accent;
  ctx.font = `600 12px ${theme.font}`;
  ctx.fillText(frame.scene.title ?? "Event Atlas", 24, view.height - 92);
  if (frame.scene.subtitle) {
    ctx.fillStyle = theme.muted;
    ctx.font = `400 14px ${theme.font}`;
    ctx.fillText(frame.scene.subtitle, 24, view.height - 76);
  }
  ctx.fillStyle = theme.text;
  ctx.font = `600 20px ${theme.font}`;
  const caption = frame.scene.caption ?? "";
  const captionTop = frame.scene.subtitle ? view.height - 56 : view.height - 64;
  wrap(ctx, caption, view.width - 48).slice(0, 2).forEach((line, i) => ctx.fillText(line, 24, captionTop + i * 24));
  ctx.fillStyle = theme.muted;
  ctx.font = `400 11px ${theme.font}`;
  ctx.fillText(new Date(frame.projectTime).toISOString().slice(0, 10), 24, view.height - 18);
  ctx.restore();
}
