/**
 * dependency-cruiser configuration — enforces the DDD + CQRS layer boundaries
 * described in CLAUDE.md. Run with `make lint-architecture`.
 *
 * Layer direction (per module and in `framework/`):
 *   domain  <-  application  <-  infrastructure
 * Dependencies point inward: domain is pure, application may use domain,
 * infrastructure may use both. Nothing points outward.
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment:
        'Circular dependencies make the graph impossible to reason about. ' +
        'Cycles routed through a package `index.ts` barrel are ignored: internal ' +
        'files import the barrel for convenience and the barrel re-exports them, a ' +
        'benign artifact of the re-export pattern rather than a real logic cycle.',
      severity: 'error',
      from: {},
      to: { circular: true, viaNot: '(^|/)index\\.ts$' },
    },
    {
      name: 'domain-not-application-or-infra',
      comment:
        'The domain layer is the innermost ring: it must not depend on the ' +
        'application or infrastructure layers.',
      severity: 'error',
      from: { path: '(^|/)domain/' },
      to: { path: '(^|/)(application|infrastructure)/' },
    },
    {
      name: 'domain-no-framework-libs',
      comment:
        'The domain layer is framework-agnostic business logic — no NestJS or Prisma.',
      severity: 'error',
      from: { path: '(^|/)domain/' },
      to: { path: 'node_modules/(@nestjs|@prisma|prisma)' },
    },
    {
      name: 'application-not-infrastructure',
      comment:
        'The application layer orchestrates the domain; it must not reach into ' +
        'the infrastructure layer.',
      severity: 'error',
      from: { path: '(^|/)application/' },
      to: { path: '(^|/)infrastructure/' },
    },
    {
      name: 'framework-independent-of-modules',
      comment:
        'The shared framework must not depend on feature modules. The single ' +
        'exception is HttpExceptionFilter, which composes the module exception ' +
        'mappers (framework first, then module-specific) — a documented coupling ' +
        'in src/framework/CLAUDE.md.',
      severity: 'error',
      from: { path: '^src/framework/', pathNot: 'exception\\.filter\\.ts$' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'no-own-package-barrel',
      comment:
        'A file must not import its own package barrel (index.ts): it creates an ' +
        'index-routed re-export cycle whose load order is fragile and breaks under import ' +
        'sorting (see the FrameworkExceptionMapper crash). Import sibling files directly.',
      severity: 'error',
      from: {
        path: '^src/framework/(domain|application|infrastructure)/.+',
        pathNot: '/index\\.ts$',
      },
      to: { path: '^src/framework/$1/index\\.ts$' },
    },
    {
      name: 'modules-isolated',
      comment:
        'A feature module must not import another module internally. Cross-module ' +
        'interaction goes over HTTP, not by importing code. The documented exceptions are ' +
        "`MiCompositionFactory`, which reuses products' own GetProductQuery and " +
        "GetCompositionCatalogQuery through the QueryBus to snapshot an MI's product and " +
        'resolve its components and materials (ADR 0011), ' +
        "`BomCompositionFactory`, which reuses manufacturing-instructions' own " +
        "GetManufacturingInstructionByMiCodeQuery through the QueryBus to read an MI's " +
        'composition and current standard BOM, `StandardBomWeights`, which reuses ' +
        "manufacturing-instructions' own GetStandardBomDetailQuery through the " +
        'QueryBus to read the weights of the standard BOM a daily BOM is pinned to ' +
        '(dashboard score, registration preview, export), ' +
        '`ManufacturingInstructionLookup`, which reuses the same ' +
        'GetManufacturingInstructionByMiCodeQuery to resolve the MI codes assigned to an ' +
        'order (issue #101), ' +
        "and `audit-logging`'s own application/event-handlers/**, " +
        'which subscribe directly to the domain events the other modules already emit ' +
        'rather than reusing a command/query — see ' +
        'src/modules/manufacturing-instructions/CLAUDE.md, src/modules/boms/CLAUDE.md and ' +
        'src/modules/audit-logging/CLAUDE.md, and the narrower rules below that bound exactly ' +
        'what each may import.',
      severity: 'error',
      from: {
        path: '^src/modules/([^/]+)/',
        pathNot:
          '^src/modules/(manufacturing-instructions/application/service/mi-composition\\.factory\\.ts|boms/application/service/bom-composition\\.factory\\.ts|boms/application/service/standard-bom-weights\\.ts|boms/application/service/manufacturing-instruction-lookup\\.ts|audit-logging/application/event-handlers/[^/]+/[^/]+\\.ts)$',
      },
      to: { path: '^src/modules/([^/]+)/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'mi-composition-factory-reuse-is-narrow',
      comment:
        "`MiCompositionFactory` may reuse only products' own GetProductQuery and " +
        'GetCompositionCatalogQuery (dispatched through the QueryBus, never their handlers or ' +
        'repositories) and the ProductReadModel and CompositionCatalog types they return — ' +
        'nothing else from that module.',
      severity: 'error',
      from: {
        path: '^src/modules/manufacturing-instructions/application/service/mi-composition\\.factory\\.ts$',
      },
      to: {
        path: '^src/modules/products/',
        pathNot:
          '^src/modules/products/application/queries/(get-product/get-product\\.query\\.ts|list-products/product\\.read-model\\.ts|get-composition-catalog/(get-composition-catalog\\.query|composition-catalog\\.read-model)\\.ts)$',
      },
    },
    {
      name: 'bom-composition-factory-reuse-is-narrow',
      comment:
        "`BomCompositionFactory` may reuse only manufacturing-instructions' own " +
        'GetManufacturingInstructionByMiCodeQuery (dispatched through the QueryBus, never its ' +
        'handler or repository) and the ManufacturingInstructionReadModel type it returns — ' +
        'nothing else from that module.',
      severity: 'error',
      from: {
        path: '^src/modules/boms/application/service/bom-composition\\.factory\\.ts$',
      },
      to: {
        path: '^src/modules/manufacturing-instructions/',
        pathNot:
          '^src/modules/manufacturing-instructions/application/queries/(get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code\\.query\\.ts|list-manufacturing-instructions/manufacturing-instruction\\.read-model\\.ts)$',
      },
    },
    {
      name: 'standard-bom-weights-reuse-is-narrow',
      comment:
        "`StandardBomWeights` may reuse only manufacturing-instructions' own GetStandardBomDetailQuery " +
        '(dispatched through the QueryBus, never its handler or repository) and the ' +
        'StandardBomDetail read model it returns — nothing else from that module. It is the ' +
        'read-side crossing behind every "deviation from standard" read (the dashboard\'s score, the ' +
        "post-registration preview and the export), the read-side mirror of `BomCompositionFactory`'s " +
        "own crossing; the two carve-outs are kept separate so neither widens the other's reach.",
      severity: 'error',
      from: {
        path: '^src/modules/boms/application/service/standard-bom-weights\\.ts$',
      },
      to: {
        path: '^src/modules/manufacturing-instructions/',
        pathNot:
          '^src/modules/manufacturing-instructions/application/queries/get-standard-bom-detail/(get-standard-bom-detail\\.query\\.ts|standard-bom-detail\\.read-model\\.ts)$',
      },
    },
    {
      name: 'manufacturing-instruction-lookup-reuse-is-narrow',
      comment:
        "`ManufacturingInstructionLookup` may reuse only manufacturing-instructions' own " +
        'GetManufacturingInstructionByMiCodeQuery (dispatched through the QueryBus, never its ' +
        'handler or repository) and the ManufacturingInstructionReadModel type it returns — ' +
        'nothing else from that module. It names the MIs an order assigns (issue #101); kept ' +
        "apart from `BomCompositionFactory`'s carve-out so neither widens the other's reach.",
      severity: 'error',
      from: {
        path: '^src/modules/boms/application/service/manufacturing-instruction-lookup\\.ts$',
      },
      to: {
        path: '^src/modules/manufacturing-instructions/',
        pathNot:
          '^src/modules/manufacturing-instructions/application/queries/(get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code\\.query\\.ts|list-manufacturing-instructions/manufacturing-instruction\\.read-model\\.ts)$',
      },
    },
    {
      name: 'audit-logging-event-handlers-reuse-is-narrow',
      comment:
        '`audit-logging` is a pure read-side projector with no aggregate of its own (see ' +
        'src/modules/audit-logging/CLAUDE.md): its application/event-handlers/** subscribe to ' +
        'the mutating domain events `identity`, `products`, `manufacturing-instructions`, ' +
        '`boms`, `maintenance`, `finance` and `shift-scheduling` already emit, and writes its own denormalized read tables. ' +
        "Knowing another module's event *shape* is the one legitimate exception to module " +
        'isolation here — the same category of justified exception as the composition-factory ' +
        'reuse carve-outs above — so this rule pins those handlers to importing only the seven ' +
        "modules' own domain/events/*.ts files: no aggregates, no repositories, no application " +
        'code, no read models.',
      severity: 'error',
      from: { path: '^src/modules/audit-logging/application/event-handlers/' },
      to: {
        path: '^src/modules/(identity|products|manufacturing-instructions|boms|maintenance|finance|shift-scheduling)/',
        pathNot:
          '^src/modules/(identity|products|manufacturing-instructions|boms|maintenance|finance|shift-scheduling)/domain/events/[^/]+\\.ts$',
      },
    },
    {
      name: 'finance-apart-from-production-and-maintenance',
      comment:
        'Finance (ADR 0012) depends on no production or maintenance module (QC included) — ' +
        'not even through a carve-out of modules-isolated. It reaches identity and audit ' +
        "only through the framework's ports.",
      severity: 'error',
      from: { path: '^src/modules/finance/' },
      to: {
        path: '^src/modules/(products|manufacturing-instructions|boms|maintenance)/',
      },
    },
    {
      name: 'production-and-maintenance-apart-from-finance',
      comment:
        'No production or maintenance module (QC included) depends on finance (ADR 0012).',
      severity: 'error',
      from: {
        path: '^src/modules/(products|manufacturing-instructions|boms|maintenance)/',
      },
      to: { path: '^src/modules/finance/' },
    },
    {
      name: 'sql-server-driver-only-in-nosa',
      comment:
        "Only finance's Nosa adapter talks to SQL Server (ADR 0012): the driver is " +
        'imported nowhere outside src/modules/finance/infrastructure/nosa/.',
      severity: 'error',
      from: { pathNot: '^src/modules/finance/infrastructure/nosa/' },
      to: { path: 'node_modules/(@types/)?(mssql|tedious)/' },
    },
    {
      name: 'nosa-only-from-finance-infrastructure',
      comment:
        "Nosa's adapter is known only to finance's infrastructure, which wires it " +
        '(ADR 0012); its domain and application see the sales data through ports.',
      severity: 'error',
      from: { pathNot: '^src/modules/finance/infrastructure/' },
      to: { path: '^src/modules/finance/infrastructure/nosa/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Include type-only imports so an `import type` can't smuggle a layer break past the check.
    tsPreCompilationDeps: true,
    // Resolve the @framework/* path alias.
    tsConfig: { fileName: 'tsconfig.json' },
    // Co-located unit tests are not part of the layer graph.
    exclude: { path: '\\.spec\\.ts$' },
  },
};
