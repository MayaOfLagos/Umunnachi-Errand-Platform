import { Card } from '@errand/ui';
import { getUser } from '@errand/api-client/server';

export default async function DashboardPage() {
  const user = await getUser();

  return (
    <main className="mx-auto max-w-7xl p-8">
      <header className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-gray-500">Live ops for Umunnachi Errand Platform</p>
        </div>
        {user && (
          <form action="/logout" method="POST">
            <button
              type="submit"
              className="text-sm font-semibold text-gray-500 hover:text-brand-orange"
            >
              Sign out {user.phone ?? user.email ?? ''}
            </button>
          </form>
        )}
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {['Revenue today', 'Active orders', 'Completed', 'Avg delivery'].map((label) => (
          <Card key={label} className="p-6">
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-2 font-display text-2xl font-bold text-gray-900">—</p>
          </Card>
        ))}
      </div>

      <Card className="mt-8 p-6">
        <h2 className="mb-2 font-display text-lg font-semibold">Scaffold ready</h2>
        <p className="text-sm text-gray-500">
          Wire live orders table, runner leaderboard, and village heatmap from{' '}
          <code>errand app/Errand-app-UI-UX-admin (15).html</code>.
        </p>
      </Card>
    </main>
  );
}
