import { TypeCompiler } from "@sinclair/typebox/compiler";

import { ProjectSchema, type AtlasProject } from "./project-schema.js";

const compiled = TypeCompiler.Compile(ProjectSchema);

export type ValidationResult =
  | { ok: true; project: AtlasProject }
  | { ok: false; errors: string[] };

export function validateProject(value: unknown): ValidationResult {
  if (compiled.Check(value)) return { ok: true, project: value as AtlasProject };
  return {
    ok: false,
    errors: [...compiled.Errors(value)].map((error) => `${error.path || "/"}: ${error.message}`),
  };
}
