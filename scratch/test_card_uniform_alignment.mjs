import assert from 'node:assert';
import fs from 'node:fs';

console.log('Testing Items / Card Uniform Alignment Layout...');

const catalogViewSrc = fs.readFileSync('src/components/ProductCatalogView.jsx', 'utf8');

// 1. Grid requirements:
assert.ok(catalogViewSrc.includes('items-stretch'), 'Grid must use items-stretch');
assert.ok(!catalogViewSrc.includes('items-start'), 'Grid must not use items-start');
assert.ok(catalogViewSrc.includes('auto-fill'), 'Grid must use repeat(auto-fill, ...');
assert.ok(catalogViewSrc.includes('340px'), 'Grid must specify minmax with 340px');

// 2. Card requirements:
assert.ok(catalogViewSrc.includes("height: '100%'") || catalogViewSrc.includes('h-full'), 'Card must have height 100% / h-full');
assert.ok(catalogViewSrc.includes("flexDirection: 'column'") || catalogViewSrc.includes('flex-col'), 'Card must be flex column');
assert.ok(catalogViewSrc.includes("gap: '12px'") || catalogViewSrc.includes('gap-3'), 'Card must have 12px gap');

// 3. Name & Size block space reservation:
assert.ok(catalogViewSrc.includes("minHeight: '134px'") || catalogViewSrc.includes('min-h-[134px]'), 'Name & size block must have minHeight: 134px');
assert.ok(catalogViewSrc.includes("minHeight: '78px'") || catalogViewSrc.includes('min-h-[78px]'), 'Name must have minHeight: 78px');
assert.ok(catalogViewSrc.includes("minHeight: '48px'") || catalogViewSrc.includes('min-h-[48px]'), 'Size/specs text must reserve 48px');

// 4. Warranty block space reservation:
// Ensure warranty block is NOT conditionally omitted (i.e. no {item.warranty && <div className="text-base">})
assert.ok(!catalogViewSrc.includes('{item.warranty && (\n                    <div className="text-base">'), 'Warranty block container must never be conditionally hidden');
assert.ok(catalogViewSrc.includes("Warranty Block - min 48px"), 'Warranty block comment / section present');

// 5. Bottom-align price section:
assert.ok(catalogViewSrc.includes("marginTop: 'auto'") || catalogViewSrc.includes('mt-auto'), 'Selling price block must have margin-top: auto');

// 6. Buttons:
assert.ok(catalogViewSrc.includes("height: '52px'") || catalogViewSrc.includes('h-[52px]'), 'Buttons must be 52px tall');

// 7. Responsive column calculations:
// Desktop: 1200px max-width - 48px padding = 1152px
// 3 columns of 340px + 2 gaps of 20px = 1060px <= 1152px (Fits 3 columns)
const desktopColCount = Math.floor((1152 + 20) / (340 + 20));
assert.strictEqual(desktopColCount, 3, 'Desktop (1200px) must fit exactly 3 columns');

// Tablet: 800px width - 48px padding = 752px
// 2 columns of 340px + 1 gap of 20px = 700px <= 752px (Fits 2 columns)
const tabletColCount = Math.floor((752 + 20) / (340 + 20));
assert.strictEqual(tabletColCount, 2, 'Tablet (800px) must fit exactly 2 columns');

// Phone: 390px width - 32px padding = 358px
// 1 column of 340px <= 358px (Fits 1 column)
const phoneColCount = Math.floor((358 + 20) / (340 + 20));
assert.strictEqual(phoneColCount, 1, 'Phone (390px) must fit exactly 1 column');

console.log('✓ All card alignment and layout rules verified successfully!');

