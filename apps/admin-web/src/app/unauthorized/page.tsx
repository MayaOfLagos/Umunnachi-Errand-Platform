import { ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <ShieldOff className="size-5" />
          </div>
          <div>
            <CardTitle>Admin access required</CardTitle>
            <CardDescription>
              This account is signed in but doesn&apos;t hold the <code>admin</code> role.
              Ask an existing admin to run{' '}
              <code className="font-mono">pnpm admin:create --email your@email</code>.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form action="/logout" method="POST">
            <Button type="submit" variant="outline" className="w-full">
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
