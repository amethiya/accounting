/**
 * ESLint rule: forbid raw colour values in application code.
 *
 * HANDOFF §7.3 — "No hard-coded colours anywhere: no hex values, no `blue-500`,
 * no inline colour styles." Every colour must arrive through a CSS custom
 * property generated from a brand JSON file, so that adding a white-label
 * partner is one JSON file and nothing else.
 *
 * Applies to string literals and template literals in `backend/**`, `frontend/**`, `admin/**` and
 * `packages/ui/**`. `packages/theme/**` is exempt: mechanism and test fixtures only;
 * palettes live in each portal's `src/app/theme/brands/` (T-0311 WP-F).
 */

const HEX = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const FUNCTIONAL = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\s*\(/;
const TAILWIND_PALETTE =
  /\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret|divide|placeholder)-(?:slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;

function check(context, node, value) {
  if (typeof value !== 'string' || value.length === 0) return;

  if (HEX.test(value)) {
    context.report({ node, messageId: 'hex', data: { value } });
    return;
  }
  if (FUNCTIONAL.test(value)) {
    context.report({ node, messageId: 'functional', data: { value } });
    return;
  }
  if (TAILWIND_PALETTE.test(value)) {
    context.report({ node, messageId: 'palette', data: { value } });
  }
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow raw colour values; use semantic theme tokens instead (HANDOFF §7.3).',
    },
    schema: [],
    messages: {
      hex: 'Raw hex colour "{{value}}" is not allowed. Use a semantic token (e.g. bg-primary, border-border) backed by a CSS variable from packages/theme.',
      functional:
        'Raw colour function in "{{value}}" is not allowed. Use a semantic token backed by a CSS variable from packages/theme.',
      palette:
        'Tailwind palette class "{{value}}" is not allowed — it hard-codes a colour. Use a semantic token (bg-primary, text-muted, border-border).',
    },
  },
  create(context) {
    return {
      Literal(node) {
        check(context, node, node.value);
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};
