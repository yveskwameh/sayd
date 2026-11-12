#!/bin/bash
# Publishes an Android update to everyone on the direct build: download.getsayd.xyz/android (Cloudflare R2, bucket
# sayd-downloads, folder android). Installed copies find it within four hours (or 15 seconds after Sayd opens),
# download it quietly, check it, and install it when the person taps Update (by itself on Android 12 and up after
# the first time). The Mac's scripts/publish-mac-update.sh, for Android.
#
#   ./android/scripts/publish-android-update.sh 0.0.5 5
#   NOTES="Faster polishing." IMPORTANT=1 ./android/scripts/publish-android-update.sh 0.0.5 5
#   MINIMUM=4 ./android/scripts/publish-android-update.sh 0.0.5 5      (copies older than build 4 can't dictate)
#
# The two numbers: the version people see (0.0.5) and the build number Android compares (5). The build number must
# go up by at least one every release, and never come down.
#
# It also becomes the website's download: download.getsayd.xyz/android/Sayd.apk, a link that never changes.
#
# Once, before the first publish:
#   1. The upload key (keep it forever, with a backup: every update must be signed with it):
#        keytool -genkeypair -v -keystore ~/Keys/sayd-upload.jks -alias sayd -keyalg RSA -keysize 4096 -validity 10000
#      Then in ~/.gradle/gradle.properties (on this Mac only, never in the repo):
#        SAYD_KEYSTORE=/Users/<you>/Keys/sayd-upload.jks
#        SAYD_KEYSTORE_PASSWORD=...
#        SAYD_KEY_ALIAS=sayd
#        SAYD_KEY_PASSWORD=...
#   2. The upload and the cache purge: the same aws profile (sayd-r2), R2_ENDPOINT, Keychain token and CF_ZONE_ID as
#      the Mac script (see the top of scripts/publish-mac-update.sh).

set -euo pipefail

VERSION="${1:-}"
CODE="${2:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ANDROID="$ROOT/android"
BUCKET="sayd-downloads"
PROFILE="${AWS_PROFILE:-sayd-r2}"
BASE="https://download.getsayd.xyz/android"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
APKSIGNER=$(ls -d "$SDK"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1)

if [ -z "$VERSION" ] || [ -z "$CODE" ]; then
  echo "Give the version and the build number, for example: ./android/scripts/publish-android-update.sh 0.0.5 5"
  exit 1
fi
if [ -z "${R2_ENDPOINT:-}" ]; then
  echo "Set R2_ENDPOINT first: export R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com"
  exit 1
fi
command -v aws >/dev/null 2>&1 || { echo "The AWS command line tool isn't installed. Run: brew install awscli"; exit 1; }
grep -q "^SAYD_KEYSTORE=" "$HOME/.gradle/gradle.properties" 2>/dev/null || { echo "No upload key set up yet (step 1 above)."; exit 1; }

# The live build number must go up, or no installed copy would ever take this release.
LIVE_CODE=$(curl -fsS "$BASE/update.json" 2>/dev/null | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("code",0))' 2>/dev/null || echo 0)
if [ "$CODE" -le "$LIVE_CODE" ]; then
  echo "Build $CODE isn't newer than the live build $LIVE_CODE. Use $((LIVE_CODE + 1)) or more."
  exit 1
fi

echo "Building Sayd $VERSION (build $CODE) for Android..."
export JAVA_HOME="${JAVA_HOME:-$HOME/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home}"
(cd "$ANDROID" && ./gradlew -q :app:assembleDirectRelease -PsaydVersionCode="$CODE" -PsaydVersionName="$VERSION")
APK="$ANDROID/app/build/outputs/apk/direct/release/app-direct-release.apk"
[ -f "$APK" ] || { echo "The release build didn't produce an APK. Is the upload key set up (step 1)?"; exit 1; }
"$APKSIGNER" verify "$APK" || { echo "This APK isn't properly signed."; exit 1; }
echo "Signed by: $("$APKSIGNER" verify --print-certs "$APK" | grep -m1 'SHA-256 digest' | cut -d: -f2 | xargs)"

NAME="sayd-$VERSION.apk"
SHA=$(shasum -a 256 "$APK" | cut -d' ' -f1)
NOTES="${NOTES:-Fixes and improvements.}"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# update.json: an important release stays important for everyone older than it, like the Mac and Windows.
LAST_IMPORTANT=$(curl -fsS "$BASE/update.json" 2>/dev/null | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("important",0))' 2>/dev/null || echo 0)
if [ "${IMPORTANT:-}" = "1" ]; then LAST_IMPORTANT="$CODE"; fi
/usr/bin/python3 - "$WORK/update.json" "$VERSION" "$CODE" "$NAME" "$SHA" "$NOTES" "$LAST_IMPORTANT" "${MINIMUM:-0}" <<'PY'
import json, sys
path, version, code, name, sha, notes, important, minimum = sys.argv[1:9]
json.dump({"version": version, "code": int(code), "apk": name, "sha256": sha, "notes": notes,
           "important": int(important or 0), "minimum": int(minimum or 0)}, open(path, "w"))
PY

S3=(aws --profile "$PROFILE" --endpoint-url "$R2_ENDPOINT")
# The download first, then the stable website link, then update.json, so nobody is told about a file that isn't there yet.
"${S3[@]}" s3 cp "$APK" "s3://$BUCKET/android/$NAME" --content-type "application/vnd.android.package-archive"
"${S3[@]}" s3 cp "$APK" "s3://$BUCKET/android/Sayd.apk" --cache-control "no-cache" --content-type "application/vnd.android.package-archive"
"${S3[@]}" s3 cp "$WORK/update.json" "s3://$BUCKET/android/update.json" --cache-control "no-cache" --content-type "application/json"

CF_TOKEN=$(security find-generic-password -a "$USER" -s sayd-cloudflare-purge -w 2>/dev/null || true)
if [ -n "$CF_TOKEN" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
    -H "Authorization: Bearer $CF_TOKEN" -H "Content-Type: application/json" \
    --data "{\"files\":[\"$BASE/update.json\",\"$BASE/Sayd.apk\"]}" | grep -q '"success": *true' \
    && echo "Cleared Cloudflare's saved copies of update.json and Sayd.apk." \
    || echo "WARNING: Cloudflare didn't clear its saved copies. Purge $BASE/update.json and $BASE/Sayd.apk by hand."
else
  echo "No Cloudflare token saved, so the saved copies weren't cleared automatically."
fi
unset CF_TOKEN

LIVE=""
for _ in $(seq 1 12); do
  if curl -fsS "$BASE/update.json?check=$RANDOM" 2>/dev/null | grep -q "\"code\": *$CODE[,}]"; then LIVE=1; break; fi
  sleep 10
done
if [ -z "$LIVE" ]; then
  echo "WARNING: the live update.json still shows an older build. Until it changes, nobody is offered $VERSION."
  exit 1
fi
echo "Done. Sayd $VERSION (build $CODE) is live: $BASE/$NAME"
