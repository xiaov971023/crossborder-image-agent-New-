import test from 'node:test';
import assert from 'node:assert/strict';
import { createImagePlans } from '../src/prompts/imagePromptFactory.js';
import { getPlatformRuleSnapshot } from '../src/rules/platformRules.js';

function target(platformId = 'amazon') {
  const rulesSnapshot = getPlatformRuleSnapshot({ platformId });
  return {
    id: `${platformId}-US-English-electronics_storage`,
    platformId,
    platformName: rulesSnapshot.platformName,
    site: 'US',
    language: 'English',
    categoryId: 'electronics_storage',
    rulesSnapshot
  };
}

test('image planning creates 1 main image and 9 carousel images before SKU variant images', () => {
  const plans = createImagePlans({
    productInfo: {
      sku: 'SOFA-001',
      productName: 'Convertible Sofa Bed',
      category: 'Sofa',
      colors: ['Gray', 'Blue'],
      sizes: ['Twin', 'Queen'],
      sellingPoints: ['Convertible design', 'Storage chaise', 'Durable fabric'],
      packageIncluded: ['Sofa body', 'Hardware kit'],
      dimensions: ['82 x 54 x 34 in'],
      material: 'Linen fabric'
    },
    target: target('amazon')
  });

  const carouselPlans = plans.filter((plan) => plan.planGroup === 'carousel');
  const skuPlans = plans.filter((plan) => plan.planGroup === 'sku_variant');

  assert.equal(carouselPlans.length, 10);
  assert.equal(carouselPlans[0].type, 'main_image');
  assert.deepEqual(carouselPlans.map((plan) => plan.carouselSlot), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(skuPlans.length, 4);
  assert.deepEqual(skuPlans.map((plan) => plan.variantCombination.label), [
    'Gray / Twin',
    'Gray / Queen',
    'Blue / Twin',
    'Blue / Queen'
  ]);
});
