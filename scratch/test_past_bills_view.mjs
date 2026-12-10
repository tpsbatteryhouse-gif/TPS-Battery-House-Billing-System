import fs from 'fs';

console.log('================================================================');
console.log('TPS BATTERY HOUSE — PAST BILLS VIEW (Simple New Bill) VERIFICATION');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✓ ${message}`);
    passCount++;
  } else {
    console.error(`✗ FAILED: ${message}`);
    failCount++;
  }
}

const componentPath = 'src/components/AllInvoicesView.jsx';
const code = fs.readFileSync(componentPath, 'utf8');

// 1. Header Structure
assert(code.includes('Past Bills'), 'Contains page title "Past Bills"');
assert(code.includes('Back to Home'), 'Contains "Back to Home" navigation');
assert(code.includes('onBackToDashboard'), 'Calls onBackToDashboard on navigation');
assert(code.includes('Make a New Bill'), 'Contains "Make a New Bill" CTA');
assert(code.includes('onNewInvoice'), 'Calls onNewInvoice on CTA button');
assert(code.includes("plural(invoices.length, 'bill', 'bills')"), 'Dynamic summary count with plural grammar');

// 2. Search & Sort Controls
assert(code.includes('Find a bill'), 'Contains search input label');
assert(code.includes('Type a customer name, phone number or bill number'), 'Contains search placeholder');
assert(code.includes('Show first'), 'Contains sort dropdown label');
assert(code.includes('Newest bills'), 'Includes Newest bills sort option');
assert(code.includes('Oldest bills'), 'Includes Oldest bills sort option');
assert(code.includes('Biggest amount'), 'Includes Biggest amount sort option');
assert(code.includes('Smallest amount'), 'Includes Smallest amount sort option');

// 3. Status Filters
assert(code.includes("id: 'all', label: 'All'"), 'Has All filter');
assert(code.includes("id: 'paid', label: 'Paid'"), 'Has Paid filter');
assert(code.includes("id: 'pending', label: 'Waiting'"), 'Has Waiting filter (Pending)');
assert(code.includes("id: 'overdue', label: 'Late'"), 'Has Late filter (Overdue)');
assert(code.includes("id: 'draft', label: 'Unfinished'"), 'Has Unfinished filter (Draft)');
assert(code.includes('#F2A516'), 'Active filter pill uses accent #F2A516');
assert(code.includes('#3A2D0C'), 'Active filter pill uses #3A2D0C background');

// 4. Bills Section & Cards
assert(code.includes("Showing "), 'Has Showing bills summary count');
assert(code.includes("No bills found. Try a different word, or pick All."), 'Renders exact empty state text');
assert(code.includes("Bill "), 'Displays bill number with Bill prefix');
assert(code.includes("Paid by "), 'Displays payment mode with Paid by prefix');
assert(code.includes("formatINR(inv.netPayable"), 'Renders net payable with formatINR');
assert(code.includes("onOpenInvoice(inv)"), 'Open button calls onOpenInvoice');

// 5. Inline Delete Confirmation Banner
assert(code.includes('confirmDeleteId'), 'Manages inline delete confirmation state');
assert(code.includes('Delete this bill? You cannot get it back.'), 'Has warning text "Delete this bill? You cannot get it back."');
assert(code.includes('Yes, delete it'), 'Has "Yes, delete it" confirmation CTA');
assert(code.includes('No, keep it'), 'Has "No, keep it" cancellation button');
assert(code.includes('#3A1714'), 'Inline delete uses crimson background #3A1714');
assert(code.includes('#6B2B26'), 'Inline delete uses border #6B2B26');
assert(code.includes('#7A1F18'), 'Confirm button uses #7A1F18');
assert(code.includes('onDeleteInvoice'), 'Invokes onDeleteInvoice on confirmed deletion');

// 6. Cloud Sync and Permissions
assert(code.includes('canDelete'), 'Respects canDelete invoice permissions');
assert(code.includes('syncStatus'), 'Preserves Firestore cloud sync status badges');
assert(code.includes('onRefresh'), 'Preserves manual database refresh capability');

console.log(`\n================================================================`);
console.log(`Verification Complete: ${passCount} Passed, ${failCount} Failed`);
console.log(`================================================================`);

if (failCount > 0) {
  process.exit(1);
}
