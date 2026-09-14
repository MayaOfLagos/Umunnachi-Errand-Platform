import { Button } from '@errand/ui';

export default function LandingPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="font-display text-brand-green mb-4 text-5xl font-bold">Errand</h1>
      <p className="mb-8 text-xl text-gray-700">
        Hyper-local errands & deliveries in Umunnachi. Send home from anywhere in the world.
      </p>
      <div className="flex gap-4">
        <Button variant="primary" size="lg">
          Get started
        </Button>
        <Button variant="outline" size="lg">
          For runners
        </Button>
      </div>
    </main>
  );
}
