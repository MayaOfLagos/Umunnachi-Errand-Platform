# Glovo Lagos, toured 2026-09-15

What the web app shows a signed-in customer in Lagos at ~07:00 (every food
store closed, groceries "closed until 08:00–11:00"). Structure and mechanisms
only — no copy reproduced, no imagery. The mobile app has more (courier /
package delivery, chat, live tracking); the web is what was reachable. The
courier hub and partner sign-up sites are on other domains and were not
opened; their mechanics come from the FAQ.

## Shape of the product

Four sides, same as ours: customer app, partner ("Register your business" /
sell.glovoapp.com), courier ("Become a rider" / riderhub), and ops. Plus a
B2B tier ("Glovo Business") and a subscription ("Prime").

## Home

- Address pill first, top-left ("Akerele Street ▾"): the whole page is scoped
  to where you are. Name/profile top-right.
- Five category tiles in a coloured band: Pharmacy & Beauty, Groceries, Food,
  Shops, Package Delivery. Package Delivery is app-only — on web the tile does
  nothing.
- One search field: "What can we get you?" — searches stores and products.
- Below the fold: "Let's do it together" — become a rider / register your
  business / careers. The home page recruits the other two sides.
- Footer: Prime, FAQ, Blog, Contact us, Profile; "Top categories: Nigeria".

## Category page (Food)

- Cuisine chips scroll row (Promotions, Jollof, Local food, Chicken, Snacks,
  Pasta, Traditional, Shawarma, Burgers, Amala, Suya, Small Chops…).
- Filter row: Promotions · Food type · Sort by · Top Rated (a crown badge).
- Store card: photo, name, **open state as a time** ("Closed until 10:30"),
  **rating as a percentage of customers who recommend + count** ("97% (403)"),
  promo badge on the photo ("-25% on orders over ₦4,000", "-20% whole menu",
  "-10% some items", "-15% with Prime"), "NEW" badge for new partners,
  "Top Rated" crown.
- Grey/dimmed photo for closed stores (the FAQ says open = full colour).

## Store page

- Cover + logo; name; per-store notice line ("A ₦150 fee per shopping bag
  will be added to each online order"); badges: "Price match ›", "-47% some
  items", "Top Rated ›".
- Three stats in a row: 👍 93% · ⏱ 15-30′ · delivery fee ₦650 struck through
  with a **Free** pill (promo/Prime).
- (i) info button on the cover.
- Left rail: the catalogue taxonomy (three levels for a supermarket; sections
  for a restaurant). Body: **Promotions** carousel (discount % on the photo,
  struck old price), **Top sellers** carousel, then each section with "Show
  all" and arrows.
- Product card: photo, name, price, old price when discounted, a "+" add
  button in the photo corner.
- Right rail: "Your order" basket, persistent; "Temporarily closed" state.
- Closed store: a modal — "X is temporarily closed. Schedule your order for
  later or explore similar stores that are open now." with two actions:
  **Browse open stores** (primary) and **Schedule an order**. Scheduling
  itself happens at checkout (choose the delivery time); the FAQ says a
  scheduled order can be cancelled free.
- Under the catalogue: "Browse similar stores in this category" chips and an
  SEO FAQ block per store (delivery cost, time, Prime, minimum order, ordering
  for someone else).

## Product dialog

- Photo, name, price, quantity stepper, one button "Add 1 for ₦4,490.00"
  (the button carries the running total).
- An **"Others also bought"** row of four cross-sell products with their own
  "+" at the top of the dialog.

## Search results

- Tabs: All · Restaurants · Groceries · Shops · Health · Smoking.
- Store cards with rating % + count, "New" badge; Prime stores marked.
- The FAQ: one search bar finds any product or establishment in the city.

## Profile

- Header: avatar initial, name, a **Help** button top-right.
- Two big tiles: **Orders**, **Account**.
- List: Share and earn · Glovo Prime · Promo codes · Language · FAQ · Log out.
- Orders (`/profile/past-orders`): "There are no past or ongoing orders yet"
  - "Explore stores".
- Account: Name, Email, Phone number, Change password, Payment methods,
  Invoice information, Privacy.
- Promo codes: one input + Add; "If you have multiple promo codes, the one
  that expires earlier will be used first." Credit balance and free-delivery
  grants live here and apply by default; unused credit carries over.
- Share and earn (`/invite-friends`): "For each friend you refer, you will
  both get a discount to use on your next order" — the code is in the app's
  Share and earn section; the friend gets a discount on their first order;
  you get one when they complete it. (Discount, not cash: a promo code, not
  a wallet credit.)

## Support Centre (the "Contact us" / Help panel)

- Opens as a side panel over any page: "What can we help with?" then a
  recent-order tile (so most help starts from an order), **My orders ›**,
  **Something else ›**, and a "Follow up" section with **My requests ›** —
  a history of the customer's own tickets. The FAQ's routes confirm the tree:
  an order → the problem type; not related to an order → identity, payments,
  policies; failing OTP three times opens a support chat.

## Prime (subscription)

- ₦1,999/month. Headline: "Save ₦780 every order — that's what the average
  Prime member saves on delivery fees."
- Perks: unlimited free deliveries at Prime stores (orders over ₦1,730 at
  restaurants/shops, over ₦4,325 at supermarkets); lower service fees on
  every order; exclusive promos. Cancel anytime. Only valid in the signup
  country.
- Store cards carry "-15% with Prime" / "-20% with Prime" badges; the store
  page shows the delivery fee struck through with "Free".

## Money and policy mechanics (from the FAQ)

- **Delivery fee** is distance-based ("the closer, the cheaper"); per-store
  pre-agreed fee shown on the store page; the total is shown before confirm.
- **Product fee**: "the management commission we apply on the product cost"
  — a customer-facing service fee named honestly.
- **Small-order fee**: a minimum order exists, but "if you don't reach it you
  only pay an additional fee, and your order is delivered anyway."
- **Night surcharge** per item, city/store dependent, shown at checkout.
- **Courier purchases** (the errand analogue): if the shelf price differs
  from the listed price by less than 30%, the courier buys anyway and the
  updated price appears when the courier uploads the receipt; over 30%, the
  courier calls to ask. Receipt upload is the settlement artefact.
- **Cancellation fee tiers** (food): before the store accepts — free; store
  accepted and preparing — charged the products; courier assigned — a
  cancellation fee; both — both; courier at the door — products + delivery.
  Non-food: free until a courier accepts; after that the delivery fee; after
  pickup, ask the courier to return it and pay the return trip too.
- **Modify an order**: contact the courier by phone once one has accepted.
- **Pending charges**: card authorisation hold, captured on completion,
  partially released if items were missing, re-captured if higher.
- **Tipping**: optional; couriers may decline; must never ask.
- **Returns and complaints** about products go to the store, not Glovo
  (except McDonald's).
- **Courier capacity**: under 9 kg, fits 40×40×30 cm; no animals.
- **Payment methods**: cards (Visa/Mastercard/Amex) and cash where enabled;
  "we avoid storing banking data".
- **Identity verification** on unfamiliar activity: agents may ask for ID.
- **Losing your phone number**: fail OTP three times → "Contact Support"
  opens a chat; an agent changes the number.
- **Order help routes**: missing/incorrect products, poor condition → Profile
  → Help; "Not related to an order" → Verify my identity / Policies / etc.
- **Scheduled orders**: choose the delivery time; cancel free before it runs.
- **Open vs closed**: full-colour photo vs grey; per-store schedules even
  where Glovo runs 24/7; "large delays" surface as a yellow banner at the top
  of the app when no courier is assigned; you can cancel free until one is.

## What we already have that matches

Address-scoped home; category tiles; one search across stalls and items;
store page with sections, stats and a basket; product add; scheduled nothing;
referral codes with a wallet credit (theirs is a promo discount); a support
page; cancel and dispute with a refund policy by stage; post-delivery tips at
100%; a courier-purchase errand with a budget and a receipt.

## What we do not have (candidates, not decisions)

Time-based "closed until"; percentage-recommend rating; promo badges and a
promotions carousel; top sellers; "others also bought"; scheduling an order
for a closed stall; a small-order fee instead of a hard minimum; the >30%
price-difference rule for errands; cancellation fee tiers that charge the
rider's trip once assigned; a courier size/weight limit; promo codes as a
customer-facing object; a Prime-style subscription for customers (we sell
plans to riders and vendors, not to customers); "order for someone else"
with a recipient phone; per-store notices (bag fee); "Price match"; a Help
button on the profile that opens a support tree; identity re-verification;
a delay banner when no rider is found; the home page recruiting riders and
stalls; SEO FAQ per store; language switcher; B2B tier.
