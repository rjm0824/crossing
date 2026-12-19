#!/usr/bin/env bash
# ---------- Beta replaces next (docs/promote-plan.md, step 1) ----------
# Rebuilds next/ from beta/ and changes it back to the preview's own names, so
# the helm iPad and RJ's phone (which run /next/) get every beta feature and
# keep what /next/ saved on them.
#
#   bash tools/promote-beta-to-next.sh 2026-12-18-n1
#
# The argument is next/'s new version (next/sw.js VERSION and next/version.json).
# Use a new one each run (n1, n2, ...) so phones swap the whole saved copy.
# Fine to run again after more beta pull requests merge: next/ is always
# rebuilt from scratch from beta/ plus the next-only files in
# tools/promote/next-only/ (the one-time data migration and its checks).
#
# Never touches the live index.html, original/, tracker/ or tracker-service/.
# Undo: git checkout -- next/  (or revert the pull request).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

VERSION="${1:-}"
if ! printf '%s' "$VERSION" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}-n[0-9a-z]+$'; then
  echo "Usage: bash tools/promote-beta-to-next.sh 2026-12-18-n1   (a new version each run)" >&2
  exit 2
fi
TAG=$(printf '%s' "$VERSION" | tr -d '-')          # ?v= tag for next's scripts and styles
EXTRA=tools/promote/next-only
[ -d beta ] && [ -f beta/sw.js ] || { echo "beta/ (with beta/sw.js) not found" >&2; exit 1; }
[ -d "$EXTRA" ] || { echo "$EXTRA not found" >&2; exit 1; }

echo "1. Copying beta/ over next/ (next/ is rebuilt from scratch)"
rm -rf next
cp -R beta next
cp -R "$EXTRA"/. next/

echo "2. Renaming beta's names to the preview's own names"
# The order matters: the specific names first, then the plain word "beta".
# Each rule: perl substitution | what it is for (printed in the summary).
RULES=(
  's{does not let it touch /next/}{does not let it touch the other preview copy}g|service worker comment'
  's{cx:beta:crossDay}{crossDay}g|day picked on the Plan page: next/'"'"'s own name crossDay'
  's{cx:beta:crossDep}{crossDep}g|saved departure time: next/'"'"'s own name crossDep'
  's{cx:beta:goday-ticks}{goday-ticks}g|go-day checklist ticks: next/'"'"'s own name goday-ticks'
  's{cx:beta:}{cx:next:}g|saved names cx:beta: -> cx:next:'
  's{cx-beta-app-}{cx-next-app-}g|saved copy for no signal (cache) cx-beta-app- -> cx-next-app-'
  's{cx-beta}{cx-next}g|photo store (IndexedDB) cx-beta -> cx-next'
  's{BETA · trying new features, not the crossing copy}{PREVIEW · test copy, not the live page}g|banner text'
  's{BETA · Test version of the tracking page}{PREVIEW · Test version of the tracking page}g|family page banner text (Batch 13)'
  's{BETA · }{PREVIEW · }g|page titles BETA · -> PREVIEW ·'
  's{background:#6d28d9;color:#fff}{background:#f2b33d;color:#231700}g|banner colour violet -> amber'
  's{\\/beta\\/}{\\/next\\/}g|path tests \/beta\/ -> \/next\/'
  's{/beta/}{/next/}g|paths /beta/ -> /next/'
  's{\(beta test copy\)}{(preview test copy)}g|float plan footer'
  's{Beta opens even with no signal}{The preview opens even with no signal}g|Menu: saved-copy line'
  's{Open beta once with signal}{Open the preview once with signal}g|Menu: saved-copy line'
  's{save beta for no signal}{save the preview for no signal}g|Menu: saved-copy line'
  's{Crossing beta//}{Crossing preview//}g|calendar file maker name'
  's{\bBETA\b}{PREVIEW}g|any other BETA (comments)'
  's{\bBeta\b}{Next}g|any other Beta (comments)'
  's{\bbeta\b}{next}g|any other beta (comments, test paths like beta/live.html)'
)
FILES=$(find next -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.json' \) | sort)
for r in "${RULES[@]}"; do
  expr="${r%%|*}"; what="${r#*|}"
  # -pi writes each file back; the count of changes goes to stderr.
  n=$(perl -pi -e '$n += ('"$expr"') || 0; END { print STDERR ($n + 0) }' $FILES 2>&1 >/dev/null)
  printf '   %5s  %s\n' "$n" "$what"
done

echo "3. Version $VERSION (next/sw.js, next/version.json) and ?v=$TAG on every script and style"
perl -pi -e "s/^var VERSION = '[^']*';/var VERSION = '$VERSION';/" next/sw.js
printf '{"version": "%s"}\n' "$VERSION" > next/version.json
for f in next/*.html; do perl -pi -e "s/((?:js|css)\\/[A-Za-z0-9_.-]+\\.(?:js|css))\\?v=[0-9a-z]+/\$1?v=$TAG/g" "$f"; done

echo "4. The one-time data migration (js/migrate.js) loads first on every captain page"
grep -q "'js/migrate.js'" next/sw.js || perl -pi -e "s/^(  'js\\/active-route\\.js',)/  'js\\/migrate.js', \$1/" next/sw.js
n=0
for f in next/*.html; do
  case "$(basename "$f")" in family.html) continue;; esac   # the followers' page saves nothing
  grep -q 'js/migrate.js' "$f" && continue
  # First script on the page: straight after <head>'s charset line, before anything reads saved data.
  perl -0pi -e "s/(<meta charset=[^>]*>\\n)/\$1<script src=\"js\\/migrate.js?v=$TAG\"><\\/script>\\n/" "$f"
  grep -q 'js/migrate.js' "$f" && n=$((n + 1)) || { echo "FAIL  could not add js/migrate.js to $f" >&2; exit 1; }
done
echo "   js/migrate.js added to $n pages"

echo "5. Leftover checks"
fail=0
leftover() { # pattern, what
  local hits; hits=$(grep -rnP "$1" next 2>/dev/null || true)
  if [ -n "$hits" ]; then echo "FAIL  leftover $2 in next/:"; printf '%s\n' "$hits" | head -10; fail=1; else echo "PASS  no $2"; fi
}
leftover 'cx:beta:' '"cx:beta:" saved names'
leftover 'cx-beta' '"cx-beta" cache or photo-store names'
leftover '/beta/|\\/beta\\/' '"/beta/" paths'
leftover '(?i)\bbeta\b' 'word "beta" (banner, titles, test hooks gated on beta)'
leftover '#6d28d9' 'violet BETA banner colour'
leftover 'cx:next:(crossDay|crossDep|goday-ticks)' 'renamed day, departure or go-day names (next/ keeps crossDay, crossDep, goday-ticks)'
swv=$(grep -o "^var VERSION = '[^']*'" next/sw.js | sed "s/^var VERSION = '//; s/'$//")
[ "$swv" = "$VERSION" ] && echo "PASS  next/sw.js VERSION = $VERSION" || { echo "FAIL  next/sw.js VERSION is '$swv'"; fail=1; }
grep -q "^var CACHE = 'cx-next-app-' + VERSION;" next/sw.js && echo "PASS  cache name cx-next-app-$VERSION" || { echo "FAIL  cache name in next/sw.js"; fail=1; }
for f in next/*.html; do
  case "$(basename "$f")" in family.html) continue;; esac
  first=$(grep -o '<script src="[^"]*"' "$f" | head -1)
  case "$first" in *js/migrate.js*) ;; *) echo "FAIL  $f: js/migrate.js is not the first script ($first)"; fail=1;; esac
done
for f in next/*.html; do
  # setup.html's banner is drawn by js/onboard.js.
  [ "$(basename "$f")" = setup.html ] && f=next/js/onboard.js
  want='PREVIEW · test copy, not the live page'; [ "$(basename "$f")" = family.html ] && want='PREVIEW · Test version of the tracking page'
  grep -q "$want" "$f" || { echo "FAIL  $f has no PREVIEW banner"; fail=1; }
done
for f in next/js/*.js next/sw.js; do node --check "$f" || { echo "FAIL  $f does not load"; fail=1; }; done
for s in tracker/ tracker-service/ original/ index.html; do
  if ! git diff --quiet -- "$s" 2>/dev/null; then echo "FAIL  $s changed (this script must never touch it)"; fail=1; fi
done
if [ $fail -ne 0 ]; then echo "Some leftover checks FAILED: next/ is not ready (fix the rules above, then run again)."; exit 1; fi
echo "Done. next/ is beta with the preview's names, version $VERSION."
echo "Next: node --test next/test/trip.test.js next/test/migrate.test.js; bash .claude/pr-check/check.sh"
