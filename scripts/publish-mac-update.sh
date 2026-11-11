#!/bin/bash
# Publishes a Mac update to everyone: download.getsayd.xyz/mac (Cloudflare R2, bucket sayd-downloads, folder mac).
# Installed copies find it within four hours (or at their next start), download it quietly, and install it with
# Restart to update or the next time Sayd quits (Sayd/Updates.swift, Sparkle).
#
#   ./scripts/publish-mac-update.sh dist/Sayd-1.0.4.dmg
#   NOTES="Faster polishing." IMPORTANT=1 ./scripts/publish-mac-update.sh dist/Sayd-1.0.4.dmg
#   MINIMUM=1.0.3 ./scripts/publish-mac-update.sh dist/Sayd-1.0.4.dmg     (copies older than 1.0.3 can't dictate)
#
# Use the signed and notarised dmg from make-dmg.sh (SIGN and NOTARY_PROFILE set). It also becomes the website's
# download: download.getsayd.xyz/mac/Sayd.dmg, a link that never changes.
#
# Once, before the first publish:
#   1. The update signing key: run Vendor/Sparkle/bin/generate_keys. It saves the private key in your Keychain and
#      prints the public key; put that in project.yml and Sayd/Info.plist as SUPublicEDKey, then build and archive.
#      Never share or commit the private key. Without the Keychain key, sign_update below stops.
#   2. The upload: the AWS command line tool (brew install awscli) with the R2 key the Windows workflow uses,
#      saved as a profile:  aws configure --profile sayd-r2   (region: auto, the key id and secret from Cloudflare)
#      and the R2 address:  export R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
#      (Cloudflare, R2, sayd-downloads, Settings, S3 API).
#   3. Clearing Cloudflare's saved copies after each publish (optional, but without it the script only warns):
#      a token that can purge the cache of getsayd.xyz, saved in your Keychain (reads the clipboard, then clears it):
#        security add-generic-password -U -a "$USER" -s sayd-cloudflare-purge -w "$(pbpaste)"; pbcopy < /dev/null
#      and the zone's id (Cloudflare dashboard, getsayd.xyz, Overview, right column, Zone ID):
#        export CF_ZONE_ID=<zone id>      (in ~/.zshrc, next to R2_ENDPOINT)

set -euo pipefail

DMG="${1:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SPARKLE="$ROOT/Vendor/Sparkle/bin"
BUCKET="sayd-downloads"
PROFILE="${AWS_PROFILE:-sayd-r2}"
BASE="https://download.getsayd.xyz/mac"

if [ -z "$DMG" ] || [ ! -f "$DMG" ]; then
  echo "Give the dmg to publish, for example: ./scripts/publish-mac-update.sh dist/Sayd-1.0.4.dmg"
  exit 1
fi
if [ -z "${R2_ENDPOINT:-}" ]; then
  echo "Set R2_ENDPOINT first: export R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com"
  exit 1
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "The AWS command line tool isn't installed. Run: brew install awscli"
  exit 1
fi

# The version inside the dmg.
MOUNT=$(mktemp -d)
hdiutil attach -nobrowse -readonly -mountpoint "$MOUNT" "$DMG" >/dev/null
trap 'hdiutil detach "$MOUNT" -quiet >/dev/null 2>&1 || true; rm -rf "$MOUNT"' EXIT
PLIST="$MOUNT/Sayd.app/Contents/Info.plist"
VERSION=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$PLIST")
BUILD=$(/usr/libexec/PlistBuddy -c "Print CFBundleVersion" "$PLIST")
KEY=$(/usr/libexec/PlistBuddy -c "Print SUPublicEDKey" "$PLIST" 2>/dev/null || true)
MIN_MACOS=$(/usr/libexec/PlistBuddy -c "Print LSMinimumSystemVersion" "$PLIST" 2>/dev/null || echo 14.0)
codesign --verify --deep --strict "$MOUNT/Sayd.app" || { echo "This Sayd.app isn't properly signed. Use the notarised build from make-dmg.sh."; exit 1; }
hdiutil detach "$MOUNT" -quiet; trap 'rm -rf "$MOUNT"' EXIT
if [ -z "$KEY" ]; then
  echo "This build has no SUPublicEDKey, so it could never install updates. Add the key (step 1 above) and archive again."
  exit 1
fi

echo "Publishing Sayd $VERSION (build $BUILD)..."

# Sparkle's signature: proves the download came from you. Uses the private key in your Keychain.
SIGNATURE=$("$SPARKLE/sign_update" "$DMG")   # sparkle:edSignature="..." length="..."

NOTES="${NOTES:-Fixes and improvements.}"
NAME="Sayd-$VERSION.dmg"
DATE=$(LC_ALL=C date -u "+%a, %d %b %Y %H:%M:%S +0000")
WORK=$(mktemp -d)

cat > "$WORK/appcast.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Sayd</title>
    <link>$BASE/appcast.xml</link>
    <item>
      <title>Sayd $VERSION</title>
      <pubDate>$DATE</pubDate>
      <sparkle:version>$BUILD</sparkle:version>
      <sparkle:shortVersionString>$VERSION</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>${MIN_MACOS}</sparkle:minimumSystemVersion>
      <description><![CDATA[$NOTES]]></description>
      <enclosure url="$BASE/$NAME" $SIGNATURE type="application/octet-stream"/>
    </item>
  </channel>
</rss>
XML

# update.json: an important release stays important for everyone older than it, like Windows.
LAST_IMPORTANT=$(curl -fsS "$BASE/update.json" 2>/dev/null | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("important",""))' 2>/dev/null || true)
if [ "${IMPORTANT:-}" = "1" ]; then LAST_IMPORTANT="$VERSION"; fi
/usr/bin/python3 - "$WORK/update.json" "$VERSION" "$LAST_IMPORTANT" "${MINIMUM:-}" <<'PY'
import json, sys
path, latest, important, minimum = sys.argv[1:5]
json.dump({"latest": latest, "important": important, "minimum": minimum}, open(path, "w"))
PY

S3=(aws --profile "$PROFILE" --endpoint-url "$R2_ENDPOINT")
# The download first, then the stable website link, then the feed files, so nobody is told about a file that isn't there yet.
"${S3[@]}" s3 cp "$DMG" "s3://$BUCKET/mac/$NAME"
"${S3[@]}" s3 cp "$DMG" "s3://$BUCKET/mac/Sayd.dmg" --cache-control "no-cache"
"${S3[@]}" s3 cp "$WORK/appcast.xml" "s3://$BUCKET/mac/appcast.xml" --cache-control "no-cache" --content-type "application/xml"
"${S3[@]}" s3 cp "$WORK/update.json" "s3://$BUCKET/mac/update.json" --cache-control "no-cache" --content-type "application/json"
rm -rf "$WORK"

# Cloudflare can keep serving the old feed files for a while after an upload (11 Nov 2026: update.json for a minute
# or two, appcast.xml until it was purged by hand). With MINIMUM set that locks older copies with no update to
# fetch, so the saved copies are cleared straight away, and the live files are checked before this script says Done.
CF_TOKEN=$(security find-generic-password -a "$USER" -s sayd-cloudflare-purge -w 2>/dev/null || true)
if [ -n "$CF_TOKEN" ] && [ -n "${CF_ZONE_ID:-}" ]; then
  if curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
      -H "Authorization: Bearer $CF_TOKEN" -H "Content-Type: application/json" \
      --data "{\"files\":[\"$BASE/appcast.xml\",\"$BASE/update.json\",\"$BASE/Sayd.dmg\"]}" | grep -q '"success": *true'; then
    echo "Cleared Cloudflare's saved copies of the feed files."
  else
    echo "WARNING: Cloudflare didn't clear its saved copies. Purge them by hand (see below)."
  fi
else
  echo "No Cloudflare token saved, so the saved copies weren't cleared automatically (set-up steps are at the top of this script)."
fi
unset CF_TOKEN

# What visitors really get now: both feed files must show this version. Tries for about two minutes.
LIVE=""
for _ in $(seq 1 12); do
  JSON_OK=$(curl -fsS "$BASE/update.json?check=$RANDOM" 2>/dev/null | grep -c "\"latest\": *\"$VERSION\"" || true)
  CAST_OK=$(curl -fsS "$BASE/appcast.xml?check=$RANDOM" 2>/dev/null | grep -c "<sparkle:shortVersionString>$VERSION<" || true)
  if [ "$JSON_OK" != "0" ] && [ "$CAST_OK" != "0" ]; then LIVE=1; break; fi
  sleep 10
done
if [ -z "$LIVE" ]; then
  echo ""
  echo "WARNING: the live feed files still show an older version. Until they change, nobody is offered $VERSION."
  echo "Purge them by hand: Cloudflare dashboard, getsayd.xyz, Caching, Configuration, Purge Cache, Custom Purge:"
  echo "  $BASE/appcast.xml"
  echo "  $BASE/update.json"
  echo "  $BASE/Sayd.dmg"
  echo ""
else
  echo "Checked live: appcast.xml and update.json both show $VERSION."
fi

# Keep the bucket small: only the newest versioned dmg stays (Yves, 11 Nov 2026). The appcast only ever offers
# the newest, and Sayd.dmg is the same file under the website's link.
"${S3[@]}" s3 ls "s3://$BUCKET/mac/" | awk '{print $4}' | /usr/bin/python3 -c '
import re, sys
names = [l.strip() for l in sys.stdin if re.fullmatch(r"Sayd-[0-9.]+\.dmg", l.strip())]
names.sort(key=lambda n: [int(x) for x in n[5:-4].split(".")])
print("\n".join(names[:-1]))' | while read -r old; do
  [ -n "$old" ] || continue
  "${S3[@]}" s3 rm "s3://$BUCKET/mac/$old"
done

echo "Done. Sayd $VERSION is live at $BASE/$NAME and $BASE/Sayd.dmg."
echo "Installed copies pick it up within four hours. Website: set MAC.url in web/src/data/download.ts to $BASE/Sayd.dmg if it isn't yet."
