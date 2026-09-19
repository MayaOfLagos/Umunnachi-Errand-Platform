#!/usr/bin/env bash
# Admin-control build, PWA-Apps — the grep gate.
#
#   bash scripts/qa/ac-pwa-grep.sh
#
# Proves no customer, vendor or runner source file still carries a value that
# wave A made an admin setting. One pattern per setting; a hit fails the gate.
# Comments and docblocks that NAME a setting are fine — what is forbidden is a
# literal a screen would render. Each pattern is written to match the literal,
# not the word.
set -u
cd "$(dirname "$0")/../.." || exit 2

SRC="apps/customer-pwa/src apps/vendor-pwa/src apps/runner-pwa/src"
fails=0

# A hit outside these files is a failure. `time-zone.ts` holds the one documented
# last resort, exactly as `hours__timezone()` does on the server side.
ALLOW='apps/(customer|vendor|runner)-pwa/src/lib/time-zone\.ts'

# A docblock or a `//` comment may NAME the setting it replaced, and several do —
# that is the record of what was wrong. Only code lines count, so comment-only
# lines are dropped before the match is judged.
strip_comments() { grep -vE ':[0-9]+: *(\*|//|/\*)' || true; }

check() {
  local label="$1" pattern="$2" allow="${3:-}"
  local hits
  hits=$(grep -rnE "$pattern" $SRC 2>/dev/null | strip_comments | grep -vE '^\s*$' || true)
  if [ -n "$allow" ]; then hits=$(printf '%s\n' "$hits" | grep -vE "$allow" || true); fi
  hits=$(printf '%s' "$hits" | sed '/^$/d')
  if [ -n "$hits" ]; then
    echo " FAIL  $label"
    printf '%s\n' "$hits" | sed 's/^/        /'
    fails=$((fails + 1))
  else
    echo "  ok   $label"
  fi
}

echo
echo "Values wave A made a setting — none of them may be in an app"
echo

check "hours.timezone: no app writes a timezone" "'Africa/Lagos'|\"Africa/Lagos\"|T00:00:00\+01:00" "$ALLOW"
check "payments.topup_presets_kobo: no QUICK_KOBO list" "QUICK_KOBO|\[100000, ?200000, ?500000, ?1000000\]|\[100_000, ?200_000, ?500_000, ?1_000_000\]"
check "payouts.min_amount_kobo: no 100_000 floor" "\|\| ?100_000|\?\? ?100_000"
check "score.window_days / grace: no || 30 or || 20 on a server figure" "\|\| ?30,|\|\| ?20,"
check "score.window_days: no 'last 30 days' in copy" "last 30 days"
check "orders.vendor_accept_timeout_minutes: no 'five minutes' promise" "Accept within five minutes"
check "orders.auto_decline_enabled: nothing says the order goes back to the platform" "goes back to the platform"
check "kyc.review_turnaround_text: no turnaround typed in code" "within a working day|takes a working day|take a day\.|Reviews usually take a|hear back within[^$]{0,4}a working"
check "support.response_time_text: no response promise typed in code" "responds in under|Usually answered fast"
check "billing.locked_features_when_lapsed: no four-feature list in copy" "priority dispatch and the featured listing"
check "market.eke_epoch_date: no epoch of the app's own" "MARKET_EPOCH|'2026-01-01'"
check "disputes.window_hours: no 48-hour floor" "hours > 0 \? hours : 48"
# The entry row's "you both get paid" and the drawer's "Your friend is credited
# too" are both inside a `> 0` branch now, so the gate looks for the sentence
# standing on its own rather than the words.
check "referral.*: no unconditional 'both credited' promise" "you are both credited|: ' Your friend is credited too\.'|both get paid'\s*;"

echo
if [ "$fails" -eq 0 ]; then
  echo "ALL CLEAR — no app carries a value wave A made a setting"
  exit 0
fi
echo "$fails PATTERN(S) STILL FOUND"
exit 1
