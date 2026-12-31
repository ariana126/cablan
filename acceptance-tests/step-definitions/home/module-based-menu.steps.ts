import { DataTable, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  EnsureMainMenuIs,
  MainMenuEntry,
  ViewTheWholeMainMenu,
} from '../../screenplay/home/main-menu-access';

When('{actor} منوی اصلی را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewTheWholeMainMenu()),
);

Then('منوی اصلی او دقیقاً به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureMainMenuIs(
      table.hashes().map((row): MainMenuEntry => ({
        module: row['ماژول'],
        page: row['صفحه'],
      })),
    ),
  ),
);
