import { Value } from "@sinclair/typebox/value";

import { ProjectSchema, type AtlasProject } from "./project-schema.js";

export type ValidationResult =
  | { ok: true; project: AtlasProject }
  | { ok: false; errors: string[] };

export function validateProject(value: unknown): ValidationResult {
  if (Value.Check(ProjectSchema, value)) return { ok: true, project: value };
  return {
    ok: false,
    errors: [...Value.Errors(ProjectSchema, value)].map((error) => `${error.path || "/"}: ${error.message}`),
  };
}
