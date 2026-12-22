# Finance amount fields group their digits while typing — design

Date: 2026-12-22 · Slug: `finance-amount-digit-grouping` · Plan:
[the implementation plan](../plans/2026-12-22-finance-amount-digit-grouping.md)

## Intent and why

Finance amounts are millions to billions of Rial. Today every Rial amount field in «مالی» shows
what is typed as one unbroken run of digits (`125000000`), so a person counting zeros can easily
enter one too few or too many — and allocate, or move to credit, the wrong amount. The
stakeholder (the sales side) asked that the fields put in a thousands separator while typing "so
you don't get mixed up".

After this change, every Rial amount field in finance shows its digits grouped in threes, in
Persian digits, **as the person types** — `۱۲۵٬۰۰۰٬۰۰۰` — exactly the way amounts already read
everywhere else on the finance pages (`formatPersianNumber`, `Intl.NumberFormat('fa-IR')`).

## What was agreed with the stakeholder (the card)

- Every Rial amount field in finance groups its digits in threes while typing, in Persian digits:
  - «مبلغ (ریال)» of «انتقال <receipt> به اعتبار» (`AccountAmountDialog`);
  - «اعتبار اولیه (ريال)» of «ثبت اعتبار اولیه» (`AccountAmountDialog`, `withReason`);
  - each row's «مبلغ <title> پیش‌فاکتور <n>» of «تخصیص <receipt>» and «تسویه از اعتبار»
    (`AccountSettleDialog`);
  - each firm row's «مبلغ (ریال)» and each forecast row's «کاهش (ریال)» of the conversion dialog
    (`ProformaConversionDialog`);
  - a settlement-terms row's «مبلغ (ریال)» while its «نوع مبلغ» is fixed (`ProformaTermsDialog`).
- An amount a dialog opens with is shown grouped too.
- Persian or Latin digits may be typed, or an amount pasted; the result is the same.
- The caret stays where the person is typing: deleting or inserting a digit in the middle moves
  the separators, not the caret's place among the digits.
- «درصد» and «تعداد روز» get no separator (nor do delivery numbers or any other field).
- What is saved, and every existing rule (validation, messages, limits), is unchanged.

No business rule changes, so no Gherkin changes: the card carried no scenarios.

## Goals, non-goals, anti-goals

- **Goals:** the grouping above, in the five dialogs above; opening values grouped; caret kept;
  pasted or Latin-digit input normalised.
- **Non-goals:** amounts outside finance (no other area has Rial inputs); the amount in words; any
  change to the API, to what is sent, or to the parsing (`parseRialAmount`, `wholeNumber` already
  read Persian, Arabic-Indic and Latin digits and strip `,` `٬` and spaces).
- **Anti-goals (a failure even if it "works"):**
  - a different amount reaching the API than the one shown;
  - the caret jumping to the end on every keystroke, or Backspace next to a separator doing
    nothing;
  - silently dropping characters that aren't digits: text that isn't a whole number must stay as
    typed, so today's message «مبلغ را با رقم و بدون اعشار بنویسید.» still appears;
  - grouping a percentage or a day count.

## Constraints

- Angular 21, signal forms (`[formField]`), `matInput` inside an outline `mat-form-field`; the
  fields are `type="text"` `inputmode="numeric"` and stay so (a `type="number"` input can't hold
  separators).
- The markup is the acceptance suite's contract: labels and accessible names must not change. The
  suite types with Playwright's `fill` (one `input` event carrying the whole text) and reads the
  conversion dialog's firm amounts back with `Value.of`, stripping everything but digits after
  converting them to Latin — grouped Persian text reads the same.
- Persian digits for what a visitor reads (`frontend/CLAUDE.md`, "Persian, RTL").
- Root `CLAUDE.md`: prefer a maintained package over hand-written code — see Approaches.

## Approaches

1. **An attribute directive on the native `<input>` (chosen).** `appRialAmount` listens to the
   input's `input` and `beforeinput` events, rewrites the element's text to grouped Persian digits,
   puts the caret back after the same number of digits, and re-dispatches `input` so `[formField]`
   stores the grouped text in the model. Trade-offs: a little DOM code of our own; but it keeps
   `matInput`, the labels, the signal-form bindings and every accessible name exactly as they are,
   and it is one line per field in five templates.
2. **A custom form control** (`FormValueControl` component wrapping the input). Cleaner model
   boundary, but it would have to implement `MatFormFieldControl` to live inside `mat-form-field`,
   would replace the native `matInput` the acceptance suite locates by label, and is far more code
   for the same behaviour. Rejected.
3. **A masking library** (`ngx-mask`, `imask`). The root `CLAUDE.md` prefers packages, so this was
   weighed first. Neither emits Persian digits (both group Latin digits with a configurable
   separator), so the agreed "Persian digits, like the rest of the page" can't be met without
   post-processing around them, at which point the library does nothing the directive wouldn't;
   both also bring their own `ControlValueAccessor` plumbing beside signal forms. Rejected, and the
   reason is recorded here as the root `CLAUDE.md` asks.

## Technical decisions

1. **Where it lives:** `frontend/src/app/ui/rial-amount-input/` — a route-agnostic, presentational
   directive (`RialAmountInput`, selector `input[appRialAmount]`) plus a pure function file
   (`grouped-digits.ts`). Finance is its only user today, but it holds no finance knowledge.
2. **The pure function** `groupDigits(text: string, caret: number): { text: string; caret: number }`:
   - Strip the separators the parsers already accept (`,`, `٬`, any whitespace) and convert
     Persian/Arabic-Indic digits to Latin (`toLatinDigits`).
   - If what remains is empty or not all digits (`/^\d*$/` fails), return the input **unchanged**
     (text and caret) — so non-numeric input reaches validation as typed.
   - Otherwise group the digit string from the right in threes joined with `٬` (U+066C, the
     separator `Intl.NumberFormat('fa-IR')` uses), convert to Persian digits (`toPersianDigits`).
     Digits are kept as typed (no `Number()` round-trip), so leading zeros and long numbers are not
     altered or rounded.
   - Caret: count the digits (any script) left of `caret` in the input; place the new caret right
     after that many digits in the output (0 digits → position 0).
   - A spec asserts that, for whole numbers, the output equals `formatPersianNumber(n)`, so the
     field and the rest of the page can never drift apart.
3. **The directive:**
   - `input` (host listener): skip while `event.isComposing`; skip events it dispatched itself;
     compute `groupDigits(el.value, el.selectionStart ?? el.value.length)`; if the text differs,
     set `el.value`, then dispatch a bubbling `new Event('input')` (so `[formField]` writes the
     grouped text to the model whichever listener ran first), then `el.setSelectionRange(caret,
     caret)` — only when the element is focused, so a programmatic reformat never steals focus.
     Angular's later write of the identical value doesn't move the caret.
   - `beforeinput`: with a collapsed selection, `deleteContentBackward` when the character before
     the caret is `٬` moves the caret one place left first, and `deleteContentForward` when the
     character after it is `٬` moves it one place right — so Backspace/Delete beside a separator
     removes the digit next to it instead of a separator that would immediately reappear.
   - An optional boolean input `appRialAmount` (empty attribute = on) lets the terms dialog turn it
     off while the row's «نوع مبلغ» is «درصد». When it turns **on** the directive reformats the
     current text once (same path, dispatching `input`), so a value carried over from «درصد» is
     grouped.
4. **Opening values are formatted in the model, not by the directive:** the dialogs build their
   initial strings with `formatPersianNumber(amount)` instead of `String(amount)` /
   `toPersianDigits(String(amount))`:
   - `AccountAmountDialog` model `amount` (was `String(this.data.initialAmount)`, Latin);
   - `conversion-form.ts` `amountText` (used for firm amounts and shrinks, also on the stale
     restart);
   - `settlement-form.ts` `toTermRow` `amount` when `amountKind === 'fixed'` (percentages and
     `dueDays` keep `toPersianDigits`).
   `AccountSettleDialog` rows open blank — nothing to do.
5. **Parsing untouched:** `parseRialAmount`, `rialAmountError` and `wholeNumber` already read the
   grouped Persian text; the sums (`جمع (ریال)`, `جمع تعهد قطعی`, live «مبلغ پس از کاهش») already
   go through them.
6. **No Gherkin, no backend, no API change.** Unit specs cover the function, the directive, and
   each dialog's opening value and typed value; the finance acceptance areas are re-run because the
   suite types into and reads these fields.

## Decided by the technical person

None.

## What's left to the builder

- Exact names of private helpers and spec files, within the structure above.
- Whether the directive's "dispatched by me" guard is a flag or a check of the event's
  `isTrusted`; either is fine if a spec proves no loop and a single model write per keystroke's
  final text.
- Checking the caret behaviour in a real Chrome at phone width (jsdom has no real caret model) and
  noting the result in the final report.
