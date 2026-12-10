import React, { useState, useMemo, useRef } from 'react';
import {
  Plus,
  Check,
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  CATEGORY_CONFIG,
  formatItemSpecifications,
} from '../utils/categories';
import { generateId } from '../utils/idGenerator';
import { useAuth } from '../context/useAuth';

const CATEGORIES = ['battery', 'inverter', 'solar', 'service'];

const CATEGORY_MAP = {
  battery: {
    label: 'Battery',
    plural: 'Batteries',
    fg: '#FFC857',
    bg: '#2A2210',
    gst: 28,
    hsn: '8507',
    appCat: PRODUCT_CATEGORIES.BATTERY,
  },
  inverter: {
    label: 'Inverter',
    plural: 'Inverters',
    fg: '#5BC0FF',
    bg: '#10263A',
    gst: 18,
    hsn: '8504',
    appCat: PRODUCT_CATEGORIES.INVERTER,
  },
  solar: {
    label: 'Solar',
    plural: 'Solar',
    fg: '#6EE7A0',
    bg: '#123221',
    gst: 12,
    hsn: '8541',
    appCat: PRODUCT_CATEGORIES.SOLAR,
  },
  service: {
    label: 'Service',
    plural: 'Services',
    fg: '#C4A1FF',
    bg: '#2A1F42',
    gst: 18,
    hsn: '9987',
    appCat: PRODUCT_CATEGORIES.SERVICES,
  },
};

const normalizeCategory = (cat) => {
  const c = (cat || '').toLowerCase().trim();
  if (c === 'services' || c === 'service') return 'service';
  if (c === 'batteries' || c === 'battery') return 'battery';
  if (c === 'inverters' || c === 'inverter') return 'inverter';
  if (c === 'solar') return 'solar';
  return 'battery';
};

const formatMoney = (n) => {
  const val = Number(n) || 0;
  return '₹' + Math.round(val).toLocaleString('en-IN');
};

const getItemSpecs = (i) => {
  if (i.specsRaw && typeof i.specsRaw === 'string') return i.specsRaw;
  if (typeof i.specs === 'string' && i.specs.trim()) return i.specs.trim();
  if (i.specs?.formatted && typeof i.specs.formatted === 'string') return i.specs.formatted;
  if (i.specs?.raw && typeof i.specs.raw === 'string') return i.specs.raw;
  const formatted = formatItemSpecifications(i);
  return formatted || '';
};

export default function ProductCatalogView({
  catalog = [],
  setCatalog,
  onAddToInvoice,
  _onNavigateToEditor,
  onSaveProduct,
  onDeleteProduct,
  onBackToDashboard,
  _syncStatus = 'synced',
  syncError = null,
  onRefresh,
  loading = false,
}) {
  const { permissions } = useAuth();
  const canManage = permissions?.canManageCatalog ?? false;

  const formRef = useRef(null);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openDetailsId, setOpenDetailsId] = useState(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  const [form, setForm] = useState({
    category: 'battery',
    brand: '',
    name: '',
    price: '',
    specs: '',
    warranty: '',
  });

  const showToast = (msg, type = 'success') => {
    setToastType(type);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const handleOpenAdd = () => {
    setEditingItem(null);
    setForm({
      category: 'battery',
      brand: '',
      name: '',
      price: '',
      specs: '',
      warranty: '',
    });
    setFormError('');
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleStartEdit = (item) => {
    setEditingItem(item);
    setForm({
      category: normalizeCategory(item.category),
      brand: item.brand || '',
      name: item.name || '',
      price: String(item.sellingPrice || item.price || ''),
      specs: getItemSpecs(item),
      warranty: item.warranty || '',
    });
    setFormError('');
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingItem(null);
    setFormError('');
  };

  const handleSaveItem = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    if (!canManage) {
      setFormError('Permission Denied: Only Store Managers and Administrators can add or edit items.');
      return;
    }

    if (!form.name.trim()) {
      setFormError('Please type the item name.');
      return;
    }

    const priceVal = parseFloat(String(form.price).replace(/,/g, ''));
    if (isNaN(priceVal) || priceVal <= 0) {
      setFormError('Please type the selling price.');
      return;
    }

    const catKey = form.category;
    const catCfg = CATEGORY_MAP[catKey] || CATEGORY_MAP.battery;
    const appCategory = catCfg.appCat;
    const defaultAppCfg = CATEGORY_CONFIG[appCategory] || CATEGORY_CONFIG[PRODUCT_CATEGORIES.BATTERY];

    setIsSubmitting(true);
    try {
      if (editingItem) {
        // Editing existing item: preserve existing HSN & GST rate if already set
        const updatedItem = {
          ...editingItem,
          category: appCategory,
          brand: form.brand.trim() || 'Other',
          name: form.name.trim(),
          sellingPrice: priceVal,
          price: priceVal,
          warranty: form.warranty.trim(),
          specsRaw: form.specs.trim(),
          specs:
            typeof editingItem.specs === 'object' && editingItem.specs !== null
              ? { ...editingItem.specs, formatted: form.specs.trim(), raw: form.specs.trim() }
              : form.specs.trim(),
          hsn: editingItem.hsn || catCfg.hsn,
          gstRate: editingItem.gstRate || editingItem.gst || catCfg.gst,
          updatedAt: new Date().toISOString(),
        };

        if (onSaveProduct) {
          await onSaveProduct(updatedItem);
        } else if (setCatalog) {
          setCatalog((prev) => prev.map((p) => (p.id === updatedItem.id ? updatedItem : p)));
        }

        setIsFormOpen(false);
        setEditingItem(null);
        setFormError('');
        showToast(`Item "${updatedItem.name}" updated successfully!`);
      } else {
        // Creating new item: auto-assign GST & HSN by category
        const newId = generateId('prod');
        const newItem = {
          id: newId,
          sku: `TPS-${catKey.substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
          name: form.name.trim(),
          category: appCategory,
          subcategory: defaultAppCfg.subcategories?.[0] || '',
          brand: form.brand.trim() || 'Other',
          model: '',
          description: '',
          specs: form.specs.trim() ? { raw: form.specs.trim(), formatted: form.specs.trim() } : {},
          specsRaw: form.specs.trim(),
          unit: defaultAppCfg.defaultUnit || 'Nos',
          hsn: catCfg.hsn,
          gstRate: catCfg.gst,
          sellingPrice: priceVal,
          price: priceVal,
          costPrice: 0,
          isTaxInclusive: true,
          warranty: form.warranty.trim(),
          status: 'active',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        if (onSaveProduct) {
          await onSaveProduct(newItem);
        } else if (setCatalog) {
          setCatalog((prev) => [newItem, ...prev]);
        }

        setIsFormOpen(false);
        setFormError('');
        setSelectedCategory('all');
        setSearchQuery('');
        showToast(`Item "${newItem.name}" added successfully!`);
      }
    } catch (err) {
      console.error('Failed to save item:', err);
      setFormError(`Could not save item: ${err.message || 'Permission denied or network failure'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async (item) => {
    if (!canManage) {
      setConfirmingDeleteId(null);
      showToast('Permission Denied: Only Store Managers and Admins can delete items.', 'error');
      return;
    }
    if (deletingId) return;

    setDeletingId(item.id);
    try {
      if (onDeleteProduct) {
        await onDeleteProduct(item.id);
      } else if (setCatalog) {
        setCatalog((prev) => prev.filter((p) => p.id !== item.id));
      }
      if (editingItem?.id === item.id) {
        setIsFormOpen(false);
        setEditingItem(null);
        setFormError('');
      }
      setConfirmingDeleteId(null);
      showToast(`Removed "${item.name}".`);
    } catch (err) {
      console.error('Failed to delete item:', err);
      showToast(`Could not delete item: ${err.message || 'Error occurred'}`, 'error');
      setConfirmingDeleteId(null);
    } finally {
      setDeletingId('');
    }
  };

  const toggleDetails = (itemId) => {
    setOpenDetailsId((prev) => (prev === itemId ? null : itemId));
  };

  // Filtered products list
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((product) => {
      const cat = normalizeCategory(product.category);
      if (selectedCategory !== 'all' && cat !== selectedCategory) {
        return false;
      }

      if (q) {
        const specsText = getItemSpecs(product).toLowerCase();
        const match =
          (product.name || '').toLowerCase().includes(q) ||
          (product.brand || '').toLowerCase().includes(q) ||
          (product.model || '').toLowerCase().includes(q) ||
          (product.sku || '').toLowerCase().includes(q) ||
          (product.hsn || '').toLowerCase().includes(q) ||
          specsText.includes(q);

        if (!match) return false;
      }

      return true;
    });
  }, [catalog, selectedCategory, searchQuery]);

  const filterCounts = useMemo(() => {
    const counts = {
      all: catalog.length,
      battery: 0,
      inverter: 0,
      solar: 0,
      service: 0,
    };
    catalog.forEach((p) => {
      const cat = normalizeCategory(p.category);
      if (counts[cat] !== undefined) {
        counts[cat] += 1;
      }
    });
    return counts;
  }, [catalog]);

  const filterOptions = [
    { id: 'all', label: 'All', count: filterCounts.all },
    { id: 'battery', label: 'Batteries', count: filterCounts.battery },
    { id: 'inverter', label: 'Inverters', count: filterCounts.inverter },
    { id: 'solar', label: 'Solar', count: filterCounts.solar },
    { id: 'service', label: 'Services', count: filterCounts.service },
  ];

  const totalCount = catalog.length;
  const totalLine = `You sell ${totalCount} ${totalCount === 1 ? 'item' : 'items'}. Tap 'Add to Bill' to sell one.`;

  return (
    <div className="w-full min-h-[calc(100vh-120px)] bg-[#0F1216] font-['Inter',system-ui,sans-serif] text-[#F2EFE9] text-[17px] leading-relaxed pb-20">
      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-sm font-semibold animate-fade-in border ${
            toastType === 'error'
              ? 'bg-[#3A1714] border-[#6B2B26] text-[#FF8A80]'
              : 'bg-[#181C22] border-[#2A3039] text-[#F2EFE9]'
          }`}
        >
          {toastType === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#FF8A80] shrink-0" />
          ) : (
            <Check className="w-4 h-4 text-[#6EE7A0] shrink-0" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-7">
        {/* Title Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 text-base font-semibold text-[#A8A294] hover:text-[#F2A516] transition-colors mb-1 cursor-pointer bg-transparent border-none p-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </button>
            <h1 className="text-3xl sm:text-[38px] font-extrabold text-[#F2EFE9] leading-[1.15] tracking-tight m-0">
              Items
            </h1>
            <div className="text-base sm:text-[18px] text-[#A8A294] mt-1.5">
              {totalLine}
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-3 h-[56px] sm:h-[60px] px-6 sm:px-7 rounded-2xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-lg sm:text-[20px] font-extrabold border-none shadow-lg transition-transform active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-6 h-6 stroke-[2.6]" />
            <span>Add a New Item</span>
          </button>
        </div>

        {/* Sync Error Banner */}
        {syncError && (
          <div className="bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 text-[#FF8A80] font-semibold text-base flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{syncError}</span>
            </div>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#20262E] hover:bg-[#2A3039] text-[#F2EFE9] text-sm font-bold border border-[#7A7568] disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Add / Edit Form Panel */}
        {isFormOpen && (
          <section
            ref={formRef}
            aria-label="Item details"
            className="bg-[#181C22] border-2 border-[#F2A516] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5 shadow-2xl transition-all"
          >
            <h2 className="text-2xl sm:text-[26px] font-bold text-[#F2EFE9] m-0">
              {editingItem ? 'Change this item' : 'Add a new item'}
            </h2>

            {/* Category Selector */}
            <div>
              <div className="text-base font-semibold text-[#F2EFE9] mb-2.5">
                What kind of item is it?
              </div>
              <div className="flex flex-wrap gap-3">
                {CATEGORIES.map((catKey) => {
                  const cfg = CATEGORY_MAP[catKey];
                  const isSelected = form.category === catKey;
                  return (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, category: catKey }));
                        setFormError('');
                      }}
                      className={`min-h-[52px] px-5 sm:px-6 rounded-xl text-lg font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9]'
                          : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#9A9486] text-[#F2EFE9]'
                      }`}
                    >
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brand & Name Inputs */}
            <div className="flex flex-wrap gap-4 sm:gap-4.5">
              <div className="flex-[1_1_220px]">
                <label
                  htmlFor="n-brand"
                  className="block text-base font-semibold text-[#F2EFE9] mb-1.5"
                >
                  Brand
                </label>
                <input
                  id="n-brand"
                  type="text"
                  value={form.brand}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, brand: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="Example: Exide"
                  className="w-full h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
                  autoComplete="off"
                />
              </div>

              <div className="flex-[2_1_360px]">
                <label
                  htmlFor="n-name"
                  className="block text-base font-semibold text-[#F2EFE9] mb-1.5"
                >
                  Item name
                </label>
                <input
                  id="n-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, name: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="Example: Exide 150Ah Tall Tubular Battery"
                  className="w-full h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
                  autoComplete="off"
                />
              </div>
            </div>

            {/* Price, Specs, Warranty Inputs */}
            <div className="flex flex-wrap gap-4 sm:gap-4.5">
              <div className="flex-[1_1_220px]">
                <label
                  htmlFor="n-price"
                  className="block text-base font-semibold text-[#F2EFE9] mb-0.5"
                >
                  Selling price (₹)
                </label>
                <div className="text-sm text-[#A8A294] mb-1.5">
                  GST is already included
                </div>
                <input
                  id="n-price"
                  type="text"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, price: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="Example: 14800"
                  className="w-full h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
                  autoComplete="off"
                />
              </div>

              <div className="flex-[1_1_260px]">
                <label
                  htmlFor="n-specs"
                  className="block text-base font-semibold text-[#F2EFE9] mb-0.5"
                >
                  Size or power
                </label>
                <div className="text-sm text-[#A8A294] mb-1.5">Optional</div>
                <input
                  id="n-specs"
                  type="text"
                  value={form.specs}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, specs: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="Example: 150Ah · 12V"
                  className="w-full h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
                  autoComplete="off"
                />
              </div>

              <div className="flex-[1_1_260px]">
                <label
                  htmlFor="n-warranty"
                  className="block text-base font-semibold text-[#F2EFE9] mb-0.5"
                >
                  Warranty
                </label>
                <div className="text-sm text-[#A8A294] mb-1.5">Optional</div>
                <input
                  id="n-warranty"
                  type="text"
                  value={form.warranty}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, warranty: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="Example: 36 months"
                  className="w-full h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
                  autoComplete="off"
                />
              </div>
            </div>

            {/* Error Banner */}
            {formError && (
              <div
                role="alert"
                className="bg-[#3A1714] border border-[#6B2B26] rounded-xl p-3 sm:px-4 sm:py-3 text-[17px] font-semibold text-[#FF8A80] flex items-center gap-2"
              >
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Buttons Row */}
            <div className="flex flex-wrap gap-3.5 pt-1">
              <button
                type="button"
                onClick={handleSaveItem}
                disabled={isSubmitting}
                className="h-[56px] px-8 rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-lg sm:text-[19px] font-extrabold border-none shadow-md transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting
                  ? 'Saving...'
                  : editingItem
                  ? 'Save changes'
                  : 'Save this item'}
              </button>
              <button
                type="button"
                onClick={handleCloseForm}
                className="min-h-[56px] px-6 rounded-xl bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#9A9486] text-[#F2EFE9] text-lg font-semibold transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Filter Card */}
        <section
          aria-label="Find an item"
          className="bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5 shadow-lg"
        >
          <div>
            <label
              htmlFor="f-search"
              className="block text-base font-semibold text-[#F2EFE9] mb-1.5"
            >
              Find an item
            </label>
            <input
              id="f-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type a name or brand. Example: Exide, 150Ah, solar"
              className="w-full max-w-[640px] h-[52px] px-4 text-lg text-[#F2EFE9] bg-[#0F1216] border-[1.5px] border-[#7A7568] focus:border-[#F2A516] rounded-xl outline-none transition-colors placeholder:text-[#9A9486]"
              autoComplete="off"
            />
          </div>

          <div>
            <div className="text-base font-semibold text-[#F2EFE9] mb-2.5">
              Show
            </div>
            <div className="flex flex-wrap gap-3">
              {filterOptions.map((f) => {
                const isSelected = selectedCategory === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedCategory(f.id)}
                    className={`min-h-[48px] px-5 rounded-xl text-base sm:text-[17px] font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9] px-[18px]'
                        : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#9A9486] text-[#F2EFE9]'
                    }`}
                  >
                    {f.label} ({f.count})
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Items List Section */}
        <section aria-label="Items list">
          {filteredProducts.length > 0 && (
            <div className="text-base sm:text-[17px] text-[#A8A294] mb-4">
              Showing {filteredProducts.length} of {totalCount} items
            </div>
          )}

          {loading && catalog.length === 0 ? (
            <div className="border border-[#2A3039] bg-[#181C22] rounded-xl p-10 text-center text-[#A8A294] text-lg flex flex-col items-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#F2A516]" />
              <span>Loading items...</span>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="border-2 border-dashed border-[#7A7568] rounded-xl p-8 text-center text-[#A8A294] text-lg">
              No items found. Try a different word, or pick All.
            </div>
          ) : null}

          {/* Cards Grid */}
          <div
            className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-5 items-stretch"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
              gap: '20px',
              alignItems: 'stretch',
            }}
          >
            {filteredProducts.map((item) => {
              const catKey = normalizeCategory(item.category);
              const catCfg = CATEGORY_MAP[catKey] || CATEGORY_MAP.battery;
              const itemSpecs = getItemSpecs(item);
              const isDetailsOpen = openDetailsId === item.id;
              const isConfirming = confirmingDeleteId === item.id;

              return (
                <article
                  key={item.id}
                  className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-[22px] flex flex-col gap-3 shadow-lg hover:border-[#3E4754] transition-all h-full"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    height: '100%',
                  }}
                >
                  {/* Top Line: Category Tag & Brand */}
                  <div className="flex justify-between items-center gap-3">
                    <span
                      style={{
                        color: catCfg.fg,
                        backgroundColor: catCfg.bg,
                      }}
                      className="px-3.5 py-1 rounded-full text-[15px] font-bold"
                    >
                      {catCfg.label}
                    </span>
                    <span className="text-[15px] font-bold text-[#A8A294] tracking-wider uppercase">
                      {item.brand || 'OTHER'}
                    </span>
                  </div>

                  {/* Name & Specs (Size/Power) Block - min 134px total */}
                  <div
                    className="flex flex-col min-h-[134px]"
                    style={{ minHeight: '134px' }}
                  >
                    <h3
                      className="text-xl font-bold text-[#F2EFE9] leading-[1.3] m-0 min-h-[78px]"
                      style={{ minHeight: '78px', lineHeight: 1.3 }}
                    >
                      {item.name}
                    </h3>
                    <div
                      className="text-base text-[#A8A294] mt-1 min-h-[48px] leading-[1.5]"
                      style={{ minHeight: '48px', lineHeight: 1.5 }}
                    >
                      {itemSpecs || ''}
                    </div>
                  </div>

                  {/* Warranty Block - min 48px (2 lines) - never hidden */}
                  <div
                    className="text-base min-h-[48px] leading-[1.5]"
                    style={{ minHeight: '48px', lineHeight: 1.5 }}
                  >
                    {item.warranty ? (
                      <>
                        <span className="text-[#A8A294]">Warranty:</span>{' '}
                        <span className="font-semibold text-[#F2EFE9]">
                          {item.warranty}
                        </span>
                      </>
                    ) : null}
                  </div>

                  {/* Selling Price - margin-top: auto to bottom-align price & buttons */}
                  <div className="mt-auto pt-1" style={{ marginTop: 'auto' }}>
                    <div className="text-[15px] text-[#A8A294]">Selling price</div>
                    <div className="text-3xl sm:text-[32px] font-extrabold text-[#F2EFE9] leading-tight flex items-baseline gap-2">
                      <span>{formatMoney(item.sellingPrice || item.price)}</span>
                      <span className="text-[15px] font-medium text-[#A8A294]">
                        GST included
                      </span>
                    </div>
                  </div>

                  {/* Collapsible More Details Box */}
                  {isDetailsOpen && (
                    <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-3 sm:px-4 text-[15px] text-[#A8A294] leading-[1.7] flex flex-col gap-0.5 animate-fade-in">
                      <div>
                        Model code:{' '}
                        <span className="text-[#F2EFE9] font-medium">
                          {item.model || '-'}
                        </span>
                      </div>
                      <div>
                        HSN code:{' '}
                        <span className="text-[#F2EFE9] font-medium">
                          {item.hsn || catCfg.hsn}
                        </span>
                      </div>
                      <div>
                        GST rate:{' '}
                        <span className="text-[#F2EFE9] font-medium">
                          {item.gstRate || item.gst || catCfg.gst}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Actions Area */}
                  {!isConfirming && (
                    <div className="flex flex-col gap-1.5 mt-1">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onAddToInvoice && onAddToInvoice(item)}
                          className="flex-1 h-[52px] inline-flex items-center justify-center rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-lg font-extrabold border-none shadow transition-all active:scale-[0.98] cursor-pointer"
                          style={{ height: '52px' }}
                        >
                          Add to Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          className="h-[52px] min-h-[52px] px-5 text-lg font-semibold text-[#F2EFE9] bg-[#20262E] hover:bg-[#28303a] border-[1.5px] border-[#7A7568] rounded-xl transition-all cursor-pointer"
                          style={{ height: '52px' }}
                        >
                          Edit
                        </button>
                      </div>
                      <div className="flex justify-between items-center px-0.5">
                        <button
                          type="button"
                          onClick={() => toggleDetails(item.id)}
                          className="bg-transparent border-none py-2 text-base font-semibold text-[#F2EFE9] hover:text-[#F2A516] underline underline-offset-4 cursor-pointer transition-colors"
                        >
                          {isDetailsOpen ? 'Hide details' : 'More details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDeleteId(item.id)}
                          className="bg-transparent border-none py-2 text-base font-semibold text-[#FF8A80] hover:text-red-400 underline underline-offset-4 cursor-pointer transition-colors"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Delete Confirmation */}
                  {isConfirming && (
                    <div className="flex flex-col gap-3 bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 mt-1 animate-fade-in">
                      <div className="text-[17px] font-semibold text-[#F2EFE9]">
                        Delete this item? You cannot get it back.
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleConfirmDelete(item)}
                          className="min-h-[46px] px-4 text-base font-semibold text-[#FF8A80] bg-[#7A1F18] hover:bg-[#91251e] border-[1.5px] border-[#FF8A80] rounded-xl transition-all cursor-pointer disabled:opacity-60"
                        >
                          {deletingId === item.id ? 'Deleting...' : 'Yes, delete it'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => setConfirmingDeleteId(null)}
                          className="min-h-[46px] px-4 text-base font-semibold text-[#F2EFE9] bg-[#20262E] hover:bg-[#28303a] border-[1.5px] border-[#7A7568] rounded-xl transition-all cursor-pointer disabled:opacity-60"
                        >
                          No, keep it
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
