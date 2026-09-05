import { Button, Card } from '@errand/ui';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-2 font-display text-3xl font-bold text-gray-900">
        Errand — Runner
      </h1>
      <p className="mb-8 text-gray-500">
        Ndeewo Emeka! Go online to receive orders.
      </p>

      <Card className="mb-4 p-6">
        <h2 className="mb-2 font-display text-lg font-semibold">Scaffold ready</h2>
        <p className="mb-4 text-sm text-gray-500">
          Build the online/offline toggle, offer countdown, active delivery, and earnings
          screens from <code>errand app/Errand-app-UI-UX-design (6).html</code>.
        </p>
        <Button variant="secondary">Go Online • Bịa n&apos;ịntanetị</Button>
      </Card>

      <div className="mt-6 rounded-card border-2 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>iOS pilot warning:</strong> web geolocation degrades when the tab isn&apos;t
        foreground. Keep this app open while riding. Fixed properly in v1.5 via Capacitor
        wrap (see ROADMAP).
      </div>
    </main>
  );
}
