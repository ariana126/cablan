// Imported first by `generate-swagger.ts`, before `AppModule` reads the
// startup toggles: the spec describes the whole API, toggled sections
// included, whatever this machine's `.env` says — so it is the same here and
// in CI, and the frontend's client knows finance's routes before finance is
// switched on anywhere. In memory, so no Nosa settings are needed (the
// generator queries nothing anyway).
process.env.FINANCE_ENABLED = 'true';
process.env.FINANCE_START_DATE = '2026-01-01';
process.env.SALES_DATA_SOURCE = 'in-memory';
