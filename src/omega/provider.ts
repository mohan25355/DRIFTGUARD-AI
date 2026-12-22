import {
  AnthropicMessagesProvider,
  ChatCompletionsCompatibleProvider,
  ProviderRegistry
} from "@future-agi/omega-core";
import type { DriftGuardConfig } from "../config/env.js";

export interface ModelProviderBinding {
  registry: ProviderRegistry;
  modelId: string;
  isLiveLlm: boolean;
  providerNote: string;
}

/**
 * Registers an honest Omega model provider.
 * When a real LLM provider key is configured, registers the matching official Omega provider.
 * When no external LLM key is configured, registers a deterministic local tool-summary provider
 * (clearly labeled `local-deterministic` — never masquerading as a live cloud LLM).
 */
export function createOmegaModelProvider(config: DriftGuardConfig): ModelProviderBinding {
  const registry = new ProviderRegistry();
  const requested = config.omega.liveModel.trim();

  if (requested.startsWith("openai:") && process.env.OPENAI_API_KEY) {
    const model = requested.slice("openai:".length);
    registry.register(
      new ChatCompletionsCompatibleProvider({
        id: requested,
        apiKey: process.env.OPENAI_API_KEY,
        baseUrl: "https://api.openai.com/v1",
        model
      } as never)
    );
    return {
      registry,
      modelId: requested,
      isLiveLlm: true,
      providerNote: `Live OpenAI model (${requested}) via Omega ChatCompletionsCompatibleProvider`
    };
  }

  if (requested.startsWith("anthropic:") && process.env.ANTHROPIC_API_KEY) {
    const model = requested.slice("anthropic:".length);
    registry.register(
      new AnthropicMessagesProvider({
        id: requested,
        apiKey: process.env.ANTHROPIC_API_KEY,
        model
      } as never)
    );
    return {
      registry,
      modelId: requested,
      isLiveLlm: true,
      providerNote: `Live Anthropic model (${requested}) via Omega AnthropicMessagesProvider`
    };
  }

  // Deterministic local synthesizer for structured handoff messages when no LLM API key is configured.
  const localId = "local-deterministic-summary";
  registry.register({
    id: localId,
    supports: ["text"],
    generate: async (request: { messages: { role: string; content: string }[] }) => {
      const lastUser = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
      return {
        content: `[deterministic-local-summary] ${lastUser.slice(0, 600)}`,
        finishReason: "stop"
      };
    }
  } as never);

  return {
    registry,
    modelId: localId,
    isLiveLlm: false,
    providerNote: "Deterministic local summary provider (no live LLM API key configured for Omega agent text step; all tool steps execute live code)."
  };
}
