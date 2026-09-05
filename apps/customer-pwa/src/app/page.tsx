import { Button, Card } from '@errand/ui';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-2 font-display text-3xl font-bold text-gray-900">
        Errand — Customer
      </h1>
      <p className="mb-8 text-gray-500">Ndeewo! Welcome to Umunnachi.</p>

      <Card className="mb-4 p-6">
        <h2 className="mb-2 font-display text-lg font-semibold">Scaffold ready</h2>
        <p className="mb-4 text-sm text-gray-500">
          This is the Customer PWA shell. Build order-browsing, Zipu m, tracking, and wallet
          screens from the mockups in <code>errand app/</code>.
        </p>
        <Button variant="primary">Continue • Gaa n&apos;ihu</Button>
      </Card>
    </main>
  );
}
