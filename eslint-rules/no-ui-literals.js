// Custom ESLint rule: every user-visible string must come from src/i18n/bg.ts.
//
// Reports, in files where the rule is enabled:
//  - JSX text that contains letters, e.g. <button>Save</button>
//  - string literals with letters in user-visible JSX attributes
//    (title, aria-label, placeholder, alt, label, ...)
//  - any string or template literal containing Cyrillic (Bulgarian text belongs in bg.ts)
//  - string literals with letters passed to alert/confirm/prompt/toast-like functions

const UI_ATTRIBUTES = new Set([
  'title',
  'alt',
  'label',
  'placeholder',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
]);

const UI_CALLEES = new Set(['alert', 'confirm', 'prompt', 'toast', 'showToast', 'notify']);

const LETTER = /\p{L}/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow hardcoded user-visible strings outside src/i18n/bg.ts' },
    schema: [],
    messages: {
      jsxText: 'Hardcoded UI text "{{text}}". Move it to src/i18n/bg.ts.',
      attribute: 'Hardcoded UI text in "{{name}}". Move it to src/i18n/bg.ts.',
      cyrillic: 'Bulgarian text belongs in src/i18n/bg.ts.',
      call: 'Hardcoded UI text passed to {{name}}(). Move it to src/i18n/bg.ts.',
    },
  },
  create(context) {
    const reported = new Set();
    const report = (node, messageId, data) => {
      if (reported.has(node)) return;
      reported.add(node);
      context.report({ node, messageId, data });
    };

    const literalText = (node) => {
      if (!node) return null;
      if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
      if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked ?? '').join('');
      return null;
    };

    const calleeName = (callee) => {
      if (callee.type === 'Identifier') return callee.name;
      if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
        return callee.property.name;
      }
      return null;
    };

    return {
      JSXText(node) {
        if (LETTER.test(node.value)) report(node, 'jsxText', { text: node.value.trim().slice(0, 40) });
      },
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !UI_ATTRIBUTES.has(node.name.name)) return;
        const value =
          node.value && node.value.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
        const text = literalText(value);
        if (text && LETTER.test(text)) report(value, 'attribute', { name: node.name.name });
      },
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (!name || !UI_CALLEES.has(name)) return;
        const text = literalText(node.arguments[0]);
        if (text && LETTER.test(text)) report(node.arguments[0], 'call', { name });
      },
      Literal(node) {
        if (typeof node.value === 'string' && CYRILLIC.test(node.value)) report(node, 'cyrillic');
      },
      TemplateElement(node) {
        if (CYRILLIC.test(node.value.raw)) report(node, 'cyrillic');
      },
    };
  },
};
