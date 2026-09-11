'use client';

import * as React from 'react';
import { AwardIcon, RefreshCwIcon, XIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { InfoHint } from '@/components/admin/info-hint';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import type { StatusTone } from '@/lib/status';
import { formatNumber } from '@/lib/format';
import {
  clearRunnerGradeOverride,
  recomputeRunnerScore,
  setRunnerGrade,
} from '../_lib/money-actions';
import type { RunnerMoneyRow } from '../_lib/queries';

const GRADES = ['bronze', 'silver', 'gold', 'platinum'] as const;
type Grade = (typeof GRADES)[number];

const GRADE_TONE: Record<string, StatusTone> = {
  bronze: 'secondary',
  silver: 'outline',
  gold: 'warning',
  platinum: 'success',
};

/** `runners.score_breakdown`, as Ngozi documented it in `07-REQUESTS.md`. */
interface Breakdown {
  score?: number;
  window_days?: number;
  window_start?: string;
  trips_in_window?: number;
  enough_data?: boolean;
  measured_weight?: number;
  earned_points?: number;
  components?: Record<
    string,
    {
      weight?: number;
      measured?: boolean;
      numerator?: number;
      denominator?: number;
      rate?: number;
      points?: number;
      label?: string;
      excluded_fast_declines?: number;
    }
  >;
  grade_floor?: { applied?: boolean; reason?: string };
  next_grade?: { grade?: string; score_needed?: number; trips_needed?: number };
}

export interface RunnerPerformanceTabProps {
  runnerId: string;
  runnerName: string;
  money: RunnerMoneyRow | null;
}

export function RunnerPerformanceTab({ runnerId, runnerName, money }: RunnerPerformanceTabProps) {
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [recomputing, startRecompute] = React.useTransition();

  if (!money) {
    return (
      <EmptyState
        icon={AwardIcon}
        title="No score yet"
        description="admin_runner_money did not return a row for this rider."
      />
    );
  }

  const b = (money.score_breakdown ?? {}) as Breakdown;
  const components = b.components ?? {};
  const hasOverride = Boolean(money.grade_override);
  const expired =
    money.grade_override_until != null && new Date(money.grade_override_until) < new Date();

  return (
    <div className="flex flex-col gap-6">
      {hasOverride && (
        <Alert>
          <AlertTitle>
            Grade overridden to {money.grade_override}
            {money.grade_override_until && (
              <>
                {' '}
                until <RelativeTime value={money.grade_override_until} refreshMs={0} />
              </>
            )}
          </AlertTitle>
          <AlertDescription>
            {money.grade_override_note ?? 'No reason recorded.'}
            {money.grade_override_by_name && <> — {money.grade_override_by_name}</>}
            {expired && (
              <>
                {' '}
                The expiry has passed, so dispatch has already gone back to the earned grade with no
                further action.
              </>
            )}
          </AlertDescription>
        </Alert>
      )}

      {b.enough_data === false && (
        <Alert>
          <AlertTitle>Not enough trips to score yet</AlertTitle>
          <AlertDescription>
            Nothing in the {b.window_days ?? 30}-day window could be measured. The rider ranks on
            the new-rider floor rather than on a zero — showing a new rider 0 out of 100 is the
            fastest way to lose them.
          </AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-medium">Score and grade</h3>
            <InfoHint label="About score and grade">
              Score is 0–100 over a rolling {b.window_days ?? 30} days, recomputed on delivery and
              overnight. Grade is what it earns. <strong>Grade buys reach, not rate</strong>: a
              higher grade wins a tie for the next order within the same distance band, and never
              crosses a band. Money cannot buy it.
            </InfoHint>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={recomputing}
              onClick={() =>
                startRecompute(async () => {
                  const r = await recomputeRunnerScore({ runnerId });
                  if (!r.ok) {
                    toast.add({ title: "Couldn't recompute", description: r.error, type: 'error' });
                    return;
                  }
                  toast.add({
                    title: 'Score recomputed',
                    description: runnerName,
                    type: 'success',
                  });
                })
              }
            >
              {recomputing ? <Spinner /> : <RefreshCwIcon />} Recompute now
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOverrideOpen(true)}>
              {hasOverride ? 'Change override' : 'Override grade'}
            </Button>
            {hasOverride && (
              <Button size="sm" variant="ghost" onClick={() => setClearing(true)}>
                <XIcon /> Clear override
              </Button>
            )}
          </div>
        </div>

        <DetailList columns={3}>
          <DetailItem label="Score">
            <span className="text-base font-semibold tabular-nums">{money.score ?? 0}</span>
            <span className="text-muted-foreground"> / 100</span>
          </DetailItem>
          <DetailItem
            label="Dispatch grade"
            hint="What dispatch actually ranks on, override and new-rider floor included"
          >
            <StatusBadge tone={GRADE_TONE[money.effective_grade ?? 'bronze'] ?? 'secondary'}>
              {money.effective_grade ?? 'bronze'}
            </StatusBadge>
          </DetailItem>
          <DetailItem label="Earned grade" hint="What the score alone produces">
            <StatusBadge tone={GRADE_TONE[money.grade ?? 'bronze'] ?? 'secondary'}>
              {money.grade ?? 'bronze'}
            </StatusBadge>
          </DetailItem>
          <DetailItem label="Trips in window">
            {formatNumber(b.trips_in_window ?? 0)}
            <span className="text-muted-foreground">
              {' '}
              of {formatNumber(money.trips_count)} ever
            </span>
          </DetailItem>
          <DetailItem label="Last computed">
            <RelativeTime value={money.score_computed_at} fallback="Never" />
          </DetailItem>
          <DetailItem label="First online">
            <RelativeTime value={money.first_online_at} fallback="Never" />
          </DetailItem>
        </DetailList>

        {b.grade_floor?.applied && (
          <p className="text-muted-foreground text-xs">{b.grade_floor.reason}</p>
        )}
        {b.next_grade?.grade && (
          <p className="text-muted-foreground text-xs">
            Next grade: <strong className="text-foreground">{b.next_grade.grade}</strong>
            {b.next_grade.score_needed != null && <> at {b.next_grade.score_needed} points</>}
            {b.next_grade.trips_needed != null && b.next_grade.trips_needed > 0 && (
              <> and {b.next_grade.trips_needed} more trips in the window</>
            )}
            .
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">How the score was reached</h3>
        {Object.keys(components).length === 0 ? (
          <EmptyState
            icon={AwardIcon}
            title="No breakdown yet"
            description="The score has not been computed for this rider. Recompute now to fill it in."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Component</TableHead>
                  <TableHead className="bg-muted/40">Measured</TableHead>
                  <TableHead className="bg-muted/40 w-40">Rate</TableHead>
                  <TableHead className="bg-muted/40 text-right">Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(components).map(([key, c]) => (
                  <TableRow
                    key={key}
                    className={c.measured === false ? 'text-muted-foreground' : undefined}
                  >
                    <TableCell>
                      <div className="font-medium capitalize">{key.replace(/_/g, ' ')}</div>
                      {c.label && (
                        <div className="text-muted-foreground text-xs font-normal">{c.label}</div>
                      )}
                      {typeof c.excluded_fast_declines === 'number' &&
                        c.excluded_fast_declines > 0 && (
                          <div className="text-muted-foreground text-xs font-normal">
                            {c.excluded_fast_declines} quick decline
                            {c.excluded_fast_declines === 1 ? '' : 's'} with a reason cost them
                            nothing
                          </div>
                        )}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {c.measured === false
                        ? 'Not enough data'
                        : `${formatNumber(c.numerator ?? 0)} / ${formatNumber(c.denominator ?? 0)}`}
                    </TableCell>
                    <TableCell>
                      {c.measured === false ? (
                        '—'
                      ) : (
                        <div className="flex items-center gap-2">
                          <Progress value={Math.round((c.rate ?? 0) * 100)} className="h-1.5" />
                          <span className="w-10 text-right font-mono text-xs tabular-nums">
                            {Math.round((c.rate ?? 0) * 100)}%
                          </span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {(c.points ?? 0).toFixed(1)}
                      <span className="text-muted-foreground"> / {c.weight ?? 0}</span>
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableCell className="font-medium">Total</TableCell>
                  <TableCell colSpan={2} />
                  <TableCell className="text-right font-mono font-semibold tabular-nums">
                    {money.score ?? 0} / 100
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">What the grade buys, and what it does not</CardTitle>
          <CardDescription>
            Grade decides who gets offered the next order when two riders are equally close. It
            never crosses a distance band, and a paid plan adds at most a two-point tie-break inside
            the same band <em>and</em> the same grade — less than the ten points between grades. A
            platinum rider on the free plan always outranks a bronze rider on Pro.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Dispatch boost from this rider&rsquo;s plan:{' '}
          <span className="text-foreground font-medium">{money.plan_dispatch_boost ?? 0}</span>
        </CardContent>
      </Card>

      <GradeOverrideDialog
        runnerId={runnerId}
        runnerName={runnerName}
        current={(money.grade_override ?? money.effective_grade ?? 'bronze') as Grade}
        earned={money.grade ?? 'bronze'}
        open={overrideOpen}
        onOpenChange={setOverrideOpen}
      />

      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={`Clear ${runnerName}'s grade override?`}
        description={`Dispatch goes back to the earned grade (${money.grade ?? 'bronze'}) immediately.`}
        confirmLabel="Clear override"
        onConfirm={(reason) => clearRunnerGradeOverride({ runnerId, note: reason })}
        requireReason={{
          label: 'Note (optional)',
          minLength: 0,
          placeholder: 'Why the override is no longer needed',
          description: 'Stored in the rider’s audit trail.',
        }}
        successToast={{ title: 'Grade override cleared' }}
      />
    </div>
  );
}

function GradeOverrideDialog({
  runnerId,
  runnerName,
  current,
  earned,
  open,
  onOpenChange,
}: {
  runnerId: string;
  runnerName: string;
  current: Grade;
  earned: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [grade, setGrade] = React.useState<Grade>(current);
  const [note, setNote] = React.useState('');
  const [until, setUntil] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) return;
    setGrade(current);
    setNote('');
    // Default to a month out. An override with no expiry is one somebody has to
    // remember to undo, and nobody ever does.
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    setUntil(d.toISOString().slice(0, 10));
    setError(null);
  }, [open, current]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (note.trim().length < 3) {
      setError('A grade override changes who gets offered work. Say why.');
      return;
    }
    startTransition(async () => {
      const r = await setRunnerGrade({
        runnerId,
        grade,
        note: note.trim(),
        until: until || undefined,
      });
      if (!r.ok) {
        setError(r.error);
        toast.add({ title: "Couldn't set the grade", description: r.error, type: 'error' });
        return;
      }
      toast.add({ title: `Grade set to ${grade}`, description: runnerName, type: 'success' });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Override the dispatch grade</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {runnerName} earned <strong>{earned}</strong>. An override replaces that for dispatch
            until it expires, and the rider is told.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="runner-grade-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="grade-value">Grade</FieldLabel>
                <Select
                  value={grade}
                  onValueChange={(v) => setGrade(v as Grade)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="grade-value" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GRADES.map((g) => (
                      <SelectItem key={g} value={g} className="capitalize">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="grade-until">Until</FieldLabel>
                <Input
                  id="grade-until"
                  type="date"
                  value={until}
                  disabled={isSubmitting}
                  onChange={(e) => setUntil(e.target.value)}
                />
                <FieldDescription>
                  After this date the rider ranks on their earned grade again, with nothing more to
                  do. Clear the field for an override that never expires on its own.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="grade-note">Reason</FieldLabel>
                <Textarea
                  id="grade-note"
                  rows={3}
                  placeholder="Score depressed by a month of disputed orders that were later resolved in their favour"
                  value={note}
                  disabled={isSubmitting}
                  onChange={(e) => setNote(e.target.value)}
                />
                <FieldDescription>
                  Required, and shown to the rider in the notification.
                </FieldDescription>
              </Field>

              {error && <FieldError errors={[{ message: error }]} />}
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="runner-grade-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Set grade
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
