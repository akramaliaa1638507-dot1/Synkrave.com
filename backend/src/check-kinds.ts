import { assertKindGenerationReady } from "./lib/kind-tools";
import { TEMPLATE_CATEGORIES } from "./config/templates";
import { BLUEPRINT_KINDS } from "./db";

/**
 * Run before every deploy: `npm run check:kinds`. Exits non-zero if any category's tool schema,
 * system prompt or patch registry disagree, or if the template categories and blueprint kinds
 * have drifted apart (generate.ts passes template.category straight through as the kind).
 */
const categoryIds = TEMPLATE_CATEGORIES.map((category) => category.id)
  .sort()
  .join(",");
const kindIds = [...BLUEPRINT_KINDS].sort().join(",");
if (categoryIds !== kindIds) {
  console.error(`Template categories (${categoryIds}) do not match blueprint kinds (${kindIds}).`);
  process.exit(1);
}

assertKindGenerationReady();
console.log("kind generation ready:", kindIds);
