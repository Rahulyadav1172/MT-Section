# Ayodhya Police Motor Transport (MT) Branch — Digital Fleet Management System

Official Fleet Management Portal (`mt.ayodhyapolice.in`) for monitoring and managing the **222-vehicle Ayodhya District Police fleet** across **Civil Police**, **Traffic Police**, and **UP 112 (PRV)** units.

## Key Modules
- **Role-Based Authentication (2-Role Model)**: Minimal centered login with automatic role detection (`super_admin` and `admin`) via Supabase Auth (`public.user_roles`) or local Officer ID lookup.
- **Dashboard (`/dashboard`)**: Summary KPI cards (`Total Fleet 222`, `Active`, `Under Maintenance`, `Expiring Alerts`), Department-wise distribution chart, and Urgent Alerts preview.
- **Fleet Directory (`/fleet`) & Digital Profile (`/fleet/[id]`)**: E-commerce style catalog with search, Department & Vehicle Class filters (`Heavy`, `Medium`, `Light (Small)`, `Two-Wheeler (Motorcycle)`), Cards/Register table switcher, and dedicated 4-tab Vehicle Profile pages.
- **Add / Edit Vehicle (`/fleet/add`)**: 4-step wizard with Engine, Interior, and Exterior condition photo upload & preview cards.
- **Maintenance & Repairs (`/maintenance`)**: Workshop job cards, 3–5 year expense history, PDF/Image bill uploads, and automatic **Poor Performing / High Fuel Consumption** flagging.
- **Fuel & Logbook Reconciliation (`/fuel`)**: Fuel issued (liters), odometer progression, efficiency calculation, and discrepancy/misuse detection.
- **Compliance & Alerts (`/alerts`)**: Automated reminders for Servicing, Insurance, PUC, and Fitness Certificates expiring within 30, 15, and 7 days.
- **Live GPS Tracking (`/gps`)**: Interactive Ayodhya District GIS map with color-coded department markers, telemetry popup cards, and REST API / Webhook hardware ingestion tester (`AIS-140`, `Teltonika`, `Traccar`, `Fleetx`).
- **Reports & Exports (`/reports`)**: One-click pure-JS A4 PDF reports (with embedded vehicle photos) and UTF-8 BOM RTC/Excel CSV exports.
- **User & Audit Management (`/admin`)**: Restricted to `Super Admin` for RBAC governance, system audit logs, and database sync.

## Supabase Setup
1. Run [`supabase/schema.sql`](supabase/schema.sql) in your Supabase SQL Editor to create all tables (`user_roles`, `vehicles`, `maintenance_logs`, `fuel_logs`, `compliance_alerts`, `audit_logs`), RLS policies, triggers, storage buckets (`vehicle-photos`, `repair-bills`), and the 222-vehicle seed dataset.
2. Copy `.env.example` to `.env.local` (and configure `js/env.js` if deploying statically) with your Supabase URL and publishable/anon key.
3. Open `index.html` via any static HTTP server (e.g., `python -m http.server 8080`).

---
&copy; 2026 Ayodhya Police. All Rights Reserved.
