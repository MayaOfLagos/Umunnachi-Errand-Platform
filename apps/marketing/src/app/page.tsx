import { createServerClient } from '@errand/api-client/server';

function str(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function phoneParts(raw: string | null): { tel: string | null; wa: string | null } {
  if (!raw) return { tel: null, wa: null };
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = `234${digits.slice(1)}`;
  if (digits.length < 7) return { tel: null, wa: null };
  return { tel: `+${digits}`, wa: digits };
}

export default async function LandingPage() {
  const sb = await createServerClient();
  const [{ data: settingsRows }, { data: termsData }] = await Promise.all([
    sb.from('admin_settings_public').select('key, value'),
    sb.rpc('vendor_terms'),
  ]);

  const settings: Record<string, unknown> = {};
  for (const row of settingsRows ?? []) {
    if (row.key) settings[row.key] = row.value;
  }

  const terms = (termsData as Record<string, unknown> | null) ?? null;
  const activationFeeKobo =
    typeof terms?.activation_fee_kobo === 'number' ? terms.activation_fee_kobo : 0;
  const activationFeeNaira = Math.round(activationFeeKobo / 100);
  const commissionVisible = terms?.commission_visible === true;
  const standardCommissionPct =
    typeof terms?.standard_commission_pct === 'number' ? terms.standard_commission_pct : null;

  const phone = phoneParts(str(settings['support.phone']));
  const whatsapp = phoneParts(str(settings['support.whatsapp']));
  const supportHours = str(settings['support.hours']);
  const platformOpen = str(settings['hours.platform_open']);
  const platformClose = str(settings['hours.platform_close']);

  const vendorWaMessage = encodeURIComponent(
    'Hello Errand, I would like to register my stall on Errand.',
  );
  const runnerWaMessage = encodeURIComponent('Hello Errand, I would like to ride for Errand.');

  const vendorWaLink = whatsapp.wa ? `https://wa.me/${whatsapp.wa}?text=${vendorWaMessage}` : null;
  const runnerWaLink = whatsapp.wa ? `https://wa.me/${whatsapp.wa}?text=${runnerWaMessage}` : null;
  const telLink = phone.tel ? `tel:${phone.tel}` : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Navigation */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl font-bold tracking-tight text-emerald-700">Errand</span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              Umunnachi
            </span>
          </div>
          <nav className="flex items-center gap-6 text-sm font-medium">
            <a href="#stalls" className="text-slate-600 hover:text-slate-900">
              For Stalls
            </a>
            <a href="#riders" className="text-slate-600 hover:text-slate-900">
              For Riders
            </a>
            <a
              href="https://errand.ng"
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white transition hover:bg-emerald-700"
            >
              Order Now
            </a>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-5xl px-6 py-16 text-center md:py-24">
        {platformOpen && platformClose && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
            <span className="size-2 rounded-full bg-emerald-500" />
            Platform hours: {platformOpen} – {platformClose}
          </div>
        )}
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl md:text-6xl">
          Errands and deliveries in Umunnachi
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600 sm:text-xl">
          Food, groceries and packages delivered around Umunnachi. Send home from anywhere in the
          world.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <a
            href="https://errand.ng"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-600 px-8 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            Start an order
          </a>
          <a
            href="#stalls"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-8 text-base font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            Sell on Errand
          </a>
        </div>
      </section>

      {/* For Stalls Section */}
      <section id="stalls" className="border-t border-slate-200 bg-white py-16 md:py-20">
        <div className="mx-auto max-w-5xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              For Stalls & Vendors
            </h2>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              List your stall on Errand with zero upfront cost
            </p>
            <p className="mt-4 text-base text-slate-600">
              Reach more customers across Umunnachi. We handle the delivery while you prepare the
              food and goods.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <p className="text-sm font-semibold text-slate-500">Activation fee</p>
              <p className="mt-2 text-3xl font-extrabold text-emerald-700">₦{activationFeeNaira}</p>
              <p className="mt-2 text-sm text-slate-600">
                Listing your stall is completely free. Errand charges no sign-up or activation fee.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <p className="text-sm font-semibold text-slate-500">Commission terms</p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">
                {commissionVisible && standardCommissionPct != null
                  ? `${standardCommissionPct}%`
                  : 'Fair rate'}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                {commissionVisible && standardCommissionPct != null
                  ? `Standard commission is ${standardCommissionPct}% on delivered orders only. If you don't make a sale, you pay nothing.`
                  : 'Taken on delivered orders only. If an order cancels or you make no sale, nothing is charged.'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:col-span-2 lg:col-span-1">
              <p className="text-sm font-semibold text-slate-500">Fast payouts</p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">Same day</p>
              <p className="mt-2 text-sm text-slate-600">
                Earnings land in your Errand wallet immediately upon delivery and can be withdrawn
                directly to your Nigerian bank.
              </p>
            </div>
          </div>

          <div className="mt-10 rounded-2xl bg-emerald-900 p-8 text-white sm:p-10">
            <div className="max-w-xl">
              <h3 className="text-2xl font-bold">Apply to list your stall</h3>
              <p className="mt-2 text-emerald-100">
                We review each stall individually. Have your market pitch, stall name, and bank
                details ready.
              </p>
              <div className="mt-6 flex flex-wrap gap-4">
                {vendorWaLink && (
                  <a
                    href={vendorWaLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-500 px-6 font-semibold text-white transition hover:bg-emerald-400"
                  >
                    Apply on WhatsApp
                  </a>
                )}
                {telLink && (
                  <a
                    href={telLink}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-700 bg-emerald-800 px-6 font-semibold text-white transition hover:bg-emerald-700"
                  >
                    Call support ({phone.tel})
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* For Riders Section */}
      <section id="riders" className="border-t border-slate-200 py-16 md:py-20">
        <div className="mx-auto max-w-5xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              For Riders
            </h2>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Ride and earn in Umunnachi
            </p>
            <p className="mt-4 text-base text-slate-600">
              Deliver food, groceries, and packages on your own schedule. Keep 100% of your tips.
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8">
            <h3 className="text-lg font-bold text-slate-900">What you need to sign up:</h3>
            <ul className="mt-4 space-y-2 text-sm text-slate-600">
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-emerald-600" />A working motorcycle or
                bicycle
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-emerald-600" />
                Plate number and rider&apos;s licence
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-emerald-600" />A smartphone with WhatsApp
                and an active Nigerian bank account
              </li>
            </ul>

            <div className="mt-8 flex flex-wrap gap-4">
              {runnerWaLink && (
                <a
                  href={runnerWaLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-6 font-semibold text-white transition hover:bg-emerald-700"
                >
                  Apply to ride on WhatsApp
                </a>
              )}
              {telLink && (
                <a
                  href={telLink}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-6 font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Call ops ({phone.tel})
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-12 text-sm text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
          <div>
            <p className="font-semibold text-slate-900">Errand · Umunnachi</p>
            {supportHours && (
              <p className="mt-0.5 text-xs text-slate-500">Support hours: {supportHours}</p>
            )}
          </div>
          <div className="flex gap-6">
            {phone.tel && (
              <a href={`tel:${phone.tel}`} className="hover:underline">
                Call {phone.tel}
              </a>
            )}
            {whatsapp.wa && (
              <a
                href={`https://wa.me/${whatsapp.wa}`}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                WhatsApp
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
