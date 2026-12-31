import {
  Check,
  d,
  notes,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import { Ensure, equals, isPresent, not } from '@serenity-js/assertions';
import { Attribute, Click, isVisible, Page, Text } from '@serenity-js/web';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import { AppShell } from '../ui/app-shell';
import { BomDashboardPage } from '../ui/bom-dashboard-page';
import { ComponentsPage } from '../ui/components-page';
import { HomePage } from '../ui/home-page';
import { ViewHomePage } from './home-page-shortcuts';

/**
 * Where a page sits in the main menu: the categories to open, outermost first. Only the pages a
 * scenario opens from the menu are listed — a missing one fails loudly rather than guessing.
 */
const MAIN_MENU_TRAILS: Record<string, readonly string[]> = {
  'داشبورد روزانه': ['کنترل مصرف مواد'],
  اجزا: ['اطلاعات پایه'],
  'روش تولید (MI)': ['مهندسی محصول'],
  // Finance's folders are shown only while `GET /api/features` says `finance: true`.
  پیش‌فاکتورها: ['فروش'],
  'حساب‌های مشتریان': ['فروش'],
  'تراز فروش': ['مالی'],
  'فاکتورهای بدون پیش‌فاکتور': ['فروش'],
  پیگیری‌ها: ['فروش'],
  'چک‌های دریافتی': ['فروش'],
  'دریافت پرداخت': ['خزانه'],
};

const trailTo = (page: string): readonly string[] => {
  const trail = MAIN_MENU_TRAILS[page];
  if (!trail) {
    throw new Error(
      `No main menu trail is known for «${page}» — add it to MAIN_MENU_TRAILS in ` +
        'screenplay/home/main-menu-access.ts.',
    );
  }
  return trail;
};

/** Opens the drawer if the viewport keeps it shut, on a page already signed in. */
const OpenTheMainMenu = (): Task =>
  Task.where(
    '#actor opens the main menu',
    Check.whether(AppShell.openMainMenuButton(), isVisible()).andIfSo(
      Click.on(AppShell.openMainMenuButton()),
    ),
    WaitUntil(AppShell.mainMenu(), isVisible()),
  );

/** Opens a category of the main menu unless it already is: a category holding the current page
 * opens itself, and clicking it again would close it. */
const ExpandMainMenuCategory = (label: string): Task =>
  Task.where(
    d`#actor expands the main menu category «${label}»`,
    WaitUntil(AppShell.mainMenuCategory(label), isPresent()),
    Check.whether(
      Attribute.called('aria-expanded').of(AppShell.mainMenuCategory(label)),
      equals('false'),
    ).andIfSo(Click.on(AppShell.mainMenuCategory(label))),
  );

export const OpenFromTheMainMenu = {
  /**
   * «{actor} … را از منوی اصلی باز می کند» — logs in through `/login` (landing on home), opens the
   * drawer if the viewport keeps it shut, expands the page's categories and follows its link.
   */
  thePage: (page: string): Task =>
    Task.where(
      d`#actor opens «${page}» from the main menu`,
      LogIn.using(
        notes<AuthNotes>().get('username'),
        notes<PersonaCredentialsNotes>().get('password'),
      ),
      WaitUntil(HomePage.heading(), isVisible()),
      OpenTheMainMenu(),
      ...trailTo(page).map(ExpandMainMenuCategory),
      WaitUntil(AppShell.mainMenuPage(page), isPresent()),
      Click.on(AppShell.mainMenuPage(page)),
    ),
};

/**
 * «{actor} منوی … را باز می کند» — logs in through `/login`, opens the drawer if shut and expands
 * that category of the main menu.
 */
export const OpenTheMainMenuCategory = (category: string): Task =>
  Task.where(
    d`#actor opens the main menu category «${category}»`,
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
    WaitUntil(HomePage.heading(), isVisible()),
    OpenTheMainMenu(),
    ExpandMainMenuCategory(category),
  );

/**
 * «{actor} منوی اصلی را مشاهده می کند» — the home page, then the drawer with every category open.
 * The home page first: its shortcut groups render from the same role and feature flags as the menu,
 * so once they are there the menu is complete.
 */
export const ViewTheWholeMainMenu = (): Task =>
  Task.where(
    '#actor views the whole main menu',
    ViewHomePage(),
    OpenTheMainMenu(),
    // In the menu's own order, so a category is open before the ones nested in it.
    AppShell.mainMenuCategories().forEach(async ({ actor, item }) =>
      actor.attemptsTo(
        Check.whether(
          Attribute.called('aria-expanded').of(item),
          equals('false'),
        ).andIfSo(Click.on(item)),
      ),
    ),
  );

/** One row of «منوی اصلی او دقیقاً به صورت زیر باشد». */
export interface MainMenuEntry {
  module: string;
  page: string;
}

/** A category that holds no page itself — reported, so that it fails the exact comparison. */
const NO_PAGE = '(بدون صفحه)';

const asRow = ({ module, page }: MainMenuEntry): string =>
  `${module} ← ${page}`;

const singleSpaced = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * The main menu as (category, page) rows in the order it draws them. A page goes under the category
 * that holds it directly, so a nested category shows up as a module of its own.
 */
const TheMainMenuByModule = (): QuestionAdapter<string[]> =>
  Question.about('the main menu, module by module', async (actor) => {
    const rows: string[] = [];
    for (const category of await actor.answer(AppShell.mainMenuCategories())) {
      const module = singleSpaced(await actor.answer(Text.of(category)));
      const groupId = await actor.answer(
        Attribute.called('aria-controls').of(category),
      );
      const pages = await actor.answer(
        Text.ofAll(AppShell.mainMenuPagesOfGroup(groupId)),
      );
      for (const page of pages.length > 0 ? pages : [NO_PAGE]) {
        rows.push(asRow({ module, page: singleSpaced(page) }));
      }
    }
    return rows;
  });

/** Every page link the open menu offers, a link outside any category included. */
const TheMainMenuPages = (): QuestionAdapter<string[]> =>
  Question.about('the pages in the main menu', async (actor) =>
    (await actor.answer(Text.ofAll(AppShell.mainMenuPages()))).map(
      singleSpaced,
    ),
  );

/**
 * «منوی اصلی او دقیقاً به صورت زیر باشد» — these modules and pages and no others, in this order.
 */
export const EnsureMainMenuIs = (expected: MainMenuEntry[]): Task =>
  Task.where(
    d`#actor ensures the main menu is exactly ${expected.map(asRow).join('، ')}`,
    Ensure.that(TheMainMenuByModule(), equals(expected.map(asRow))),
    Ensure.that(TheMainMenuPages(), equals(expected.map(({ page }) => page))),
  );

/** ««X» در آن منو درست بالای «Y» باشد» — in the open menu, X's link comes immediately before Y's. */
export const EnsureMenuEntryIsRightAbove = (
  upper: string,
  lower: string,
): Task =>
  Task.where(
    d`#actor ensures «${upper}» is right above «${lower}» in the main menu`,
    WaitUntil(AppShell.mainMenuPage(lower), isPresent()),
    Ensure.that(
      Question.about(
        d`the main menu entry right above «${lower}»`,
        async (actor) => {
          const entries = (
            await actor.answer(Text.ofAll(AppShell.mainMenuPages()))
          ).map((entry) => entry.replace(/\s+/g, ' ').trim());
          return entries[entries.indexOf(lower) - 1];
        },
      ),
      equals<string | undefined>(upper),
    ),
  );

/**
 * «داشبورد روزانه به او نشان داده شود» — the dashboard's own heading at its own address. A page the
 * role may not reach keeps the URL but renders the not-found page instead, so the heading is what
 * tells the two apart.
 */
export const EnsureDailyBomDashboardShown = (): Task =>
  Task.where(
    '#actor ensures the daily BOM dashboard is shown',
    WaitUntil(Page.current().url().pathname, equals('/boms/dashboard')),
    WaitUntil(BomDashboardPage.heading(), isVisible()),
  );

/**
 * «فهرست اجزا به او نشان داده شود» — the components page with its list loaded: the list's result
 * count appears only once the system has answered with the components, and no refusal or error
 * banner stands in for them.
 */
export const EnsureComponentListShown = (): Task =>
  Task.where(
    '#actor ensures the component list is shown',
    WaitUntil(Page.current().url().pathname, equals('/components')),
    WaitUntil(ComponentsPage.heading(), isVisible()),
    WaitUntil(ComponentsPage.list(), isVisible()),
    WaitUntil(ComponentsPage.listCount(), isPresent()),
    Ensure.that(ComponentsPage.listAlert(), not(isPresent())),
  );
