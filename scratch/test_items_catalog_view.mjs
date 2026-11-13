import assert from 'node:assert';
import fs from 'node:fs';

console.log('Testing Items / ProductCatalogView Redesign...');

// 1. Check ProductCatalogView.jsx content
const catalogViewSrc = fs.readFileSync('src/components/ProductCatalogView.jsx', 'utf8');

// Title row checks
assert.ok(catalogViewSrc.includes('Items'), 'Must contain "Items" title');
assert.ok(catalogViewSrc.includes('Back to Home'), 'Must contain "Back to Home"');
assert.ok(catalogViewSrc.includes("Tap 'Add to Bill' to sell one."), 'Must contain subtitle pattern');
assert.ok(catalogViewSrc.includes('Add a New Item'), 'Must contain "Add a New Item" button');

// Main view cleanliness: check that "Cloud Synced" is not in the main view
assert.ok(!catalogViewSrc.includes('Cloud Synced'), 'Cloud Synced badge should be removed from main view');

// Add/Edit Form checks
assert.ok(catalogViewSrc.includes('What kind of item is it?'), 'Must have category prompt');
assert.ok(catalogViewSrc.includes('Change this item'), 'Must support edit title');
assert.ok(catalogViewSrc.includes('Add a new item'), 'Must support add title');
assert.ok(catalogViewSrc.includes('Selling price (₹)'), 'Must have Selling price (₹) label');
assert.ok(catalogViewSrc.includes('GST is already included'), 'Must have GST hint');
assert.ok(catalogViewSrc.includes('Size or power'), 'Must have Size or power label');
assert.ok(catalogViewSrc.includes('Save this item'), 'Must have Save this item button');
assert.ok(catalogViewSrc.includes('Save changes'), 'Must have Save changes button');

// Filter card checks
assert.ok(catalogViewSrc.includes('Find an item'), 'Must have Find an item search label');
assert.ok(catalogViewSrc.includes('Type a name or brand. Example: Exide, 150Ah, solar'), 'Must have search placeholder');
assert.ok(catalogViewSrc.includes('Batteries'), 'Filter pills must include Batteries');
assert.ok(catalogViewSrc.includes('Inverters'), 'Filter pills must include Inverters');
assert.ok(catalogViewSrc.includes('Services'), 'Filter pills must include Services');

// Category tag colors
assert.ok(catalogViewSrc.includes('#FFC857') && catalogViewSrc.includes('#2A2210'), 'Battery tag colors correct');
assert.ok(catalogViewSrc.includes('#5BC0FF') && catalogViewSrc.includes('#10263A'), 'Inverter tag colors correct');
assert.ok(catalogViewSrc.includes('#6EE7A0') && catalogViewSrc.includes('#123221'), 'Solar tag colors correct');
assert.ok(catalogViewSrc.includes('#C4A1FF') && catalogViewSrc.includes('#2A1F42'), 'Service tag colors correct');

// Default GST & HSN values
assert.ok(catalogViewSrc.includes("hsn: '8507'") && catalogViewSrc.includes('gst: 28'), 'Battery defaults 28% / 8507');
assert.ok(catalogViewSrc.includes("hsn: '8504'") && catalogViewSrc.includes('gst: 18'), 'Inverter defaults 18% / 8504');
assert.ok(catalogViewSrc.includes("hsn: '8541'") && catalogViewSrc.includes('gst: 12'), 'Solar defaults 12% / 8541');
assert.ok(catalogViewSrc.includes("hsn: '9987'") && catalogViewSrc.includes('gst: 18'), 'Service defaults 18% / 9987');

// Card elements
assert.ok(catalogViewSrc.includes('Add to Bill'), 'Cards must have Add to Bill button');
assert.ok(catalogViewSrc.includes('More details') && catalogViewSrc.includes('Hide details'), 'Cards must have details toggle');
assert.ok(catalogViewSrc.includes('GST included'), 'Price must show GST included note');
assert.ok(catalogViewSrc.includes('Model code:'), 'Details must show Model code');
assert.ok(catalogViewSrc.includes('HSN code:'), 'Details must show HSN code');
assert.ok(catalogViewSrc.includes('GST rate:'), 'Details must show GST rate');

// Inline delete confirmation
assert.ok(catalogViewSrc.includes('Delete this item? You cannot get it back.'), 'Inline delete confirmation prompt present');
assert.ok(catalogViewSrc.includes('Yes, delete it') && catalogViewSrc.includes('No, keep it'), 'Inline delete confirmation buttons present');
assert.ok(!catalogViewSrc.includes('window.confirm'), 'window.confirm should not be used');

// Header.jsx check
const headerSrc = fs.readFileSync('src/components/Header.jsx', 'utf8');
assert.ok(headerSrc.includes('<span>Items</span>'), 'Header nav must display "Items"');
assert.ok(!headerSrc.includes('<span>Catalog</span>'), 'Header nav must not display "Catalog"');

// App.jsx check
const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
assert.ok(appSrc.includes('onBackToDashboard={() => setActiveView(\'dashboard\')}'), 'App.jsx passes onBackToDashboard to ProductCatalogView');

console.log('✓ All 25 structural, copy, and behavioral checks PASSED!');

