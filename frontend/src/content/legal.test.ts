import assert from 'node:assert/strict';
import test from 'node:test';

import { PRIVACY_SECTIONS, TERMS_SECTIONS } from './legal';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from './support';

const allCopy = [...TERMS_SECTIONS, ...PRIVACY_SECTIONS]
  .flatMap((section) => [...section.paragraphs, ...(section.bullets ?? [])])
  .join('\n');

test('support address is a mailto link', () => {
  assert.equal(SUPPORT_EMAIL, 'alifmgdi@gmail.com');
  assert.equal(SUPPORT_MAILTO, 'mailto:alifmgdi@gmail.com');
});

test('legal copy names the support address instead of a vague promise', () => {
  assert.doesNotMatch(allCopy, /contact details (published )?on the waytowalk website/);
  for (const id of ['contact-terms', 'rights', 'changes']) {
    const section = [...TERMS_SECTIONS, ...PRIVACY_SECTIONS].find((entry) => entry.id === id);
    assert.ok(section, id);
    assert.ok(section.paragraphs.some((p) => p.includes(SUPPORT_EMAIL)), id);
  }
});
