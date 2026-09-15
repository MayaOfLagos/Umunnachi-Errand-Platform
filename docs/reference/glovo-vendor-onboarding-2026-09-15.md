# How a vendor gets onto Glovo (and Chowdeck), read 2026-09-15

Companion to `glovo-lagos-tour-2026-09-15.md`, which is the customer side.
This one is the partner side: how a restaurant or shop registers, what it is
asked for, what is (and is not) verified, what it pays, which tools it is
handed, and how it runs orders day to day.

Two sources, read in full:

1. **Techpoint Africa's investigation** (published 7 May 2026): the reporters
   impersonated a real Lagos restaurant on both Glovo and Chowdeck, went live
   on both, and sold an order on each. Nine images; every one is described
   below. Read in the browser; the site blocks plain fetches.
2. **Glovo's partner site for Nigeria** (`sell.glovoapp.com/ng/en`): the
   "How-to guides for new Glovo partners", the GoDroid, Pelican and Manager
   Portal guides, Help & FAQs, Contact, and the whole product/pricing/tools
   copy, which the site's Vue bundle carries as one English string table
   (the product pages are empty shells on the server, so the bundle was the
   only way to read them). Fetched with curl and parsed.

Mechanisms and facts only. No Glovo, Chowdeck or Techpoint copy is reproduced
beyond UI labels (field names, button names, status names), which are facts
about the product. No imagery is copied; each image is described.

---

## Part 1 — The Techpoint investigation

### Why it was done

In December 2025 a Lagos food vendor posted a video showing several live
Glovo stores impersonating her business: she had never registered, and the
fake stores used photos lifted from her social media. Techpoint set out to
measure how hard it is to do that. Their target: a restaurant with at least
four prominent Lagos branches, easy to find on Google, and not yet on Glovo.

### Glovo — step 1, registration (about ten minutes)

Fields the reporters were asked for, in order:

1. **Business name** and **location**. The address form (image 2) is a
   "GlovoLocal" wizard page titled _Where is your store located?_ with a
   one-line explanation that customers and couriers use it to find the store.
   Fields: _Enter the name of your establishment or address_ (a search box
   that suggested the real restaurant's branches), then _Street address\*_,
   _Street number\*_, _City\*_, _Province\*_ (pre-filled "Lagos"), _Postcode\*_.
   Footer: _Go back_ · _See Progress_ · _Next_, with a thin progress bar
   along the top of the footer. A _Help_ button top-right. The reporters were
   allowed to ignore the suggested real branches and type a fake address.
2. **Tax ID** and **legal business name** (image 3): a page titled _Add your
   legal and tax details_, subtitle saying the tax and company information
   is used to verify the business. Two fields with (i) hints: _TAX ID\*_ and
   _Legal business name\*_, plus a hint box giving an example legal name in
   the "… Limited" form. The reporters typed random digits in the Nigerian
   TIN pattern (eight digits, hyphen, four digits). Nothing flagged it.
   Techpoint's inference: no cross-check against the NRS TIN portal or the
   CAC register, both public.
3. **Banking details**: a personal bank account was accepted for a company.
4. **Plan selection**: the last step picks a plan that sets the commission
   (25%), a monthly fee (₦850), a pickup fee (15%) and "a few other fees",
   some due at the start of the partnership and some during it.

Within ten minutes of the last step Glovo emailed congratulations with a
partner agreement to sign.

### Glovo — step 2, "verification" (a menu, then a chat)

- Image 4: a wizard page _Step 2 — Verify your business_. It says a few
  documents are needed to verify identity and business and that they will be
  reviewed. Under _What do we need from you_ there is exactly one bullet:
  _Menu_. This came **after** the agreement had been sent and signed.
- Image 5: the Manager Portal onboarding checklist, a left rail of steps:
  _Add your business_ (ticked) → _Verify your business_ (padlock) → _Create
  your Profile_ → _Opening Hours_ (ticked) → _Add a Menu_ (current) → _Open
  for business_ (padlock). Main pane: a category card _Main — 7 products_ and
  a product list, each row a square photo, name, one-line description, price
  in `NGN 15,000.00` format; a _+ Add a product_ button; footer _Back_ ·
  _Continue_; language toggle EN/BR top-right. Every photo was lifted from
  the impersonated restaurant's Instagram.
- After upload the portal said the profile was under review with an update
  in one to two days.
- Image 6: a WhatsApp thread with a Glovo representative the next day. The
  representative's five questions, and the answers that satisfied them:
  1. Do you have a physical store location? — yes.
  2. Do you have at least two support staff? — yes.
  3. Can your staff operate without your presence? — yes.
  4. What is your average number of orders per day or week? — about 12
     online/delivery orders a day.
  5. Do you sell via online platforms (Instagram, WhatsApp, cloud kitchen
     platforms)? — yes, WhatsApp.
- The representative then asked for, over chat: bank account details, TIN,
  CAC document, a valid email and phone, the menu list with images and
  descriptions, and a **one-time activation fee of ₦20,000**. An invoice was
  generated and paid. The CAC document supplied was a forgery built on the RC
  number of a differently-named company; it was accepted.
- A signed agreement came back by email; within a week Glovo shipped its
  device (image 7: a Sunmi-style handheld with a yellow Glovo cap, the
  GoDroid home screen showing _No active orders_, tiles _Update your menu_,
  _See new features_, _Visit our Help Center_); a few days later an
  onboarding training on running the store with the device; then the store
  appeared in the app and the reporters ordered from it and delivered.
- Techpoint's verdict: approved within 48 hours of document submission, no
  evidence of independent business verification or any KYB step before
  going live. Glovo declined to comment. Context given: Glovo has been in
  Nigeria since 2021, over 6,000 vendors, over ₦71bn revenue.

### Chowdeck — a little over an hour, live in ten minutes

- Step 1 asked for **business name**, **CAC registration number** and the
  **CAC document**. Chowdeck rejected the submission because the name did
  not match the name on the CAC record — an actual registry check.
- Image 8: the rejection. A full-width orange banner _Your business
  information has been rejected — Read more ›_ and a modal _SUBMIT YOUR
  BUSINESS INFORMATION_ explaining the mismatch and the consequence: the
  store may trade, but once **daily payouts reach ₦100,000** further
  settlements are held until verification completes. Two option rows with
  document icons — _Re-submit your document ›_ and _I have not registered
  my business ›_ — and footer buttons _Cancel_ · _Leave a message_.
- The rejected store was still allowed to continue. Step 2: submit and
  verify contact information (a personal email and phone were used), add
  account details, upload the menu (again Instagram photos). Ten minutes
  after finishing, a welcome email arrived and the store was publicly
  listed. A test order was placed, a rider came to the fake address, and an
  item went out.
- Image 9: Chowdeck's vendor _ORDERS_ dashboard with the rejection banner
  still across the top. Tabs: _All Orders · Pending · Preparing · Awaiting
  Pickup · On its way · Completed · Scheduled · On-Demand Delivery ·
  Refunded · Rejected_. Controls: search by order id, _Select Date_,
  _Locations (1)_, _Export orders_. Columns: Order ID (with copy icon),
  Customer, Time ("26 minutes ago"), Amount (₦3,400.00), type ("delivery").
  _Total: 1_, pager.
- Chowdeck's statement, paraphrased: the standard path is fully registered
  businesses, verified (business information and tax IDs) through
  third-party partners; in limited cases a legitimate small business still
  formalising gets **restricted access under tighter controls** — activity
  limits and extra monitoring — with full access on completing
  verification. It also cited automated checks, escalation paths and
  periodic reviews, and said it had handled isolated impersonation cases.
  Techpoint's point: the restricted tier is also the loophole.

### "The gap" — regulation

Fintech in Nigeria is forced into strict KYC/KYB (the 2024 ₦1bn CBN fines on
two large fintechs are cited); food delivery has no specific law and no
single regulator. The FCCPC has general digital-market consumer-protection
jurisdiction under the FCCPA 2019 but no food-delivery framework; NAFDAC's
hygiene rules cover food handlers, not the platforms listing them. Contrast:
India's FSSAI holds delivery companies accountable for what they deliver
(hygiene checklists, mandatory training for delivery partners, labelling of
ingredients/allergens/dates); China's SAMR fined the big platforms 3.6bn yuan
after ghost vendors with forged licences were uncovered. Techpoint's
recommendation: FCCPC and NAFDAC together.

Image 1 is the article's illustration (a masked rider on a motorbike holding
a bag); it carries no information.

---

## Part 2 — Glovo's partner site for Nigeria

### The site's map

- **Products**: _Delivery with Glovo_ (listed, Glovo delivers), _Self-delivery_
  (listed, you deliver, lower fees), _In-store pick-up_ (listed, customer
  collects, no delivery fee), and _Glovo On-Demand_ (Glovo couriers for orders
  from your own channel — website, phone, POS — priced per order by distance
  and city, no commission, no sign-up fee; immediate or scheduled up to a week
  ahead; the recipient needs no app; phone support for live orders, email for
  the rest).
- **Tools**: _Manage your Store_ (Manager Portal, Orders App, Glovo tablet),
  _Track your live orders and performance_, _Top Performers_; growth tools
  _Promotions_, _Ads_, _Menu Optimisation_; also _Integrations_ (one tablet
  for every delivery app and POS, via the Kitch acquisition), _Glovo Store_
  (supplies e-commerce), _Glovo Concepts_ (operate Glovo-owned brands).
- **Verticals** addressed on the nav: restaurants, retail stores, grocery
  stores, flower shops, NGOs and social services (_Glovo Access_, free
  logistics for non-profits after an eligibility check and a collaboration
  contract).
- **Resources**: Tutorials & Tips, News, Help & FAQs, Crisis Relief Support
  (incentive packages for partners hit by disaster or conflict, with an
  eligibility list: partner ≥3 months, brick-and-mortar, independently owned,
  open ≥6 months, ≤3 locations, ≤50 staff per location, ≤€10M revenue per
  location, apply within a month), Learning with VISA, Pricing, Contact.
- The home page recruits both other sides: _I am a courier_ and _Register
  your business_ sit in the header of the partner site, as they do on the
  customer site.

### The sign-up form (the very first touch)

Title _Start selling with Glovo_. Fields: Country · City · Establishment name
· First name · Last name · Email · Prefix + Phone · Type of establishment ·
Number of stores to sign up · an optional promotional code with _Apply_ ·
privacy-policy consent · an opt-in to WhatsApp updates. Button _Get started_;
links _Already a partner? Log in_ and _Want to be a courier? Register here_.

Establishment types: Restaurant (café, ice cream, juices…) · Pharmacy ·
Retail shop (bakery, gift, beauty, electronics, pet…) · Grocery store
(supermarket, sweets) · Flower shop.

Location is a **map pin**: "Select your restaurant or store location", click
the map, with an error if the pin lands in a different country from the one
chosen. Validation copy exists for every field, and for the promo code
(invalid / applied).

### What the FAQ promises about timing and money

- Live "usually within 5 working days" once all details and documents are in
  and the contract is signed. After confirming an order the store has "about
  15 minutes" until the courier arrives.
- A **fee** is a percentage of the order subtotal per order. It is said to
  cover marketing, courier costs, customer service for all three sides, and
  the platform. No subscription, cancellation, contract or hidden fees; extra
  products are opt-in; **an activation fee may apply in some countries**
  (Nigeria evidently being one: ₦20,000 above).
- Pricing blocks: three plans — **Basic** (keep costs low), **Plus** (get
  discovered), **Premium** (stand out, reach more new customers) — each "you
  pay:" a delivery fee plus an activation fee (the template shows 150€). Key
  benefits ladder: 15% pick-up fee · extended visibility radius · benefits for
  Prime members · access to create promotions · visibility boost · **no
  commission if fewer than 100 orders a month**, conditional on at most 5
  cancelled orders and being open at least 90% of business hours.
- Self-delivery block: lower marketplace fee, your own couriers, **you set
  your own delivery fee**; fees differ by city. Pick-up block: a pick-up fee,
  nobody pays delivery. Delivery-with-Glovo block: a delivery fee; real-time
  tracking; "add marketing programmes when you need them".
- Pick-up FAQ: prices must be the same for pick-up and delivery; complaints
  at the counter are handled by staff, refunds after leaving go through the
  app.
- Retail FAQ: to sign up you need company information including **bank
  account** and **company name**; inventory is managed by marking items out
  of stock so they cannot be ordered.

### The eight-step order loop ("How to work with Glovo")

1. Customer orders in the app.
2. Partner receives it in GoDroid (restaurants) or Pelican (groceries and
   retail).
3. Glovo's algorithm assigns the most suitable courier.
4. Partner prepares (restaurant) or collects/picks (shop) the order.
5. Courier arrives at the store.
6. Courier picks up.
7. Courier delivers to the customer's address.
8. Customer receives it.

### The three tools and how a new partner gets into them

- **Manager Portal** (web, the owner's tool): set up the store at the start,
  then run performance and growth. On store creation an email arrives with a
  _Create password_ button; the login is the email plus that password.
- **GoDroid** (Android, restaurants): on Glovo's Sunmi device it is already
  there and logged in; on any other Android, an email with a login and a
  temporary password, download from a link, set a new password. Needs 500 MB
  free; must be allowed calls and location on first run.
- **Pelican** (Android, groceries and retail): same credentials pattern, one
  login per _Store Address ID_, must be allowed to run in the background for
  order notifications.
- Non-Android partners are told to get the Sunmi device from support.

### Manager Portal — the sections

- _Monitor_: Dashboard (key metrics) · Performance (sales, operations,
  customer metrics) · Order History (filter by status, type, payment method,
  operational issues) · Reviews (ratings and reviews) · Top Performer.
- _Grow_: Advertising · Promotions.
- _Manage_: Glovo Store (supplies) · Menu (photos, descriptions, prices,
  categories, **packaging costs**, nutritional info, allergens, dietary tags)
  · Opening Times (including special schedules) · Knowledge Center ·
  Settings (contact details; **restrict staff access to sections or stores**).
- _Help_ (top-right): pick a category → suggested solutions and Knowledge
  Center articles → otherwise a form to support. Replies land in an **Inbox**
  inside Help; **no email notification**, so partners are told to check it.
  The Contact page promises a reply in the portal within 24 hours.

### Menu quality rules

- Photos triple the chance a product is ordered (their number); partners who
  added pictures saw orders rise 30% (their number).
- Deactivate unavailable products in Menu (restaurants) or Store Management
  (shops), on the portal or on the device app.
- Upload a good photo for every item; edit descriptions and prices.
- Hard rule: **a product cannot be added or edited without a photo**.
- Product customisation (options to add, change, remove parts) is a menu
  feature partners are urged to enable.
- A paid professional photography service exists (packs of 15–45 photos),
  bought through the Glovo Store; own photos are fine.

### Delivering an order well (the ten rules)

1. Device online, charged, loud, with receipt paper.
2. Open the store at the start of every shift.
3. In peak hours set _Set to busy (30 mins)_ or _Close for the day_ rather
   than let orders in you cannot serve.
4. Out of an item that was just ordered: call the customer, offer a
   substitute; if they agree, modify the order in the app; if they want to
   cancel, cancel in the app or via support.
5. Deactivate the unavailable product so it is not ordered again.
6. Check the ticket against the order line by line.
7. Seal the bag (staples or stickers).
8. Tap _Ready for Delivery_ (GoDroid) / _Ready for Pickup_ (Pelican) when it
   is actually ready.
9. Check the **order code** with the courier before handing over.
10. Confirm the courier has every bag; if something is forgotten after they
    leave, call support.

### GoDroid (restaurant device app) — mechanics

- **Opening**: a reminder 10 minutes before each scheduled opening hour.
  Change hours via the store icon → _Edit_. Temporary status: _Set to busy
  (30 mins)_ or _Close for the day_; already-accepted orders are not
  cancelled by either.
- **New order**: sound plus pop-up; the order sits in _New_; open it and tap
  _Accept Order_; on the Sunmi the receipt prints automatically. When
  prepared, open it in _Accepted_ and tap _Ready for delivery_.
- **Preparation time**: before a courier accepts and starts riding, the
  store can tap the estimated pickup time and add or remove minutes; the
  courier arrival time updates. Purpose: no courier waiting at the counter.
- **Modify an order** (_Modify_ top-right): pick the product → _Continue_ →
  a screen with the customer's name and phone, call them → then _Replace
  item_ (pick the agreed substitute), _Continue without replacement_ (order
  updates, re-print the ticket) or _Decline the order_. Replaced or trimmed
  orders go back to _Accepted_.
- **Deactivate products** (_Menu_ in the app, with search): status
  _Unavailable today_ or _Unavailable indefinitely_; the app **reminds** the
  store to re-check unavailable items. Adding products or changing prices is
  the portal's job, not the device's.
- **Decline an order** without calling support: three dots → _Decline_ →
  reason from exactly three: _Vendor closed_ · _Too busy_ · _Item
  unavailable_. Choosing _Item unavailable_ first pushes the store to call
  the customer and save the order with a substitute or a partial order.
- **Recent orders**: today's and yesterday's cancelled and completed orders,
  each showing customer info, products, total, cancellation reason, and a
  re-print. Older orders live in the portal's Order History.
- **Support from the device**: menu → Help Center → _Open support center_ →
  _Help with ongoing order_ or _App or Device issues_ → _Start chat_. A past
  order is redirected to a portal message. There is also a phone line whose
  number is shown only inside the Help Center.

### Pelican (grocery/retail picking app) — mechanics

- **Opening**: a reminder 15 minutes before opening with _Confirm_ or
  _Later_ (re-asks every 3 minutes until confirmed). Missed check-in: change
  status manually from the top-left store button.
- **Availability**: _Open_ → _Busy for 30 minutes_ (auto-reopens; can be
  ended early) or _Close for the day_ (must pick a reason; stays closed until
  the next scheduled opening). Assigned orders survive either.
- **Order flow**: _Incoming_ → **swipe right to assign it to yourself** (so a
  second staff member on another device can take other orders; an assignment
  can be released back) → _Start_ → the order shows every line as
  picked/ordered (0/12) → pick by **scanning the barcode** once per unit
  (quantity-one lines auto-pick) or by tapping the line and entering _Units_
  → _Checkout_ → review summary → _Ready for Pickup_ → the _Orders_ screen
  shows the courier's arrival time → _Picked Up_ once the courier has it.
  The courier may scan an order barcode from the order-details page.
- **Fixing a picked order**: partial fulfilment (picked 4 of 5, enter 4);
  _Item out of stock_ → _Call Customer_ → _Replace Item_ or, failing
  agreement, _Remove Item_ with a confirm; and **change the price of a line
  while picking** (weighed goods, price drift), which is the shop analogue of
  our errand receipt.
- **Products** tab: search by name or SKU, swipe to _Disable_; a lock icon
  reveals the disabled list to _Enable_ again.
- Support: a headset button at the top → _Help with ongoing order_ → chat.

### Top Performers programme

- No enrolment; every partner is scored monthly on the previous month and
  the status lasts the following month.
- Metrics and thresholds: ≥20 delivered orders; customer rating ≥90%
  (the percentage customers see); avoidable cancellations ≤ a set % (only the
  store's own, not Glovo's or the customer's); **avoidable courier waiting
  time** ≤ a set number of minutes (time past the estimated prep time; early
  arrivals do not count); wrong-or-missing-item reports ≤ a set % (fraudulent
  reports excluded).
- Rewards: a badge on the store, a customer-side search filter, carousels and
  widgets that feature Top Performers, and the credibility that follows.
- Today only food partners using Glovo's own fleet are eligible.

### Promotions, Ads, promo codes

- Promotion types a partner can self-serve in the portal: **percent discount
  on selected products**, **free delivery** store-wide, **flat delivery**
  (fixed fee), **2-for-1 on selected products**. Setup: pick stores, set a
  duration, pick the audience (**new customers or all**), set a budget; the
  campaign ends when the budget is spent or when the partner stops it;
  performance is reported in the same tab. Promoted stores are featured in
  the app's Promotions section and on their own store page.
- Ads: _Sponsored Search_ (top of relevant results) and _Sponsored Home Page
  Widget_; **pay per confirmed click**; audience is customers in the delivery
  area, ranked by relevance and bid; reports and pauses go through an account
  manager. Also **Promocodes** the partner can generate for its own customers
  and **Bubbles** (a fixed slot on the wall or in the category).

### Glovo Store and other services

- Glovo Store: an e-commerce for supplies (paper bags, greaseproof paper,
  eco packaging, cutlery, cleaning, cookware, uniforms, devices); partners
  get a welcome login after onboarding and a 20% packaging discount.
- Integrations: 3–5 business days to connect; different menus and prices per
  channel are allowed.
- Digital Solutions (a branded ordering website via Kitch) exists in Iberia
  and Italy only.

### Support model, summarised

| Need                         | Channel                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Live order or device problem | In-app chat (GoDroid/Pelican Help Center), or the phone line shown there                        |
| A past order                 | Message from the portal's Help section                                                          |
| Business question            | Portal Knowledge Center → _Get Support_ form → reply in the portal Inbox within 24 h (no email) |
| Onboarding                   | Email with credentials; a representative on WhatsApp; a training session                        |

---

## Part 3 — What this says for our vendor onboarding (candidates, not decisions)

Recorded here so the improvement workflow can weigh them against what we
already have; `docs/vendor-build/` and the vendor-pwa code are the other half
of the comparison.

1. **Do the KYB check Glovo skipped and Chowdeck half-did.** A CAC name-match
   on the RC/BN number, a TIN format check, and a human look at the document
   — before payouts, not before listing. Chowdeck's model (list now, hold
   settlements past a payout threshold until verified) is the useful shape
   for Umunnachi, where many stalls are unregistered sole traders; the
   loophole is the threshold with no monitoring behind it.
2. **A restricted tier for unverified stalls** with named limits: a payout
   cap or hold, a per-day order cap, no promotions, a visible "unverified"
   state in admin, and a periodic review. Full access flips on verification.
3. **The representative's five questions as a form**, not a chat: physical
   location, staff count, can staff run it without the owner, expected
   orders per day, existing channels. Cheap signal, and it tells ops what
   training the stall needs.
4. **Photo required on every product**, enforced at write time, with the
   "three times more likely to be ordered" argument shown to the vendor.
5. **A visible onboarding checklist** in the vendor PWA, in the portal's
   shape: business → verify → profile → opening hours → catalogue → open for
   business, with padlocks on the steps that ops must unlock.
6. **Store availability states**: open · busy for 30 minutes (auto-reopens)
   · closed for the day (with a reason) · scheduled hours, plus an opening
   reminder before each scheduled start, and "accepted orders survive a
   status change".
7. **Item-unavailable flow that saves the order**: call the customer →
   replace / continue without / decline, with the customer's phone on the
   screen at that moment; and product deactivation as _unavailable today_ vs
   _indefinitely_, with a reminder to re-enable.
8. **Three reject reasons** and no more (closed · too busy · item
   unavailable), and the item-unavailable path routed through step 7 first.
9. **Preparation-time adjustment** by the vendor before a runner commits, so
   runners do not wait at the stall; and "avoidable runner waiting time" as
   a vendor metric.
10. **A Top Performer-style badge** computed monthly from delivered orders,
    rating, avoidable cancellations, runner waiting time and wrong/missing
    reports, surfaced as a customer-side filter and a vendor-side status.
11. **Self-serve promotions** with the four types (percent on items, free
    delivery, flat delivery, 2-for-1), an audience switch (new vs all) and a
    budget that ends the campaign; the customer app already has a place for
    promo badges.
12. **Support inbox with an SLA** inside the vendor PWA (reply within 24 h,
    tracked in-app), plus a live-order chat/phone path separate from
    business questions.
13. **Order history filters** in the shape of Chowdeck's tabs (pending,
    preparing, awaiting pickup, on its way, completed, scheduled, refunded,
    rejected) with date, location and export.
14. **Money terms on one screen at sign-up**: commission %, any monthly fee,
    pickup fee, activation fee. Glovo's 25% / ₦850 / 15% / ₦20,000 is the
    market's reference point; whatever we charge should be shown the same
    way, before the agreement, not in a chat afterwards.
15. **Multi-staff stalls**: one login per staff member with restricted
    sections, and a "claim this order" step so two people at one stall do not
    prepare the same order twice.
16. **Packaging cost per product** as a catalogue field (the portal has it;
    the customer tour saw a per-store bag fee).
17. **Self-delivery and pick-up as plans**, not just runner delivery: a stall
    with its own boy on a bike pays a lower fee and sets its own delivery
    fee; a customer who walks over pays no delivery at all.

---

## Part 4 — Where we stand, in one table

The full map of our code is `vendor-onboarding-as-built-2026-09-15.md`. Against
the two platforms above:

| Mechanism                     | Glovo (NG)                                                                                | Chowdeck                                                    | Us today                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Self-serve sign-up            | Web form: country, city, establishment, name, email, phone, type, store count, promo code | In-app                                                      | None. Admin creates the vendor; the owner phones support first                                                                    |
| Identity / business documents | Tax ID + legal name typed; CAC and TIN asked later in chat; nothing checked               | CAC number + document, name-matched against the register    | NIN slip or voter card photo, shop photo, optional CAC number string; reviewed by a human, no registry lookup                     |
| Can trade before verification | Only after the menu review, the chat, the fee and the device (about a week)               | Yes, immediately, with settlements held past ₦100,000 a day | Depends on `vendors.status`, not on KYC; an admin-created vendor is open with KYC not started                                     |
| Menu / photo rule             | A product cannot be saved without a photo                                                 | Photos expected                                             | Photo optional on both catalogue kinds                                                                                            |
| Bank details                  | Personal account accepted                                                                 | Personal account accepted                                   | Paystack account resolution, verified before any payout                                                                           |
| Money terms shown at sign-up  | Plan picker: 25% commission, ₦850/month, 15% pickup fee, ₦20,000 activation               | Not reported                                                | 10% on subtotal, plans at ₦0 / ₦5,000 / ₦15,000 with 8% / 5%, no activation fee; the plan rate is not applied by settlement today |
| Onboarding checklist          | Six steps with padlocks in the portal                                                     | Progress bar with a banner while unverified                 | One wizard, one step per requirement, plus four state screens                                                                     |
| Store availability            | Open · busy 30 min · closed for the day (reason) · scheduled hours with reminders         | Not reported                                                | Open · closed; declared hours are informational                                                                                   |
| Item unavailable mid-order    | Call → replace / continue without / decline; partial fulfilment and price change on shops | Not reported                                                | Reject the whole order with one of five reasons, 100% refund                                                                      |
| Preparation time              | Adjustable by the store before the courier commits                                        | Not reported                                                | None                                                                                                                              |
| Decline reasons               | Vendor closed · too busy · item unavailable                                               | Not reported                                                | out_of_stock · closed · too_busy · cannot_deliver_there · other                                                                   |
| Performance programme         | Top Performers: monthly badge, filter, carousels                                          | Not reported                                                | `is_featured` set by an admin                                                                                                     |
| Promotions                    | Four self-serve types with audience and budget                                            | Not reported                                                | None                                                                                                                              |
| Support                       | In-app chat + phone for live orders; portal inbox with 24 h reply                         | Leave-a-message from the rejection dialog                   | Six FAQ topics and a mailto/tel link                                                                                              |
| Order history                 | Portal Order History with filters                                                         | Ten status tabs, date, location, export                     | Board with stage filters, detail view, realtime                                                                                   |
| Staff accounts                | Restrict sections or stores per login; "assign to me" on shops                            | Not reported                                                | One owner login                                                                                                                   |
