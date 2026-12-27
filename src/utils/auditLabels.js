/** Plain-language names for audit log actions. */
const ACTION_LABELS = {
  'invoice.update': 'Edited issued bill',
  'invoice.markPaid': 'Marked bill Paid',
  'invoice.cancel': 'Cancelled bill',
  'invoice.deleteDraft': 'Deleted draft',
  'invoice.create': 'Created bill',
  'product.create': 'Added item',
  'product.update': 'Edited item',
  'product.priceChange': 'Changed item price',
  'product.delete': 'Deleted item',
  'settings.update': 'Changed business settings',
  'settings.bankUpdate': 'Changed bank details',
};

export function actionLabel(action = '') {
  const denied = action.endsWith('.denied');
  const base = denied ? action.slice(0, -'.denied'.length) : action;
  const label = ACTION_LABELS[base] || base;
  return denied ? `Tried: ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;
}
