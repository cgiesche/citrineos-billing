# Findings: how the web UI can become clearer and cope with more data

How comparable back offices and the large design systems handle saving, tables, pagination and editing, compared with our own web UI as of commit `74f8d21`, and what follows for each page. Our constraints are [spec section 14](../spec.md#14-web-ui) and the ADRs in [`docs/adr`](../adr). Vocabulary is that of [`CONTEXT.md`](../../CONTEXT.md).

Only vendors' own documentation, official design systems, official library documentation and our code were used. Statements without a source link that go beyond our code are marked *(inference)*. The products were judged from their documentation, not by using them. Our own pages were judged from the code, not from screenshots or tests with Users.

## 1. Summary

**All four complaints hold up in the code, and most of them have one cause: pages show their edit forms permanently, inside the same card as the data.** The main recommendations:

1. **A page shows data. Editing is started by a button, and only one edit is open at a time.** This removes almost all competing "Save" buttons.
2. **Settings becomes six sub-pages**, each with one topic.
3. **One table component with its own frame**: title, count, search and filters, action button, rows, pagination. No form sits in the same container.
4. **Pagination on the server with page numbers** (`LIMIT`/`OFFSET`), 25 rows by default, with page, search and filters in the URL. No infinite scroll.
5. **The Customer page becomes a read view**, and an Assignment gets its own page. That page replaces today's Cost Basis dialog, which holds two tables and three forms.
6. **No select saves on change** where it affects billing. Deleting asks for confirmation.

No new dependency is required for any of this.

**One conflict with the spec needs a decision first.** [Section 1](../spec.md#1-purpose-and-scope) sets the scale at "tens of Customers"; the wish for larger data volumes goes beyond that. Transactions and documents grow without limit even with few Customers, so paginating those two is justified either way *(inference)*. For Transactions, pagination is also the hardest part, see [section 5.5](#55-pagination).

## 2. The current UI

Paths are relative to `src/web` unless they start with `src/server`.

### 2.1 The complaints, checked

**(a) Several "Save" buttons on one page: confirmed.**

- `pages/Settings.tsx:56-94` stacks ten blocks on one page. Five buttons carry the same label "Save": company data (`:103`), two number ranges (`:423`), email (`components/EmailSettings.tsx:127`), retention horizon (`components/Retention.tsx:74`). Added to these are "Set Tax Regime" (`components/TaxSettings.tsx:130`) and an open Override form for every Reference Value (`TaxSettings.tsx:403`).
- The company data form spans four cards with its only button under the fourth (`Settings.tsx:267`). The first three cards look as if they cannot be saved.
- The logo right below is saved as soon as a file is chosen (`Settings.tsx:308-315`). One page therefore mixes two ways of saving.
- The Customer page always shows "Save" and "Assign Authorization" (`pages/CustomerDetail.tsx:56`, `:413`). The Tariff page shows "Save", the Price Version button and "Make default", all in the primary style (`pages/TariffDetail.tsx:163`, `:322`, `:69-122`).
- The Cost Basis dialog has three forms with three submit buttons and two tables (`components/CostBasis.tsx:274-481`).

**(b) Tables blur into the rest: confirmed.**

- `components/DataTable.tsx:21-40` renders a bare table: no frame, no background, no title, no row hover, a small grey header.
- `components/Card.tsx:16` is the only container and looks the same for a form, a table, an export or a deletion.
- In the Assignments card the table, warnings and the add form follow each other without a boundary (`CustomerDetail.tsx:194-440`). "Change period" in a row fills that form further down (`:186-191`), so the click has its effect somewhere else.
- Settings shows dated values as a list with its own look (`TaxSettings.tsx:68-94`, `:258-323`), not as a table.

**(c) No pagination: confirmed, on the server as well.** See [2.3](#23-lists-and-data-volume).

**(d) Actions and display are mixed: confirmed for master data, not everywhere.**

- The Customer, the Label of an Authorization and the name of a Tariff exist only as open edit forms (`CustomerDetail.tsx:48-62`, `pages/AuthorizationDetail.tsx:50-116`, `TariffDetail.tsx:56-65`). There is no read view.
- The lists of Customers and Tariffs carry the complete create form under the table (`pages/Customers.tsx:282-289`, `pages/Tariffs.tsx:65-107`). The longer the list, the harder it is to find.
- **Already good, and the model for the rest:** the Invoice page with its read-only key/value block (`pages/InvoiceDetail.tsx:84-131`), the dialogs of the Unassigned list (`components/UnassignedList.tsx`), and the filter tabs in the URL on Documents (`pages/Documents.tsx:19-21`).

### 2.2 Further problems

| Problem | Where |
| --- | --- |
| Choosing a Tariff in the Assignments table saves at once, although it re-prices Drafts | `CustomerDetail.tsx:222-239` |
| The Metering Statement also saves on change, although it is a legal statement by the Operator | `pages/Stations.tsx:49-66` |
| Deleting without confirmation: Assignment, Exemption, Tariff, Price Version, Draft, Cost Basis entries, Override | `CustomerDetail.tsx:270-281`, `AuthorizationDetail.tsx:183-194`, `TariffDetail.tsx:95-103`, `:241-251`, `components/DraftPane.tsx:172-178`, `CostBasis.tsx:301-312`, `TaxSettings.tsx:307-318` |
| Up to four equal buttons per Assignment row, under an empty column header | `CustomerDetail.tsx:241-283`, `:203` |
| A list that failed to load looks like an empty list; "loading" and "empty" share one grey line | `DataTable.tsx:19` |
| Numbers are right-aligned, but without equal-width digits | only `pages/Overview.tsx:37` uses `tabular-nums` |
| Search and filters are lost on reload or "back" | `Customers.tsx:213-215`, `pages/Transactions.tsx:48-51` |
| No way back from a detail page except the sidebar; no warning when leaving a changed form | `layout/Shell.tsx`; no match for `useBlocker` or `beforeunload` |
| All Customers or all Authorizations in a plain select | `UnassignedList.tsx:266-278`, `CustomerDetail.tsx:346-360` |

### 2.3 Lists and data volume

**No list procedure has a limit, an offset or a sort input.** The only caps are five recent documents on the Overview and 1,000 documents for "Send all".

| Procedure | What it loads | Consequence |
| --- | --- | --- |
| `transactions.list`, `transactions.unassigned` (`src/server/api/transactions.ts:90-158`) | Every Transaction plus all Assignments, Exemptions, Tariffs, Cost Bases and lines; the condition is derived in code (`src/server/billing/transaction-views.ts:83-254`) | The condition filter cannot simply become a `WHERE` |
| Documents list and Overview (`src/server/documents/documents.ts:107-150`) | All Invoices and Charging Receipts, merged and sorted in code; Draft content is recalculated | Needs a `UNION` or a shared query before it can be paginated |
| Drafts (`src/server/api/invoicing-run.ts:91-132`) | All documents, then only the Drafts are kept | Can be filtered in SQL |
| Customers (`src/server/api/customers.ts:224-250`) | All that match the search | Easy to paginate |
| Authorizations (`src/server/api/authorizations.ts:17-59`) | All, without search and without `ORDER BY` | Easy, but the order must be defined first |
| Stations, Tariffs, Users, Purge list | All | Small sets, except possibly the Purge list |

Two things multiply the cost. After every successful change the UI invalidates **all** queries (`lib/api.ts:22-23`). And the full Transaction load also runs for each Customer page (`src/server/billing/customer-removal.ts:51`).

## 3. What comparable products do

| Topic | Documented behaviour | For us |
| --- | --- | --- |
| Invoice list | **Stripe**: tabs or chips as filters, "Edit columns", "Export"; a click opens the details page, whose actions depend on the status ([Stripe](https://docs.stripe.com/invoicing/dashboard/manage-invoices)). **Chargebee**: filters, sorting, chosen columns, export, bulk actions on selected rows ([Chargebee](https://www.chargebee.com/docs/billing/2.0/invoices-credit-notes-and-quotes/invoice-overview)) | Filters and export above the list, actions on the detail page |
| Editing a Customer | **Stripe**: the customer page shows data; editing starts with *Actions > Edit information* and ends with "Update customer" ([Stripe](https://docs.stripe.com/invoicing/customer)) | Read view plus "Edit" |
| Detail beside the list | **Lexware Office**: document list with a detail area on the right; a pencil opens editing ([Lexware](https://help.lexware.de/de-form/articles/548200-rechnungen-und-entwurfe-in-lexware-office-loschen)) | Confirms our Drafts pane |
| Working through a pile | **sevDesk**: for selected incoming receipts, "Fertigstellen und weiter" completes one and opens the next ([sevDesk](https://hilfe.sevdesk.de/de/articles/9172852-belege-im-stapel-bearbeiten)) | After Issue, open the next Draft |
| Pagination | **Lexware Office**: contacts with 50 or 100 per page; archived ones behind a filter ([Lexware](https://help.lexware.de/de-form/articles/765577-wie-archiviere-reaktiviere-oder-losche-ich-kontakte-im-kontaktmanager)) | Pages, not endless scrolling |
| Settings | **Stripe**: three categories, Personal, Account and Product ([Stripe](https://docs.stripe.com/dashboard/basics)). **Lexware Office**: "Allgemeine Einstellungen" is one entry of a settings menu ([Lexware](https://help.lexware.de/de-form/articles/786908-die-richtigen-angaben-in-den-allgemeinen-einstellungen-wahlen)) | Sub-pages by topic |
| Charge keys (our Authorizations) | **Monta**: a "Charge keys" section in the account with an "Add charge key" button, plus a global list with search, filters and bulk edit; a click on a key opens it for editing ([Monta](https://monta.com/help/en_US/monta-hub-payments-transactions-wallets-transactions/add-edit-assign-charge-key)). **Electric Miles**: a table of ID tags with an "Assigned To" column and separate create and edit pages ([list](https://electricmiles.zohodesk.eu/portal/en/kb/articles/where-can-i-view-and-manage-existing-id-tags), [create](https://electricmiles.zohodesk.eu/portal/en/kb/articles/how-do-i-create-a-new-id-tag), [edit](https://electricmiles.zohodesk.eu/portal/en/kb/articles/how-do-i-edit-an-existing-id-tag)) | Table plus button; editing elsewhere |

**The common pattern is list, then detail page, then an explicitly started edit.** This matches the "sidebar entry, table, detail page" of [spec section 14.2](../spec.md#142-screens-not-prototyped).

**None of the opened pages describes assignments with periods like ours.** In Monta and Electric Miles the assignee is a property of the key. Our Assignment carries a period, a Billing Mode and a Tariff or Cost Basis, so a page of its own is our conclusion, not a copied pattern *(inference)*.

## 4. What the design systems say

### 4.1 Where they agree

- **One save button per page.** "There should only be one save button on a page"; several cause confusion about which one saves what. Explicit and automatic saving should not be mixed on a page with several forms, and a select should save explicitly ([Primer, Saving](https://primer.style/product/ui-patterns/saving/)).
- **One edit at a time**, with a visible cancel, and with a preview of what else the edit affects ([Primer, Edit](https://primer.style/product/scenario-patterns/edit/)). PatternFly describes the same for sections: read-only, then an edit link, then Save or Cancel back to read-only ([PatternFly, Inline edit](https://www.patternfly.org/components/inline-edit/design-guidelines/)).
- **Dialogs are for short tasks.** No dialog opened from a dialog ([Carbon, Dialogs](https://www.carbondesignsystem.com/building-blocks/core/patterns/dialogs)), and no complex interactions or large tables in one ([Atlassian, Modal](https://atlassian.design/components/modal-dialog/usage)).
- **Repeated data belongs in a table, not a card** ([PatternFly, Card](https://www.patternfly.org/components/card/design-guidelines/)). A single record belongs in a key/value list with a change action ([GOV.UK, Summary list](https://design-system.service.gov.uk/components/summary-list/)).
- **Tables need a visible boundary.** Carbon advises a different background so that components do not blend into each other, and advises against squeezing tables into small containers ([Carbon, Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines)). Numbers are right-aligned ([GOV.UK, Table](https://design-system.service.gov.uk/components/table/)) with equal-width digits ([Primer, DataTable](https://primer.style/product/components/data-table/guidelines/)).
- **One primary button per page or area** ([Atlassian, Button](https://atlassian.design/components/button/usage)).
- **Friction grows with the damage.** Nothing for reversible actions, a dialog for a single resource, typing the name for wide or irreversible deletion ([Primer, Delete](https://primer.style/product/scenario-patterns/delete/); similar in [Carbon, Common actions](https://www.carbondesignsystem.com/building-blocks/core/patterns/common-actions)).
- **Filters belong in the URL**, and "no match" must name the active filters and offer a reset ([Primer, Filter](https://primer.style/product/scenario-patterns/filter/)).

### 4.2 Where they disagree, and what fits us

| Question | Positions | Our choice |
| --- | --- | --- |
| When is "Save" visible? | Shopify: a bar that appears only with unsaved changes ([Save Bar](https://shopify.dev/docs/api/app-home/latest/apis/user-interface-and-interactions/save-bar-api)). Primer: do not hide or disable it ([Saving](https://primer.style/product/ui-patterns/saving/)) | Normal Save and Cancel at the end of the one open form. With explicit edit mode the bar adds nothing |
| Drawer or dialog? | Atlassian plans to deprecate its drawer in favour of the modal ([Drawer](https://atlassian.design/components/drawer/usage)). PatternFly recommends drawers for list and detail ([Drawer](https://www.patternfly.org/components/drawer/design-guidelines/)) | No drawer: dialog for short edits, page for the rest. Fewer patterns to learn |
| Where does pagination go? | Carbon: only below the table ([Pagination](https://www.carbondesignsystem.com/building-blocks/core/components/pagination/guidelines)). PatternFly: above and below ([Pagination](https://www.patternfly.org/components/pagination/design-guidelines/)) | Below; the total count goes in the table header |
| Row actions | Carbon: fewer than three as inline icons, otherwise a menu ([Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines)). PatternFly: a menu in the last column ([Table](https://www.patternfly.org/components/table/design-guidelines/)) | At most one text button, everything else in a `⋯` menu in the last column |

**On infinite scroll** GOV.UK is explicit: avoid it, because it causes problems for keyboard users ([Pagination](https://design-system.service.gov.uk/components/pagination/)). In a billing back office people also need to return to a known place in a list *(inference)*. Carbon adds that pagination should not be used superfluously, which is why small sets stay without it.

## 5. General rules

### 5.1 Saving

1. One open form per page, with **Save** and **Cancel** at its end.
2. Nothing saves on change if it affects billing or is a legal statement: Tariff of an Assignment, Metering Statement.
3. The button names the thing where "Save" would be ambiguous, for example "Save company data".
4. The dialog says what else the change affects. The warnings of [spec section 14.3](../spec.md#143-warnings-the-ui-gives) all stay; they move into the dialog or edit view that triggers them.
5. Leaving a changed full-page form asks first. See the router note in [5.7](#57-implementation-in-our-stack).

### 5.2 Reading and editing

| Case | Pattern |
| --- | --- |
| Up to about six fields, one record | Dialog |
| Long form (Customer, company data) | The section or page switches to edit mode |
| Something with its own tables (Assignment, Tariff) | Its own page |
| Issued document | Never editable. Actions only: send, mark paid, cancel or withdraw ([ADR 0004](../adr/0004-cancel-and-reissue-is-the-only-correction.md), [ADR 0006](../adr/0006-charging-receipts-are-withdrawn-not-cancelled.md)) |

The six-field limit is our rule of thumb, not from a source.

### 5.3 Page structure and actions

- Every page starts with the same header: back link, title, state, one primary action, `⋯` for rare actions.
- Destructive and rare actions move from their own cards into the `⋯` menu.
- Every deletion is confirmed in a dialog whose red button names the action ("Delete Assignment").
- **Separation comes from frames, background steps and spacing, not from colour.** The spec demands a neutral palette where colour only carries meaning, so an accent colour for decoration would contradict it.

### 5.4 Tables

```text
Assignments (12)                               [ Assign Authorization ]
[ Search…            ]  [ State: current v ]
+---------------------------------------------------------------------+
| AUTHORIZATION   PERIOD              BILLING MODE   TARIFF           |  tinted header
|---------------------------------------------------------------------|
| Row, with hover                                                  ⋯  |
|---------------------------------------------------------------------|
| 1-25 of 112          Rows: 25 v                  < Back    Next >   |
+---------------------------------------------------------------------+
```

- The frame belongs to the table component. A table never sits inside a padded card, and a form never inside a table's frame.
- Four distinct states: loading (skeleton rows), empty (sentence plus action), no match (active filters plus "Reset"), failed (message plus "Try again").
- Amounts, kWh and counts are right-aligned with `tabular-nums`.
- On a phone the rows stay stacked, as the spec requires.

### 5.5 Pagination

**Recommendation: `LIMIT`/`OFFSET` with a total count.**

| | Offset | Keyset (cursor) |
| --- | --- | --- |
| Jump to a page, show a total | Yes | No jump to a page |
| Cost on late pages | Skipped rows are still computed ([PostgreSQL](https://www.postgresql.org/docs/current/queries-limit.html)) | Stays efficient |
| Rows added meanwhile | Entries can shift | Consistent |
| Effort | Simple ([Drizzle](https://orm.drizzle.team/docs/guides/limit-offset-pagination)) | Higher, needs a unique cursor ([Drizzle](https://orm.drizzle.team/docs/guides/cursor-based-pagination)) |

At our scale the cost of late pages is unlikely to matter *(inference, not measured)*. Rules:

- Input `{ page, pageSize, search, filters }`, output `{ rows, total }`. Page sizes 25, 50, 100. Primer suggests 20 as a start ([DataTable](https://primer.style/product/components/data-table/guidelines/)); 25 is our choice.
- Every order ends with a unique column, otherwise pages are not stable ([PostgreSQL](https://www.postgresql.org/docs/current/queries-limit.html)). For Transactions this is `startedAt desc, citrineosId desc`, today's order.
- That order needs its own index; the existing one starts with `authorizationId` (`src/server/db/schema.ts:174`). An index matching the order serves `ORDER BY` with `LIMIT` directly ([PostgreSQL](https://www.postgresql.org/docs/current/indexes-ordering.html)).
- If the server paginates, it must also filter and sort ([TanStack Table](https://tanstack.com/table/latest/docs/guide/client-side-vs-server-side)).
- Changing a filter returns to page 1.
- Not paginated: Tariffs, Price Versions, Users, Assignments of one Customer, and Stations while there are few.

**Transactions need a decision.** Their condition is calculated, not stored. Three ways:

| Option | Gain | Price |
| --- | --- | --- |
| A. Calculate everything, return one page | Less transfer and rendering, small change | The server still loads everything |
| **B. Filter by period, Customer and Authorization in SQL, calculate the condition for that subset** | The load is limited by the period | The list always has a period; Unassigned and Held Transactions outside it need a visible count |
| C. Store the condition or express it in SQL | Full pagination and filtering | The rules exist twice or need upkeep on every change |

We recommend B, with a default period of twelve months. The Unassigned list and the Overview must still cover all periods, otherwise old Unassigned Transactions disappear from view.

### 5.6 Order of columns and content

- One fact per column; explanations go to a detail view or a second line. The Transactions table has ten columns today (`pages/Transactions.tsx:120-131`), the lines table in the Drafts pane eleven to twelve (`DraftPane.tsx:205-273`).
- The identifying column comes first and links to the detail page.

### 5.7 Implementation in our stack

| Need | Solution | New dependency |
| --- | --- | --- |
| Table, dialog, confirmation, menu, tabs, breadcrumb, skeleton, badge | shadcn/ui components copied into `components/ui` ([list](https://ui.shadcn.com/docs/components)). `radix-ui`, already installed, contains the dialog, alert dialog, menu and tabs parts | None |
| Pagination | Previous and next plus a rows-per-page selector, which shadcn names as the variant for data tables ([Pagination](https://ui.shadcn.com/docs/components/base/pagination)) | None |
| List state in the URL | `useSearchParams` ([React Router](https://reactrouter.com/api/hooks/useSearchParams)) in one shared hook | None |
| No flicker between pages | `keepPreviousData` ([TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries)) | None |
| Paged queries | Plain input to `queryOptions` ([tRPC](https://trpc.io/docs/client/tanstack-react-query/usage)) | None |
| Sorting, row selection, column choice | shadcn's data table guide builds on TanStack Table ([guide](https://ui.shadcn.com/docs/components/radix/data-table)) | `@tanstack/react-table`, only once we need this |
| Searchable choice of Customer or Authorization | shadcn Combobox ([docs](https://ui.shadcn.com/docs/components/radix/combobox)) | Probably Base UI, to be checked at installation; alternatively a small search field of our own |
| Warning on leaving a form | `useBlocker` does not cover reloads or leaving the site ([React Router](https://reactrouter.com/api/hooks/useBlocker)); those need `beforeunload` | None, but it needs a data router. We use `<BrowserRouter>` (`App.tsx:37`), so the router setup changes |

## 6. Recommendations per page

### Customer

Today: open master data form, Assignments with form, Invoices, Charging Receipts, export and removal, one below the other.

```text
< Customers
Erika Muster                                          [ Edit ]  [ ⋯ ]
Customer Number 10023 · Private                         Export data
                                                        Archive / Delete
MASTER DATA
  Address      Musterweg 1, 12345 Musterstadt
  Email        erika@example.org
  Language     German

Assignments (3)                              [ Assign Authorization ]
+-------------------------------------------------------------------+
| AUTHORIZATION     PERIOD              BILLING MODE   PRICE        |
| Card blue         1 Jan 2026 - open   Invoiced       Standard  ⋯  |
|   04A2…9F                                                         |
| Company car       1 Mar 2026 - open   Receipt-only   Flat rate ⋯  |
| Old card          2025 (ended)        Invoiced       Standard  ⋯  |  greyed
+-------------------------------------------------------------------+

Documents (48)                                  [ All documents -> ]
+-------------------------------------------------------------------+
| NUMBER    KIND       PERIOD       STATE        AMOUNT             |
| … the latest 10                                                   |
+-------------------------------------------------------------------+
```

- "Edit" switches the master data to edit mode with Save and Cancel; meanwhile no other edit can be started.
- "Assign Authorization" opens a dialog. A click on a row opens the **Assignment page** `/customers/:id/assignments/:assignmentId`: period, Tariff or Cost Basis, household prices, vehicle reference and employer as separate sections, each changed through a small dialog. This replaces the Cost Basis dialog.
- Changing the Tariff becomes a dialog that states the effect: only Transactions on no issued Invoice are re-priced.
- One documents table instead of two cards. "All documents" opens Documents filtered by this Customer.
- This keeps the three parts that [spec section 14.1](../spec.md#141-prototyped-screens) prescribes: master data card, Assignments as a table, documents.

### Settings

```text
Settings
+------------------+  Company
| Company          |  MASTER DATA                              [ Edit ]
| Tax              |    Name       Muster Ladestrom GmbH
| Numbering        |    Address    …
| Email            |  BANK AND PAYMENT
| Retention        |    IBAN       …     Payment term   14 days
| Users            |  DOCUMENT FOOTER
+------------------+    …
                      LOGO                       [ Replace ] [ Remove ]
```

| Sub-page | Content |
| --- | --- |
| Company | Master data, bank, payment and footer as one form with one "Save company data"; the logo separately, with confirmation before removal |
| Tax | Current Tax Regime with "Change" (dialog with date); Reference Values as one table with value, valid from and source (shipped or Override); "Create Override" as a dialog |
| Numbering | Both number ranges as a table with the next number; "Edit" opens a dialog |
| Email | Settings with "Edit"; "Send test email" separate |
| Retention | Retention horizon; Purge list as a table with selection |
| Users | Read-only table |

On a phone the sub-navigation becomes a list of links. The spec names the contents of Settings but not their arrangement, and calls their placement an assembly choice ([section 21](../spec.md#21-choices-made-during-assembly)), so this does not conflict.

### Other pages

| Page | Target |
| --- | --- |
| **Customers** | Search, "Archived" filter and pagination in the table; "New Customer" as the primary action, leading to its own page `/customers/new` |
| **Authorizations** | Search and filter (assigned, exempt, neither), pagination. Detail: read view, "Edit Label" as a dialog with the "reset to CitrineOS name" action, one table of Assignments and Exemptions, "Add Exemption" as a dialog |
| **Tariffs** | "New Tariff" as a dialog. Detail: rename, make default, archive and delete in the header menu; Price Versions as a table with "Add Price Version" as the only primary action |
| **Stations** | Still a read-only list; "Change" per row opens a dialog for the Metering Statement, showing who set it and when. Filter "not stated" |
| **Transactions** | Filters for period, condition, Customer and Station in the URL; about seven columns, the explanation in an expandable row; dismiss, restore and release in the row menu |
| **Invoicing run** | Keep the list with the pane beside it. Order the page as period, pre-check, review, send. "Issue all" moves from below the list to its header and is confirmed in a dialog with count and total. After Issue the next Draft opens. Creating Drafts for a single Customer becomes a secondary button |
| **Documents** | Keep the tabs; add search by number or Customer, a period filter and pagination; the Bookkeeping Export becomes a button in the header |
| **Invoice, Charging Receipt** | Keep the read view. Actions by state in the header: Draft shows Issue, issued shows Send, then "Mark paid" as a dialog. Cancel and Withdraw in the menu, still with a mandatory reason |
| **Overview** | Tiles and lists stay as the spec describes. The Unassigned list shows the first ten groups and links to the rest |

## 7. Order of work

| Step | Content | Why here |
| --- | --- | --- |
| 1 | Shared parts: page header, table frame with its four states, key/value list, confirmation dialog, row menu | Everything else uses them. Improves complaint (b) on all pages at once |
| 2 | Safety: confirm every deletion; no saving on change for Tariff and Metering Statement | Small, and prevents real billing mistakes |
| 3 | Split Settings | Resolves the clearest case of complaint (a); no server change |
| 4 | Customer page and Assignment page | Largest gain for daily work, largest single change |
| 5 | Authorization, Tariff and Station pages | Same pattern, quick after step 4 |
| 6 | Pagination contract, URL hook and pager; first Customers and Authorizations, then Documents | Simple cases first; Documents needs a combined query |
| 7 | Transactions, including the index | Needs the decision from [5.5](#55-pagination) |
| 8 | Invoicing run and document headers | Works today; benefits from all earlier parts |

If large volumes already hurt, steps 6 and 7 can move ahead of step 3; they depend only on step 1. The end-to-end tests in `test/e2e` operate many of these forms directly and must change along with steps 3 to 8.

## 8. Open decisions and gaps

### Decided on 2026-12-23

- **Scale (1):** "tens of Customers" stays the expected case but is no limit; the UI must also carry far larger volumes. Spec section 1 is amended.
- **Transactions (2):** option B, with a default period of twelve months.
- **Assignment (3):** its own page.
- **Look (7):** the palette may change: modern, supporting how the UI is used, not colourful, and with stronger contrast than today. Spec section 14 is amended; this replaces the statements above that assume a neutral palette.
- **Layout:** variant D of the clickable prototype on branch `prototype/professional-ui`, in the petrol palette with the dark sidebar. The Customer page has key figures and tabs (Assignments, documents, Transactions, master data); Settings has its six sub-pages in a menu on the left. Where this differs from the wireframes in section 6, the prototype wins.
- **Issuing a selection (4):** not now.
- **Purge (5):** asks for a typed word.
- **Leave warning (6):** after the Customer page.

### The questions as they were put

1. **Scale.** How many Customers, Authorizations and Transactions per year should the UI handle? If more than "tens of Customers", spec section 1 must be amended.
2. **Transactions.** Option A, B or C from [5.5](#55-pagination)? Recommended: B.
3. **Assignment.** Its own page (recommended) or still a dialog?
4. **Issuing a selection.** The spec knows only single Issue and "Issue all" ([section 7.2](../spec.md#72-review-and-issue)) and rules out batch machinery. Checkboxes for a selection of Drafts would extend it. Recommended: not now.
5. **Purge.** Should it require typing a word? It cannot be undone, which speaks for it.
6. **Leave warning.** Is it worth changing the router setup? Recommended: only after step 4.
7. **Look.** Does the neutral palette stay? This proposal assumes so; an accent colour would need a spec change.

### Gaps in the research

- **Not opened:** SAP Fiori guidelines and Virta's help centre (both refused with HTTP 403). A Stripe support page on business details had no readable content. None of them is used here.
- **No public UI documentation found:** AMPECO's back office (only a marketing page) and Xero. For sevDesk only the batch editing of incoming receipts was found, not of invoices.
- **Not measured:** response times and data volumes of the live instance. Statements on performance follow from reading the code.
- **Not tested:** the proposed layouts. A quick clickable prototype of the Customer page and Settings before step 3 would be cheap insurance.
