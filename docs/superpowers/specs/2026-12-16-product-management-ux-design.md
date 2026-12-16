# Product management UI/UX (issue #151)

`/products` becomes a place to browse, search, define and inspect products: a folder tree beside a
product list, and a page of its own for each product with its specifications, MIs and standard BOMs.

The issue carried no approved Gherkin. The scenarios were written in the implementation session, from
the issue's acceptance list: `acceptance-tests/specs/bom-registration/browsing-products.feature` (new,
all UI-voiced). Two approved files change wording only: in `registring-product.feature` a product is
clicked in the list, not the tree; in `product-tree.feature` the search is the page's, and the folders
of a match are its path.

## Scope: frontend and acceptance tests only

Every fact the page needs is already in four reads: `GET /products` (names, codes, family,
attributes, folder), `GET /product-folders`, `GET /manufacturing-instructions` (composition in order,
`standardBomCount`, `currentStandardBomId`; `?productId=`), `GET /standard-boms`
(`?manufacturingInstructionId=`; `isCurrent`, `active`, weights). All are complete lists, so search,
filters, sorting and paging run in the browser, as `/orders` does. No endpoint, rule, role or stored
record changes. If the catalog grows past a few thousand products, the list read is what to page first.

## Decisions

- **Two routes.** `/products` (tree + list) and `/products/:id` (the product's page, `within`
  `products` in `navigation.ts`, same roles). The details dialog is removed. A page rather than a
  dialog: it has a URL, and MI and standard-BOM forms open over it one deep, not nested.
- **State survives the round trip** in a root-provided store: selected branch, open folders, tree
  shown or hidden, search, scope, filters, sort, page and scroll position. In memory, dropped when the
  session's token changes; not in the URL, storage or the server. Every active restriction is visible
  on the page, so a kept one is never a surprise. Both the back link and the browser's back keep it.
- **The tree holds folders only**, each with the number of products under it at any depth, above them
  «تمام محصولات» (the root: every product, unclassified ones included) and below them «محصولات
  طبقه‌بندی‌نشده» with its count. Choosing one narrows the list. A folder's code and the System
  Admin's «ویرایش کد» stay.
- **Paths are joined with « › »**, as in the Gherkin, not the issue's example «/»: values hold a
  slash themselves (U/UTP) and «/» joins codes.
- **Search** matches full name, full code or the code of any of the product's MIs. Inside a branch it
  looks in that branch, unless «محدوده جستجو» is set to «تمام محصولات»; scope bears on the search and
  the filters, never on an unfiltered list.
- **Filters**: family, each attribute (by id, whatever its level or family) and having an MI.
  Several values of one filter are alternatives, different filters add up. Options are the values
  products really have. They unfold in the page, not in dialogs; each chosen value is a chip.
- **Sorting** by name, full code or number of MIs; codes in tree order (`TMP-` last). 25 a page.
- **The product's page** has three tabs. MIs and standard BOMs open in place (expansion panels), so
  reading never opens a dialog. Writing uses the existing dialogs with the product or the MI fixed.
- **The form** stays a dialog and gains: the branch's family and values chosen beforehand, the path
  shown beside the name before saving, and a message under an attribute whose value the new branch no
  longer allows, naming the dropped value.
- **After registering**, the new product's folder is selected, search and filters are lifted and its
  row is marked; after an edit its row is marked. The MI offer (approved Gherkin) stays.

## Checklist answers

- Pinned screens: only the two files above pin this page. No export shows it.
- Refusals: no new problem type. Existing ones keep their places (form alert, confirmation alert).
- Implicit preconditions: the feature's background registers four products; counts include them.
- Removed test door: the details dialog's page object moves to the product's page.
- Audit: no new record type or action.

## Risks

Two wide panes on a laptop (the tree can be hidden; below the two-pane width it stacks and starts
hidden); long names (they wrap, never truncate); the 1 MB initial bundle (both pages stay lazy).
Migration of unclassified products is out of scope: they are shown and opened, with no new action.
