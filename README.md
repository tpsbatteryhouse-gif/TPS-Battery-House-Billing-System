# TPS BATTERYS HOUSE — Multi-Category GST Billing & Invoice Management System

[![React](https://img.shields.io/badge/React-19.3.1-blue.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3.5-646CFF.svg)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4.19-38B2AC.svg)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-13.2.0-FFCA28.svg)](https://firebase.google.com/)
[![Oxlint](https://img.shields.io/badge/Oxlint-Clean-success.svg)](https://oxc.rs/)

A modern, responsive Multi-Category GST Tax Invoice & Billing Web Application for **TPS BATTERYS HOUSE** (Padinarangadi, Thrithala, Palakkad, Kerala). Supports all four primary business categories — **Battery**, **Inverter**, **Solar**, and **Installation Services** — backed by **Firebase Authentication**, **Cloud Firestore** with declarative Security Rules, and **Cloud Functions for Firebase**.

---

## 1. Project Overview

TPS BATTERYS HOUSE is a sales, customer, catalog, and GST invoice management system built for power and renewable energy dealerships selling batteries, home & commercial inverters, solar panels, solar PCUs/accessories, and installation services.

### Architecture & Backend Integration
- **Frontend:** React 19 + Vite + Tailwind CSS v3 SPA with context-based authentication state (`AuthContext`) and real-time Firestore service layers (`src/firebase/services/`).
- **Authentication:** Firebase Authentication with persistent browser sessions and staff onboarding/approval workflows.
- **Database & Security:** Cloud Firestore storing business settings, invoices, atomic invoice counters, product catalog, customers, staff memberships, and administrative audit logs, enforced by `firestore.rules` and `firestore.indexes.json`.
- **Cloud Functions:** Server-side callable functions in `functions/index.js` for privileged staff lifecycle operations (approvals, role/status updates, session revocation, and member removal).

### Role-Based Access Control (RBAC)
Access is enforced both in the UI (`src/utils/permissions.js`) and server-side in `firestore.rules` across **Admin** and **Staff** roles:
- **Admin (`admin`):** Full administrative authority across dashboard metrics, invoice creation/editing/deletion, catalog & customer management, business settings, and staff/role management.
- **Staff — Store Manager (`manager`):** Operational management with invoice creation and issued-invoice correction authority, plus read access to catalog and customers (no invoice deletion, settings, or staff administration).
- **Staff — Billing Cashier (`cashier`):** Front-desk point-of-sale billing for creating fresh GST invoices and recording payments, with read access to catalog and customers (no historical invoice edits, deletions, settings, or staff administration).

### Primary Features
- **Transaction Type Classification (B2B, B2C, SEZ, Export, Deemed Export):** Dedicated selector for customer/transaction classifications with 15-character Buyer GSTIN validation for B2B and safe legacy inference.
- **A4 Portrait Layout with Dynamic Bottom Alignment:** True 210 × 297 mm portrait page geometry across browser preview, vector PDF export (`jspdf`), and `@media print`, with multi-page continuation.
- **Multi-Category Product System & Mixed-Category Invoices:** Supports **Battery**, **Inverter**, **Solar**, and **Services** items on a single invoice with independent HSN/SAC codes, GST rates, and technical specifications.
- **Product Catalog & Customer Management:** Firestore-backed product catalog and customer directory with search, filters, and quick invoice pickers.
- **Category Sales Performance Dashboard:** Business metrics and category sales breakdown without double-counting mixed invoices.
- **Old Battery Scrap Buyback (Battery Exclusive):** Trade-in scrap deduction exclusive to battery transactions.
- **Statutory GST Tax Bill Studio & UPI QR:** Reverse tax-inclusive (MRP) and tax-exclusive calculations, multi-HSN summary table, CGST/SGST and IGST support, and dynamic UPI payment QR codes (`qrcode`).

---

## 2. Technology Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Framework** | [React 19](https://react.dev/) | React 19.3.1 with functional components & hooks |
| **Build Tool** | [Vite](https://vitejs.dev/) | Vite 8.3.5 with Hot Module Replacement (HMR) |
| **Styling** | [Tailwind CSS v3](https://tailwindcss.com/) | Tailwind CSS 3.4.19 + PostCSS + Autoprefixer |
| **Backend & Auth** | [Firebase](https://firebase.google.com/) | Firebase 13.2.0 (Auth, Cloud Firestore, Cloud Functions, Storage) |
| **Icons** | [Lucide React](https://lucide.dev/) | Consistent, accessible iconography |
| **Linter** | [Oxlint](https://oxc.rs/) | Rust-powered high-speed linter |
| **PDF Generation** | `jspdf` & `html2canvas` | Client-side vector A4 PDF export with selectable text |
| **QR Code** | `qrcode` | Client-side Canvas/PNG QR rendering for UPI payments |
| **Testing** | `node --test` & `@firebase/rules-unit-testing` | Unit tests and Firestore Security Rules emulator tests |

---

## 3. Getting Started & Verification

### Prerequisites
- **Node.js:** v18.0.0 or higher
- **Package Manager:** `npm` v9.0.0 or higher
- **Java (for Firestore Emulator):** Required when running `npm run test:rules` locally

### Installation
```bash
cd Amal
npm install
```

Configure Firebase environment variables in `.env` (see `.env.example` for required `VITE_FIREBASE_*` keys).

### Available Scripts

| Command | Purpose | Notes |
| :--- | :--- | :--- |
| `npm run dev` | Starts local development server | Runs on `http://localhost:5173/` with HMR |
| `npm run lint` | Runs Oxlint across the codebase | Checks JSX purity, imports, and syntax |
| `npm test` | Runs Node unit test suites | Executes `node --test tests/*.unit.test.mjs` |
| `npm run test:rules` | Runs Firestore Security Rules tests | Executes `bash scripts/run-rules-tests.sh` against Firestore Emulator |
| `npm run build` | Compiles production bundle | Outputs optimized assets to `dist/` |
| `npm run preview` | Previews production build locally | Serves `dist/` via Vite preview |

---

## 4. Project Directory Structure

```text
Amal/
├── docs/                      # Architecture, user guide, data model, & testing docs
├── functions/                 # Cloud Functions for Firebase (staff lifecycle callables)
│   ├── index.js
│   └── package.json
├── public/                    # Static public assets and favicon
├── scripts/                   # Admin recovery, counter init, and rules test runner
│   ├── initialize-invoice-counter.js
│   ├── recover-primary-admin.js
│   └── run-rules-tests.sh
├── src/
│   ├── components/            # React UI components, modals, auth views, & invoice studio
│   ├── context/               # AuthContext, auth constants, and useAuth hook
│   ├── data/                  # Initial seed data & templates
│   ├── firebase/              # Firebase initialization & Firestore service layer
│   │   ├── firebase.js
│   │   └── services/          # Invoice, product, customer, staff, & settings services
│   ├── hooks/                 # Custom React hooks
│   ├── utils/                 # GST calculations, RBAC permissions, state machines, PDF export
│   ├── App.jsx                # Top-level state coordinator & view router
│   ├── index.css              # Tailwind directives & print media styles
│   └── main.jsx               # React DOM entry point
├── tests/                     # Unit tests & Firestore Security Rules tests
│   ├── gstCalculations.unit.test.mjs
│   ├── security.rules.test.mjs
│   └── stateMachines.unit.test.mjs
├── firestore.rules            # Cloud Firestore RBAC security rules
├── firestore.indexes.json     # Composite Firestore indexes
├── firebase.json              # Firebase project & emulator configuration
├── package.json               # Dependencies and verification scripts
└── vite.config.js             # Vite bundler configuration
```

---

## 5. Documentation Index

Detailed engineering and operator guides are maintained in the [`docs/`](docs/) directory:

1. [**Architecture Guide**](docs/ARCHITECTURE.md) — Component architecture, data flow, and normalization.
2. [**User Guide**](docs/USER_GUIDE.md) — Operator instructions for product catalog, mixed-category bills, and PDF export.
3. [**Data Model Specification**](docs/DATA_MODEL.md) — Schemas for categories, line item specifications, and records.
4. [**Financial & GST Calculations**](docs/FINANCIAL_CALCULATIONS.md) — Multi-HSN rules, category sales distribution, and trade-in deductions.
5. [**Testing & Quality Assurance**](docs/TESTING.md) — Verification suites and test cases.
6. [**Security & Operational Limitations**](docs/SECURITY_AND_LIMITATIONS.md) — Security model and tax advisory notices.

---

## 6. Important Operational Notice

> [!WARNING]
> **Tax Compliance Notice:** HSN codes and GST rates provided in defaults (`8507` @ 28% for batteries, `8504` @ 18% for inverters, `8541` @ 12% for solar devices, `9954` / `9987` @ 18% for services) are configurable presets. Operators must consult their certified tax advisor to verify applicable GST rates for specific equipment and bundled supplies.

---

## 7. Business Details

- **Business Name:** TPS BATTERYS HOUSE
- **GSTIN:** `32DIUPP1211B2ZN`
- **Location:** Building No. 16/207, 208, Padinarangadi, Koottanad Road, Thrithala, Palakkad, Kerala - 679552
- **Contact:** +91 9846830532
- **Developed for:** Commercial battery, inverter, and solar energy billing and Kerala GST compliance.
