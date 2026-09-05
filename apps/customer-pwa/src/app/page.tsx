import { Button, Card } from '@errand/ui';
import { getUser } from '@errand/api-client/server';

export default async function HomePage() {
  const user = await getUser();

  return (
    <main className="mx-auto max-w-md p-6">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="mb-2 font-display text-3xl font-bold text-gray-900">
            Errand — Customer
          </h1>
          <p className="text-gray-500">Ndeewo! Welcome to Umunnachi.</p>
        </div>
        {user && (
          <form action="/logout" method="POST">
            <button
              type="submit"
              className="text-sm font-semibold text-gray-500 hover:text-brand-orange"
            >
              Sign out
            </button>
          </form>
        )}
      </div>

      {user && (
        <Card className="mb-4 p-4">
          <p className="text-xs text-gray-500">Signed in as</p>
          <p className="font-semibold text-gray-900">{user.phone ?? user.email ?? user.id}</p>
        </Card>
      )}

      <Card className="mb-4 p-6">
        <h2 className="mb-2 font-display text-lg font-semibold">Scaffold ready</h2>
        <p className="mb-4 text-sm text-gray-500">
          Auth is wired. Build order-browsing, Zipu m, tracking, and wallet screens from
          the mockups in <code>errand app/</code>.
        </p>
        <Button variant="primary">Continue • Gaa n&apos;ihu</Button>
      </Card>
    </main>
  );
}
