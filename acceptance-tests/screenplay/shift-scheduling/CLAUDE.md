# Shift programs («برنامه شیفت»)

For `specs/shift-scheduling/`, its steps, `screenplay/shift-scheduling/` and `screenplay/ui/shift-programs-page.ts`.

## Doors

- **UI** for the plain `When`s. **HTTP** for every precondition and fact, «شیفت های روز … باشد» included, even after a
  step that views the day on the page.
- **A «تلاش …» goes where the page lets it.** Roles without access use the API, and so do a start at a shift that has ended
  and an edit of a program that has started, since the page offers neither. The table forms (an overlap, the running
  shift) use the browser. Each sets `common/refusal-door-context.ts`, which «به او گفته شود که …» reads.

## Time

- **All shift times are Tehran time**: `common/jalali-datetime.ts#tehranWallClockInstant`, never `parseJalaliDateTime`.
- **The Background defines its program while the clock still reads `scenarioStartInstant`** (1404/10/11), so that its start
  is ahead, and as the first program it needs no current shift. It must run before any «اکنون … باشد».
- **«… اجرا شده باشد» turns the clock back to define a program whose start is past** (another area's background has
  moved the clock), then puts it back: the backend refuses a start before «now».
- **A scenario with no «اکنون» stays at 1404/10/11**, a year before its days, so the page reaches a day through
  «رفتن به تاریخ», never by turning weeks.
- **`endOfShift` gives the end of the shift day when the day has no shift of that name.** The audit outline names the
  night of 1405/10/18, a Friday, which is closed all day.

## The page

- **The shift rows repeat the same labels**, so they are read inside a day's group (the correction dialog has none), and a
  new row's fields are the last of each name. «نام دلخواه» exists only in the rows that use it.
- **The start is chosen last**: its options come from a request, and a `mat-select` with no options doesn't open.
