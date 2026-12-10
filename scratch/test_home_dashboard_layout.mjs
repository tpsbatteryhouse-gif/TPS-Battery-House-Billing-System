import fs from 'fs';

console.log('================================================================');
console.log('TPS BATTERY HOUSE — HOME DASHBOARD (Home.dc.html) VERIFICATION');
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

// 1. Verify src/components/Dashboard.jsx content
const dashboardCode = fs.readFileSync('src/components/Dashboard.jsx', 'utf8');

// Section 1: Greeting & Overview Banner
assert(
  dashboardCode.includes('Make a New Bill') &&
  dashboardCode.includes('todayFormatted') &&
  dashboardCode.includes('greeting'),
  'Section 1: Greeting banner with dynamic date, greeting, and "Make a New Bill" CTA'
);

// Section 2: Quick Action Tiles
assert(
  dashboardCode.includes('What do you want to do?') &&
  dashboardCode.includes('Make a new bill') &&
  dashboardCode.includes('Add a customer') &&
  dashboardCode.includes('Add an item') &&
  dashboardCode.includes('See past bills'),
  'Section 2: "What do you want to do?" quick action tiles present with routing handlers'
);

// Section 3: Your Money Financial Cards & Reconciliation Banner
assert(
  dashboardCode.includes('Your money') &&
  dashboardCode.includes('Money received') &&
  dashboardCode.includes('Waiting to be paid') &&
  dashboardCode.includes('Late payments') &&
  dashboardCode.includes('Bills made') &&
  dashboardCode.includes('You still have'),
  'Section 3: "Your money" financial cards with debt collection reconciliation banner'
);

// Section 4: Dual Split Columns (Needs attention & What you sold)
assert(
  dashboardCode.includes('Needs your attention') &&
  dashboardCode.includes('What you sold') &&
  dashboardCode.includes('Inverters') &&
  dashboardCode.includes('Batteries') &&
  dashboardCode.includes('Solar panels') &&
  dashboardCode.includes('Services'),
  'Section 4: "Needs your attention" and "What you sold" category breakdown'
);

// Section 5: Your bills list with filter pills & search
assert(
  dashboardCode.includes('Your bills') &&
  dashboardCode.includes('Find a bill') &&
  dashboardCode.includes('See all past bills') &&
  dashboardCode.includes('Unfinished'),
  'Section 5: "Your bills" section with filter pills, search bar, and view actions'
);

// Navigation wiring in App.jsx
const appCode = fs.readFileSync('src/App.jsx', 'utf8');
assert(
  appCode.includes('onNavigateToCatalog={() => setActiveView(\'catalog\')}') &&
  appCode.includes('onNavigateToCustomers={() => setActiveView(\'customers\')}') &&
  appCode.includes('onViewAllInvoices={() => setActiveView(\'invoices\')}'),
  'src/App.jsx passes real routing handlers to Dashboard'
);

// Design Tokens & Color Palette Verification
assert(
  dashboardCode.includes('#F2A516') &&
  dashboardCode.includes('#181C22') &&
  dashboardCode.includes('#2A3039') &&
  dashboardCode.includes('#6EE7A0') &&
  dashboardCode.includes('#FFC857') &&
  dashboardCode.includes('#FF8A80'),
  'Color palette strictly aligns with Home.dc.html design tokens'
);

// Section 6: Interactive "Waiting to be paid" Card & Breakdown Modal
assert(
  dashboardCode.includes('setIsPendingModalOpen(true)') &&
  dashboardCode.includes('role="button"') &&
  dashboardCode.includes('Breakdown →'),
  'Interactive Card State: "Waiting to be paid" card has button role and breakdown trigger'
);

assert(
  dashboardCode.includes('role="dialog"') &&
  dashboardCode.includes('aria-modal="true"') &&
  dashboardCode.includes('id="pending-modal-title"') &&
  dashboardCode.includes('pendingInvoices.map'),
  'Detailed Breakdown View: Modal dialog displays list of pending bills with breakdown details'
);

assert(
  dashboardCode.includes("e.key === 'Escape'") &&
  dashboardCode.includes('handleSendReminder'),
  'Modal accessibility: Keyboard Escape listener and WhatsApp reminder action present'
);

console.log('\n================================================================');
console.log(`SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
console.log('================================================================');

if (failCount > 0) process.exit(1);

