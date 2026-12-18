import { generateCode } from "./codegen";
import type { RequestDraft } from "./types";

type EnvVarLike = { key: string; value: string; enabled: boolean };

/** Builds a cURL command for the draft, resolving environment and dynamic variables. */
export function buildCurlCommand(
  draft: RequestDraft,
  envVars: EnvVarLike[] = [],
): string {
  return generateCode("curl", draft, envVars);
}
