/**
 * A rider's questions, in the order they get asked on the phone, each one
 * pointed at the screen that answers it for good.
 *
 * No figures. A commission rate, a payout minimum and a debt ceiling are all
 * settings ops can change, and a number typed into this file would be wrong the
 * first time one of them moved. Every answer sends the rider to the screen that
 * reads the live value. That is also the Ọsọ rule about sunlight: a rider is
 * scanning for the one line that applies to them, not reading a manual.
 */
export interface SupportTopic {
  question: string;
  /** One idea per paragraph. Short lines; this is read one-handed. */
  answer: string[];
  link?: { href: string; label: string };
}

export const SUPPORT_TOPICS: readonly SupportTopic[] = [
  {
    question: 'When do I get my money?',
    answer: [
      'The fee for a delivery lands in your wallet the moment you confirm the drop-off, less whatever your plan says Errand keeps. A tip is added on top and is all yours.',
      'Getting it to your bank is a payout, and you ask for one — it does not happen by itself. Add a bank account, verify it, and the Payouts screen shows the smallest amount you can move and what a payout costs. Your normal payout is free on every plan.',
    ],
    link: { href: '/payouts', label: 'Go to Payouts' },
  },
  {
    question: 'I took a cash order — what do I owe?',
    answer: [
      'On a cash delivery the customer hands you the whole order, so part of what is in your pocket belongs to the stall and to Errand. That part shows on the What you owe screen.',
      'Your earnings on later trips clear it on their own, and you can pay it in from your wallet any time. It is not a fine and it does not touch your rating or your grade.',
      'It does have one limit: past a ceiling Errand stops you going back online until you pay some of it in, so that you are not carrying more of our cash than the day can clear.',
    ],
    link: { href: '/debt', label: 'What you owe' },
  },
  {
    question: 'Why am I not getting jobs?',
    answer: [
      'Distance comes first, always: the nearest rider is offered a job before a further one, whatever else is true. After that it is your grade, which comes from your score over a recent window of your trips — your score page says how long that window is and what each grade asks for.',
      'No plan and no payment buys you jobs. A paying rider never beats a better rider to an order — a plan changes what Errand keeps and how fast you can move money, nothing else.',
      'Check that you are online and that Know Your Rider is approved. A suspended or unverified account gets nothing at all.',
    ],
    link: { href: '/score', label: 'See your score' },
  },
  {
    question: 'Something is wrong at the door',
    answer: [
      'Nobody home, the wrong compound, a customer who will not take the order, a bike that has died halfway — open the delivery and use "Having a problem with this delivery?" at the bottom of the screen.',
      'Errand support is told straight away and the order becomes theirs to sort out. You are free to take another job, and it does not count against you.',
      'Only do it when you genuinely cannot finish. If you can still deliver it, deliver it — a reported problem holds the customer up too.',
    ],
    link: { href: '/', label: 'Back to Today' },
  },
  {
    question: 'The order I was carrying was cancelled',
    answer: [
      'A customer can cancel until you collect the order, and a stall can turn one down if they cannot make it. Either way the job leaves your screen, you are told who cancelled it, and you go straight back online for the next one.',
      'If the customer or Errand cancels after you have accepted the job, you are paid for the trip, straight into your wallet, with no commission taken. The cancelled screen shows what you were paid.',
      'There is no trip payment when the stall turns the order down, when you had reported a problem with it, when Errand refunds the customer in full, or on a cash order, where nothing had been paid through Errand yet. Nothing is ever taken off you for an order somebody else cancelled.',
      'Once you have collected the order nobody can cancel it any more. From that point it is yours to deliver, and anything wrong with it is a problem to report, not a cancellation.',
    ],
  },
  {
    question: 'I am buying the goods myself — what do I spend?',
    answer: [
      'That is an errand, not a stall order. The customer sets a budget, you buy the goods with your own money, and you record what you actually paid with a photo of the receipt before you can confirm the delivery.',
      'What you record is what comes back to you at the door, on top of your fee. Record it honestly and record it before you hand anything over — the screen will not let you confirm the delivery until you have, and that is there to stop you giving away goods you are never paid back for.',
      'You cannot record more than the customer’s budget. If the shop charges more than that, call Errand before you pay.',
    ],
  },
] as const;
