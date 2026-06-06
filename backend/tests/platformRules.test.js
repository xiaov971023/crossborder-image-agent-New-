import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlatformRuleSnapshot } from '../src/rules/platformRules.js';

test('platform main image rules are platform-specific instead of one-size-fits-all', () => {
  const amazon = getPlatformRuleSnapshot({ platformId: 'amazon' }).imageTypes.main_image;
  const temu = getPlatformRuleSnapshot({ platformId: 'temu' }).imageTypes.main_image;
  const noon = getPlatformRuleSnapshot({ platformId: 'noon' }).imageTypes.main_image;

  assert.equal(amazon.textAllowed, false);
  assert.equal(amazon.background.recommended, 'pure_white');
  assert.equal(amazon.background.strict, true);

  assert.equal(temu.textAllowed, true);
  assert.equal(temu.background.recommended, 'clean_neutral_or_light_commercial');
  assert.equal(temu.product.allowProps, true);
  assert.ok(temu.notes.includes('confirmed selling points'));

  assert.equal(noon.textAllowed, false);
  assert.equal(noon.background.recommended, 'pure_white');
  assert.equal(noon.file.recommendedWidth, 1500);
  assert.equal(noon.file.recommendedHeight, 2000);
  assert.equal(noon.recommendedSize, '1500x2000');
});
