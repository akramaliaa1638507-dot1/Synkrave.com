/**
 * A REAL call to every runnable model, through the same helper the app uses. Costs a few cents at most.
 * Run by hand only (.github/workflows/model-smoke.yml): the normal tests fake the provider, so they cannot
 * see a request the provider rejects.
 */
import Anthropic from "@anthropic-ai/sdk";
import { MODELS, getRunnableModel } from "../src/config/models";
import { callForTool } from "../src/lib/tool-call";

const client = new Anthropic({ timeout: 100_000, maxRetries: 0 });
let failed = 0;

for (const entry of MODELS) {
  const model = getRunnableModel(entry.id);
  if (model === undefined) continue;
  try {
    const message = await callForTool(
      {
        model: model.apiModelId,
        max_tokens: 2000,
        messages: [{ role: "user", content: "Send back the word ready." }],
        tools: [
          {
            name: "send_word",
            description: "Send back one word.",
            input_schema: { type: "object", properties: { word: { type: "string" } }, required: ["word"] },
          },
        ],
        tool_choice: { type: "tool", name: "send_word" },
      },
      (params) => client.messages.stream(params).finalMessage(),
    );
    const ok = message.content.some((block) => block.type === "tool_use");
    if (!ok) failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${model.apiModelId} stop=${message.stop_reason} out=${message.usage.output_tokens}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${model.apiModelId} ${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}`);
  }
}

process.exit(failed === 0 ? 0 : 1);
