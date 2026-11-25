import { Value } from "@sinclair/typebox/value";

import { ProjectSchema, type AtlasProject } from "./project-schema.js";
import { projectTimeMillis } from "./time-grammar.js";

export type ValidationResult =
  | { ok: true; project: AtlasProject }
  | { ok: false; errors: string[] };

// Cross-field rules that a JSON Schema cannot express. They run only after the
// structural check passes, so every value read here is already the right shape
// and every time string already matches the `parseTime` grammar.
function semanticErrors(project: AtlasProject): string[] {
  const errors: string[] = [];

  const start = projectTimeMillis(project.time.start)!;
  const end = projectTimeMillis(project.time.end)!;
  if (start > end) errors.push("/time/start: must not be after /time/end");

  project.events.forEach((event, i) => {
    if (event.endTime === undefined) return;
    if (projectTimeMillis(event.endTime)! < projectTimeMillis(event.time)!) {
      errors.push(`/events/${i}/endTime: must not precede /events/${i}/time`);
    }
  });

  const sceneIds = new Set<string>();
  (project.story?.scenes ?? []).forEach((scene, i) => {
    if (sceneIds.has(scene.id)) errors.push(`/story/scenes/${i}/id: scene id ${JSON.stringify(scene.id)} is duplicated`);
    sceneIds.add(scene.id);
  });

  const layerIds = new Set<string>();
  project.layers.forEach((layer, i) => {
    if (layerIds.has(layer.id)) errors.push(`/layers/${i}/id: layer id ${JSON.stringify(layer.id)} is duplicated`);
    layerIds.add(layer.id);
  });

  return errors;
}

export function validateProject(value: unknown): ValidationResult {
  if (!Value.Check(ProjectSchema, value)) {
    return {
      ok: false,
      errors: [...Value.Errors(ProjectSchema, value)].map((error) => `${error.path || "/"}: ${error.message}`),
    };
  }
  const errors = semanticErrors(value);
  if (errors.length) return { ok: false, errors };
  return { ok: true, project: value };
}
