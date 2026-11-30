import type { CreativeProvider, StructuredRequest, StructuredResult } from "./types";
import { ProviderError } from "./types";

/**
 * Offline deterministic provider for development and automated tests.
 * Every result it produces is stored with provider = MOCK and labelled "Mock" in the UI.
 */
export class MockCreativeProvider implements CreativeProvider {
  readonly id = "MOCK" as const;
  readonly model = "mock-creative-v1";
  readonly supportsImages = false;
  readonly isPaid = false;
  readonly notConfiguredReason = null;

  async generate(request: StructuredRequest): Promise<StructuredResult> {
    if (!request.mock) throw new ProviderError("EMPTY", "Mock provider has no generator for this request");
    return { text: JSON.stringify(request.mock()), model: this.model, inputTokens: null, outputTokens: null };
  }
}
