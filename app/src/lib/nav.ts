/* The sidebar and the palette both read this list. External items open the current app. */
type Item = [label: string, to: string, icon: string, external?: boolean];
export const NAV: [string | null, Item[]][] = [
  [null, [['Overview', '/', 'home']]],
  ['Market', [['Operators', '/operators', 'ops'], ['Pricing', '/pricing', 'price']]],
  ['Contracts', [['Awards', '/tenders', 'award'], ['Pipeline', '/pipeline', 'pipe'], ['Renewals', '/renewals', 'renew']]],
  ['Network', [['Routes', '/routes', 'route'], ['Map', '/map', 'map'], ['Garages', '/garages', 'garage'], ['Fleet', '/fleet', 'fleet'], ['Stops', '/#/stops', 'stop', true]]],
  ['Operations', [['Performance', '/performance', 'perf'], ['Service', '/#/diversions', 'service', true], ['Street works', '/#/streetworks', 'works', true], ['Traffic orders', '/#/tro', 'order', true]]],
  ['Reference', [['CPI-CPA', '/#/cpi', 'cpi', true], ['Data and API', '/docs', 'api', true], ['About', '/#/about', 'info', true], ['Style guide', '/styleguide', 'style']]],
];
