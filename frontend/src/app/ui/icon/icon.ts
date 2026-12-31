import { Directive, effect, ElementRef, inject, input, Renderer2 } from '@angular/core';

/** A circle as path data, so every glyph is a plain list of `d` strings. */
function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

const CALENDAR =
  'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4';

/**
 * The app's line icons, by name. Each is drawn on a 24px grid as stroked paths; the directive below
 * supplies the stroke style, so a glyph here is geometry only.
 *
 * **Drawn for right-to-left.** The document is `dir="rtl"` and nothing in this app renders
 * left-to-right, so a directional glyph is drawn the way it points in Persian rather than mirrored
 * at run time: «بازگشت» (`back`) points right, a checklist's ticks sit on the right, «برگرداندن»
 * (`undo`) turns back to the right. Glyphs that read the same both ways (plus, check, chevrons up
 * and down) need no such care.
 */
const ICONS = {
  // Actions
  add: ['M12 5v14M5 12h14'],
  edit: ['M4 20l4-1L19 8l-3-3L5 16z'],
  delete: ['M4 7h16M10 11v6M14 11v6', 'M6 7l1 13h10l1-13M9 7V4h6v3'],
  close: ['M6 6l12 12M18 6L6 18'],
  cancel: [circle(12, 12, 9), 'M9 9l6 6M15 9l-6 6'],
  check: ['M5 12l5 5L20 7'],
  /** «… مشابه» — a new record started as a copy of this one (issue #133): a sheet behind a sheet
   * that has a plus on it. */
  duplicate: [
    'M9 11a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z',
    'M15 12.5v5M12.5 15h5',
    'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  ],
  upload: ['M12 15V4M7 9l5-5 5 5', 'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4'],
  'check-circle': [circle(12, 12, 9), 'M8 12l3 3 5-6'],
  save: [
    'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M7 3v5h8',
    'M7 21v-7h10v7',
  ],
  filter: ['M4 5h16l-6 8v6l-4-2v-4z'],
  clear: ['M14.5 4.5l5 5L11 18H6.5l-3-3z', 'M9 10l5 5', 'M11 21h9'],
  block: [circle(12, 12, 9), 'M5.6 5.6l12.8 12.8'],
  retry: ['M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8', 'M21 3v5h-5'],
  resample: [
    'M3 12a9 9 0 0 1 9-9c2.5 0 4.9 1 6.7 2.7L21 8',
    'M21 3v5h-5',
    'M21 12a9 9 0 0 1-9 9c-2.5 0-4.9-1-6.7-2.7L3 16',
    'M8 16H3v5',
  ],
  undo: ['M15 14l5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
  back: ['M5 12h14', 'M13 6l6 6-6 6'],
  // Stepping through time: earlier toward the start edge (right), later toward the end edge (left).
  previous: ['M9 6l6 6-6 6'],
  next: ['M15 6l-6 6 6 6'],
  // Moving an item within an ordered list (a product's components): vertical, so the same both ways.
  'move-up': ['M12 19V5', 'M6 11l6-6 6 6'],
  'move-down': ['M12 5v14', 'M6 13l6 6 6-6'],
  // The product tree: a folder opened (chevron down) or closed (`next`, toward the end edge).
  'chevron-down': ['M6 9l6 6 6-6'],
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  login: ['M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4', 'M21 12H10', 'M14 8l-4 4 4 4'],
  details: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', circle(12, 12, 3)],
  history: ['M3 12a9 9 0 1 0 9-9c-2.5 0-4.9 1-6.7 2.7L3 8', 'M3 3v5h5', 'M12 7v5l4 2'],
  spreadsheet: [
    'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
    'M4 9h16M4 15h16M10 3v18',
  ],
  calendar: [CALENDAR],
  'calendar-check': [CALENDAR, 'M9 15l2 2 4-4'],
  'calendar-days': [CALENDAR, 'M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01'],
  clock: [circle(12, 12, 9), 'M12 7v5l3 2'],
  // A row's «عملیات بیشتر» menu trigger: three dots, the same in both directions.
  more: [circle(12, 5, 1.2), circle(12, 12, 1.2), circle(12, 19, 1.2)],
  // Explanations and notices (issue #112): a hint before saving, a figure's definition.
  info: [circle(12, 12, 9), 'M12 11v5', 'M12 8h.01'],
  // Something overdue: attention, said in words beside it as well.
  alert: ['M12 3l9.5 17h-19z', 'M12 10v4', 'M12 17h.01'],

  // Navigation: the work areas and the pages under them
  'quality-control': [
    'M9 4h6v3H9z',
    'M15 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2',
    'M9 14l2 2 4-4',
  ],
  wrench: [
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z',
  ],
  database: [
    'M5 6a7 3 0 1 0 14 0a7 3 0 1 0-14 0',
    'M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6',
    'M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6',
  ],
  shield: ['M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6z', 'M9 12l2 2 4-4'],
  // The module folders' own: product engineering a ruler and a set square, material consumption a
  // meter's needle, sales a price tag (its hole at the start edge, RTL) and finance a calculator.
  'ruler-square': ['M15 3h6v18h-6z', 'M21 7.5h-3M21 12h-3M21 16.5h-3', 'M12 21V7L3 21z'],
  gauge: ['M4.2 17.5a9 9 0 1 1 15.6 0', circle(12, 13, 1.5), 'M13.1 11.9L16.5 8.5'],
  'price-tag': [
    'M11.4 2.6a2 2 0 0 1 1.4-.6H20a2 2 0 0 1 2 2v7.2a2 2 0 0 1-.6 1.4l-8.7 8.7a2.4 2.4 0 0 1-3.4 0l-6.6-6.6a2.4 2.4 0 0 1 0-3.4z',
    circle(16.5, 7.5, 1),
  ],
  calculator: [
    'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z',
    'M8 7h8v3H8z',
    'M8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01',
  ],
  'pie-chart': ['M21 12a9 9 0 1 1-9-9v9z', 'M15 3.5a9 9 0 0 1 5.5 5.5H15z'],
  scale: [
    'M12 3v18',
    'M8 21h8',
    'M5 7h14',
    'M2 14l3-7 3 7a3 3 0 0 1-6 0z',
    'M16 14l3-7 3 7a3 3 0 0 1-6 0z',
  ],
  verified: [
    'M3.9 8.6a4 4 0 0 1 4.8-4.8 4 4 0 0 1 6.7 0 4 4 0 0 1 4.8 4.8 4 4 0 0 1 0 6.7 4 4 0 0 1-4.8 4.8 4 4 0 0 1-6.7 0 4 4 0 0 1-4.8-4.8 4 4 0 0 1 0-6.7z',
    'M9 12l2 2 4-4',
  ],
  dashboard: ['M4 4h7v9H4z', 'M13 4h7v5h-7z', 'M13 11h7v9h-7z', 'M4 15h7v5H4z'],
  checklist: [
    'M4 6h10M4 12h10M4 18h10',
    'M17 6l1.5 1.5L21 5',
    'M17 12l1.5 1.5L21 11',
    'M17 18l1.5 1.5L21 17',
  ],
  package: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M12 12l8-4.5M12 12L4 7.5M12 12v9'],
  // The product classification: a family over the values its tree branches by.
  hierarchy: ['M9 3h6v5H9z', 'M3 16h6v5H3z', 'M15 16h6v5h-6z', 'M12 8v4M6 16v-4h12v4'],
  layers: ['M12 3l9 4.5-9 4.5-9-4.5z', 'M3 12l9 4.5 9-4.5', 'M3 16.5l9 4.5 9-4.5'],
  flask: [
    'M9 3h6',
    'M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3',
    'M7 15h10',
  ],
  cog: [
    circle(12, 12, 6),
    circle(12, 12, 2),
    'M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',
  ],
  hammer: [
    'M15 12l-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9',
    'M18 15l4-4',
    'M21.5 11.5l-1.9-1.9A2 2 0 0 1 19 8.2V7l-2.3-2.3A6 6 0 0 0 12.5 3H9l.9.8A6.2 6.2 0 0 1 12 8.4V10l2 2h1.2a2 2 0 0 1 1.4.6l1.9 1.9',
  ],
  activity: ['M22 12h-4l-3 9L9 3l-3 9H2'],
  users: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    circle(9, 7, 4),
    'M22 21v-2a4 4 0 0 0-3-3.9',
    'M16 3.1a4 4 0 0 1 0 7.8',
  ],
  document: ['M7 3h7l5 5v13H7z', 'M14 3v5h5'],
  // The two specialties of a maintenance activity (issue #108): «برق» a lightning bolt, «مکانیک»
  // the cog.
  bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  // A binder's folder: an equipment's technical file on `/pm-plans` (issue #92).
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  // Planning (issue #101): a clipboard for the category, an order slip for «سفارشات».
  clipboard: [
    'M9 3h6v3H9z',
    'M9 4.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1h-3',
    'M9 12h6M9 16h4',
  ],
  receipt: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6M9 12h6M9 16h3'],
  // An MI («روش تولید»): a bound recipe book, its steps listed.
  recipe: ['M5 4a1 1 0 0 1 1-1h13v18H6a1 1 0 0 1-1-1z', 'M9 3v18', 'M12 8h4M12 12h4M12 16h2'],
  // Production QC (issue #119): the QC catalog a list with its ticks on the right (RTL), an
  // equipment's QC folder a folder with a tick, the in-production inspection and the equipment's
  // sticker a QR code, and its download an arrow into a tray.
  'list-check': [
    'M3 6h11M3 12h11M3 18h11',
    'M17 6l1.5 1.5L21 5M17 12l1.5 1.5L21 11M17 18l1.5 1.5L21 17',
  ],
  'folder-check': [
    'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    'M9 13l2 2 4-4',
  ],
  'qr-code': [
    'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z',
    'M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2z',
  ],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M4 20h16'],
  // Finance (ADR 0012): the treasury a wallet, a pro-forma a priced sheet — its lines on the right
  // (RTL) and its total underlined at the foot.
  wallet: [
    'M4 7a2 2 0 0 1 2-2h12v4',
    'M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z',
    'M16 14.5h.01',
  ],
  invoice: ['M5 3h14v18H5z', 'M10 7h6M10 11h6', 'M8 16h8', 'M8 18.5h8'],
  // Area 3b: an invoice with terms of its own — a sheet, a coin of what it owes over its end corner
  // (left, RTL).
  instalments: ['M4 11V3h15v18h-6', 'M9 7h6M12 11h3', circle(7, 17, 4), 'M7 15v4'],
  // Area 4: a customer's account — a card, its lines on the right (RTL) and the person on the left.
  account: [
    'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    circle(8.5, 10.5, 2),
    'M5.5 16c.5-1.5 1.7-2.5 3-2.5s2.5 1 3 2.5',
    'M14 10h4M14 13.5h3',
  ],
  // Area 6: the sales cash plan — money coming in against money owed.
  'cash-plan': ['M7 4v16', 'M3 16l4 4 4-4', 'M17 20V4', 'M13 8l4-4 4 4'],
  // Area 8: what to follow up — a list whose first line asks for something — and a cheque: a slip
  // with its amount boxed at the end (left, RTL) and signed under it.
  'follow-up': ['M18 5v5', 'M18 13.5h.01', 'M4 6h10M4 12h10M4 18h16'],
  cheque: ['M3 6h18v12H3z', 'M12 10h6', 'M6 9.5h3v2H6z', 'M6 15c1-1.5 2 1.5 3 0s2 1.5 3 0'],
  // The triage of receipts: what comes in goes one of two ways.
  triage: [
    'M12 3v7',
    'M12 10l-6 6v4',
    'M12 10l6 6v4',
    'M3.5 18L6 20.5 8.5 18',
    'M15.5 18l2.5 2.5 2.5-2.5',
  ],
  camera: [
    'M4 8a2 2 0 0 1 2-2h2l2-2h4l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
    circle(12, 13, 3.5),
  ],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICONS;

/** Every name the directive knows, for specs that sweep the whole set. */
export const ICON_NAMES = Object.keys(ICONS) as readonly IconName[];

const SVG_NAMESPACE = 'svg';

/**
 * Draws one of `ICONS` inside the `mat-icon` it sits on: `<mat-icon appIcon="add" />`.
 *
 * Inline SVG, per the design system — there is no icon font, so the ligature form would render its
 * literal word. The SVG is the `mat-icon`'s direct child, which is what Material's button, menu and
 * list styles size and space (a wrapper component in between would fall outside their `> .mat-icon`
 * selectors). An attribute directive rather than a component so it can share the element with
 * `MatIcon`, the way Material's own `svgIcon` does — without the registry, whose lookups would make
 * every spec register the set first.
 *
 * Decoration: `mat-icon` is `aria-hidden`, and the label beside it carries the meaning, so adding
 * an icon to a button never changes its accessible name.
 */
@Directive({ selector: '[appIcon]' })
export class Icon {
  readonly appIcon = input.required<IconName>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private drawn: SVGElement | null = null;

  constructor() {
    effect(() => this.draw(ICONS[this.appIcon()]));
  }

  private draw(paths: readonly string[]): void {
    const svg: SVGElement = this.renderer.createElement('svg', SVG_NAMESPACE);
    for (const [name, value] of Object.entries({
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    })) {
      this.renderer.setAttribute(svg, name, value);
    }
    for (const d of paths) {
      const path: SVGPathElement = this.renderer.createElement('path', SVG_NAMESPACE);
      this.renderer.setAttribute(path, 'd', d);
      this.renderer.appendChild(svg, path);
    }

    if (this.drawn) {
      this.renderer.removeChild(this.host.nativeElement, this.drawn);
    }
    this.renderer.appendChild(this.host.nativeElement, svg);
    this.drawn = svg;
  }
}
