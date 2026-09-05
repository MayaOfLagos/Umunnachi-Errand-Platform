import { Button, Card } from '@errand/ui';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-2 font-display text-3xl font-bold text-gray-900">
        Errand — Vendor
      </h1>
      <p className="mb-8 text-gray-500">Ndeewo Mama Ngozi! Your store is closed.</p>

      <Card className="mb-4 p-6">
        <h2 className="mb-2 font-display text-lg font-semibold">Scaffold ready</h2>
        <p className="mb-4 text-sm text-gray-500">
          Build store open/close, order queue, menu manager, and inventory from{' '}
          <code>errand app/Errand-app-UI-UX-vendor (14).html</code> and{' '}
          <code>Errand-app-UI-UX-resumed (17).html</code>.
        </p>
        <Button variant="primary">Open Store • Mepee</Button>
      </Card>
    </main>
  );
}
