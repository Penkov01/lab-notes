import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import tseslint from 'typescript-eslint';
import rule from './no-ui-literals.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('no-ui-literals', rule, {
  valid: [
    { code: 'const a = <button aria-label={bg.common.close}>{bg.common.save}</button>;' },
    { code: 'const a = <div className="toolbar" data-testid="x" role="group" />;' },
    { code: "const locale = 'bg-BG'; const t = `#/a/${id}`;" },
    { code: 'const a = <span>{count} · {total}</span>;' },
    { code: "console.error('db failed', err);" },
  ],
  invalid: [
    { code: 'const a = <button>Save</button>;', errors: [{ messageId: 'jsxText' }] },
    { code: 'const a = <button>Запази</button>;', errors: [{ messageId: 'jsxText' }] },
    { code: 'const a = <button title="Close" />;', errors: [{ messageId: 'attribute' }] },
    { code: "const a = <input placeholder={'Search'} />;", errors: [{ messageId: 'attribute' }] },
    { code: "const a = <img alt={`Photo`} />;", errors: [{ messageId: 'attribute' }] },
    { code: "const msg = 'Здравей';", errors: [{ messageId: 'cyrillic' }] },
    { code: 'const msg = `Здравей, ${name}`;', errors: [{ messageId: 'cyrillic' }] },
    { code: "window.confirm('Are you sure?');", errors: [{ messageId: 'call' }] },
    { code: "toast('Saved');", errors: [{ messageId: 'call' }] },
  ],
});
