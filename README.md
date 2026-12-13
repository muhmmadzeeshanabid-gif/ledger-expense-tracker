# Ledger - Monthly Bill Manager

Next.js App Router / JSX dashboard for managing client funds, recurring bills and monthly statements. Run `npm install`, `npm test`, and `npm run dev` (or `npm run build`).

Seven generic monthly templates are seeded on first use. The first two have fixed amounts; the other five have no amount until entered. Due dates are optional; actual payment dates are entered manually. Private bill metadata can be merged using Settings > Import private bill setup / restore backup. Never commit a private setup or real financial backup. Browser local storage is not shared across devices. There is no server login or cloud database. Export backups regularly. Existing legacy records can be explicitly imported.
