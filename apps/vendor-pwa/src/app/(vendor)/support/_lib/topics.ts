/**
 * The questions the support line actually gets from a stall, in the order they
 * get asked, each one pointed at the screen that settles it.
 *
 * Deliberately no figures. A minimum payout, a commission rate and a refund
 * percentage are all settings ops can change, and a number typed into this file
 * would be wrong the first time one of them moved. Every answer here sends the
 * vendor to the page that reads the live value instead.
 */
export interface SupportTopic {
  question: string;
  /** One idea per paragraph. Written for a stall owner, not for us. */
  answer: string[];
  link?: { href: string; label: string };
}

export const SUPPORT_TOPICS: readonly SupportTopic[] = [
  {
    question: 'When does my money reach my bank?',
    answer: [
      'What a delivered order earned you lands in your Errand wallet the moment the runner confirms the delivery, less the commission your plan sets. Nothing is held back after that.',
      'Getting it to your bank is a payout, and you ask for one — it does not happen on its own. You need a bank account you have verified and a balance above the minimum the Payouts page shows. One payout runs at a time, and once a transfer is on its way it cannot be called back.',
    ],
    link: { href: '/payouts', label: 'Go to Payouts' },
  },
  {
    question: 'What does Errand take, and can I change it?',
    answer: [
      'Errand takes a commission from each delivered order. Your plan sets the rate, that is the rate charged the moment the order is delivered, and the order page shows you what you earned on that order after it.',
      'You can switch plan yourself at any time. A change takes effect straight away — it is not held to the end of a month.',
    ],
    link: { href: '/billing', label: 'See your plan' },
  },
  {
    question: 'I accepted an order and now I cannot make it',
    answer: [
      'Open the order and use "Can\'t take this order". Pick the closest reason, and Errand cancels it and refunds the customer in full — the customer pays nothing for a stall that could not deliver.',
      'You can do this at any point until the runner collects the order. Once the runner has it, the order is on its way and only Errand support can stop it, so call us.',
      'Turning an order down does not cost you money. It does affect how often customers see you, so use it when you genuinely cannot cook, not to clear a busy hour.',
    ],
    link: { href: '/orders', label: 'Open your orders' },
  },
  {
    question: 'A customer cancelled an order I had already started',
    answer: [
      'A customer can cancel until the runner collects the order, and what they get back depends on how far the order had come — the later they cancel, the less Errand returns to them. That is the platform policy and it is the same for every stall.',
      'The order leaves your live tabs the moment it is cancelled and moves to History, where the reason stays on the order.',
      'An order that is never delivered earns nobody anything: no commission is taken and nothing is paid out on it. If you had already bought ingredients for a cancelled order, call us — that is exactly the kind of thing support is for.',
    ],
    link: { href: '/orders', label: 'Open your orders' },
  },
  {
    question: 'How do I change my hours, my details or my menu?',
    answer: [
      'Opening and closing time, your stall name, your phone number, where you are and your minimum order all live on the Store page, and a change is live for customers as soon as you save it.',
      'Closing for the day is separate and faster: use the open/closed control at the top of the app. Customers stop seeing you until you open again, and no new order can reach you in between.',
      'Dishes, prices and what is available today are on Menu; countable stock is on Inventory. Switching an item off is instant and does not need our help.',
    ],
    link: { href: '/settings', label: 'Open Store settings' },
  },
  {
    question: 'I am not verified yet, or I have a new phone',
    answer: [
      'Know Your Vendor is the set of details Errand checks before your stall can take orders. If we have asked for a change, the note saying what is wrong is on the onboarding page and you can send it back the same day.',
      'You sign in with your phone number and a code we text you, so a new phone needs nothing more than that number. If the number itself has changed, we have to change it for you — call or message and have the old and new numbers ready.',
    ],
    link: { href: '/onboarding', label: 'Know Your Vendor' },
  },
] as const;
