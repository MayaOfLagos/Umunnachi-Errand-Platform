import { Card } from '@errand/ui';

export default function UnauthorizedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <Card className="p-6">
        <h1 className="mb-2 font-display text-2xl font-bold text-gray-900">
          Runner access required
        </h1>
        <p className="mb-4 text-sm text-gray-500">
          Your account isn&apos;t registered as a runner. Contact ops to complete onboarding —
          you need a vehicle, plate number, and payout account before you can go online.
        </p>
        <form action="/logout" method="POST">
          <button
            type="submit"
            className="text-sm font-semibold text-brand-orange hover:underline"
          >
            Sign out
          </button>
        </form>
      </Card>
    </main>
  );
}
