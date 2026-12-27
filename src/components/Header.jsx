import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, User, LogOut, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { SHOP_NAME, formatDisplayName } from '../utils/branding.js';

export default function Header({
  activeView,
  setActiveView,
  onNewInvoice,
  onOpenProfile,
  onSignOut,
  business,
}) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Authenticated user & permissions from AuthContext
  const authContext = useAuth();
  const user = authContext?.user;
  const member = authContext?.member;
  const permissions = authContext?.permissions;
  const signOutUser = authContext?.signOutUser;

  const displayName = formatDisplayName(member?.displayName || user?.displayName, 'Staff Member');
  const roleLabel =
    member?.role === 'admin'
      ? 'Administrator'
      : member?.role === 'cashier'
      ? 'Cashier'
      : 'Store Manager';

  const handleSignOut = () => {
    setIsDropdownOpen(false);
    if (signOutUser) {
      signOutUser();
    }
    if (onSignOut) {
      onSignOut();
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Primary navigation tabs
  const navItems = [
    {
      id: 'dashboard',
      label: 'Home',
      isActive: activeView === 'dashboard',
      onClick: () => setActiveView('dashboard'),
    },
    {
      id: 'editor',
      label: 'Make a Bill',
      isActive: activeView === 'editor',
      onClick: () => {
        if (onNewInvoice) {
          onNewInvoice();
        } else {
          setActiveView('editor');
        }
      },
    },
    {
      id: 'invoices',
      label: 'Past Bills',
      isActive: activeView === 'invoices',
      onClick: () => setActiveView('invoices'),
    },
    {
      id: 'catalog',
      label: 'Items',
      isActive: activeView === 'catalog',
      onClick: () => setActiveView('catalog'),
    },
    {
      id: 'customers',
      label: 'Customers',
      isActive: activeView === 'customers',
      onClick: () => setActiveView('customers'),
    },
    ...(permissions?.canManageStaff
      ? [
          {
            id: 'staff',
            label: 'Staff',
            isActive: activeView === 'staff',
            onClick: () => setActiveView('staff'),
          },
        ]
      : []),
    ...(permissions?.canManageSettings
      ? [
          {
            id: 'settings',
            label: 'Settings',
            isActive: activeView === 'settings',
            onClick: () => {
              setActiveView('settings');
            },
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-40 bg-[#181C22] border-b border-[#2A3039] shadow-md no-print">
      <div className="max-w-[1700px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-start justify-between gap-4">
        {/* Brand & Stacked Info (Left) + Nav Links */}
        <div className="flex flex-wrap items-start gap-6 sm:gap-10">
          {/* Logo & Brand Block with Stacked Store Manager Info */}
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className="flex items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 rounded-xl group cursor-pointer"
            >
              {/* Rounded Square Yellow Accent Logo */}
              <div className="w-11 h-11 rounded-xl bg-[#F2A516] text-[#1F1A14] font-black text-[18px] flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                TPS
              </div>
              <div>
                <div className="font-bold text-[18px] text-[#F2EFE9] leading-tight tracking-tight">
                  {business?.businessName || SHOP_NAME}
                </div>
                <div className="text-[14px] text-[#A8A294] leading-normal font-normal">
                  Shop billing
                </div>
              </div>
            </button>

            {/* Stacked Manager Info with Interactive Profile Menu */}
            <div className="relative mt-1 pl-0.5" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="flex items-center gap-1.5 text-[14px] text-[#A8A294] hover:text-[#F2EFE9] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 rounded-md cursor-pointer"
                aria-expanded={isDropdownOpen}
                aria-label="User account and profile menu"
              >
                <span>
                  {displayName} · {roleLabel}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#A8A294]" />
              </button>

              {/* User Account / Profile Dropdown */}
              {isDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-[#12161B] border border-[#2A3039] rounded-xl shadow-2xl py-1.5 z-50 text-sm animate-fadeIn divide-y divide-[#2A3039]">
                  <div className="px-4 py-2.5">
                    <p className="font-bold text-[#F2EFE9] truncate">{displayName}</p>
                    <p className="text-xs text-[#A8A294] truncate">{user?.email || member?.email}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#2A2210] text-[#FFC857]">
                        {roleLabel}
                      </span>
                      <span className="text-[11px] text-[#6EE7A0] font-mono">● Active</span>
                    </div>
                  </div>

                  <div className="py-1">
                    {onOpenProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          onOpenProfile();
                        }}
                        className="w-full px-4 py-2 text-left text-[#F2EFE9] hover:bg-[#20262E] flex items-center gap-2.5 transition-colors text-sm"
                      >
                        <User className="w-4 h-4 text-[#F2A516]" />
                        <span>My Profile</span>
                      </button>
                    )}

                    {permissions?.canManageSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setActiveView('settings');
                        }}
                        className="w-full px-4 py-2 text-left text-[#F2EFE9] hover:bg-[#20262E] flex items-center gap-2.5 transition-colors text-sm"
                      >
                        <SettingsIcon className="w-4 h-4 text-[#A8A294]" />
                        <span>Store Settings</span>
                      </button>
                    )}
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full px-4 py-2 text-left text-[#FF8A80] hover:bg-[#3A1714] flex items-center gap-2.5 transition-colors text-sm"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Primary Navigation Items */}
          <nav
            aria-label="Main menu"
            className="flex items-center flex-wrap gap-1.5 sm:gap-2 pt-0.5"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl text-[16px] sm:text-[17px] transition-all cursor-pointer ${
                  item.isActive
                    ? 'bg-[#3A2D0C] text-[#F2EFE9] font-bold shadow-sm'
                    : 'text-[#F2EFE9] hover:text-white hover:bg-[#20262E]/60 font-semibold'
                }`}
              >
                {item.id === 'catalog' ? <span>Items</span> : <span>{item.label}</span>}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
}
