/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Zero circular dependencies allowed anywhere inside src/.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-isolation',
      severity: 'error',
      comment: 'Pure domain math may never import React, Next.js, adapters, services, UI, or app routes.',
      from: { path: '^src/domain' },
      to: {
        path: '(^node_modules/(react|next)(/|$)|^src/(adapters|services|features|components|app|lib))',
      },
    },
    {
      name: 'adapter-isolation',
      severity: 'error',
      comment:
        'Adapters may only depend on domain/shared (types, presets, ohlcv, anomaly) or cache; never services, UI, or sibling domain engines.',
      from: { path: '^src/adapters' },
      to: {
        path: '^src/(services|features|components|app|lib)|^src/domain/(backtest|lp|execution|portfolio|export)',
      },
    },
    {
      name: 'ui-boundary',
      severity: 'error',
      comment: 'UI components and feature views must talk through HTTP /api contracts or domain types, never adapters or services directly.',
      from: { path: '^src/(features|components)' },
      to: { path: '^src/(adapters|services)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
