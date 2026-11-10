#!/bin/bash
# Turns a release copy of Sayd.app into an installer: dist/Sayd-<version>.dmg
#
# Test installer (no Apple Developer membership):
#   ./scripts/make-dmg.sh                      uses ~/Desktop/Sayd.app
#   ./scripts/make-dmg.sh path/to/Sayd.app     uses another copy
#
# Real installer (after the membership, once the app itself is notarised in Xcode):
#   SIGN="Developer ID Application: Yves Kwameh Vonsaata (TEAMID)" NOTARY_PROFILE=sayd ./scripts/make-dmg.sh
#   SIGN signs the .dmg; NOTARY_PROFILE sends it to Apple and attaches Apple's approval.
#   Save the notary login once with:
#   xcrun notarytool store-credentials sayd --apple-id YOUR_APPLE_ID_EMAIL --team-id TEAMID
#   (it asks for an app-specific password, made at account.apple.com, Sign-In and Security)
#
# Crash report symbols: if the Sentry token is saved in your Keychain, this also sends the
# app's symbol files (dSYMs) to Sentry, so crashes show real function names and lines.
# Copy the token from Sentry, then save it once with (reads the clipboard, then clears it;
# don't type or paste it at a hidden prompt, which stops at 128 characters and cuts the token):
#   security add-generic-password -U -a "$USER" -s sayd-sentry-token -w "$(pbpaste)"; pbcopy < /dev/null
# And install the uploader once with:
#   brew install getsentry/tools/sentry-cli
# SKIP_SYMBOLS=1 skips this step.

set -euo pipefail

APP="${1:-$HOME/Desktop/Sayd.app}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -d "$APP" ]; then
  echo "Can't find $APP."
  echo "Make it first in Xcode: Product, Archive, then Distribute App, Custom, Copy App, saved to your Desktop."
  exit 1
fi
if ! command -v create-dmg >/dev/null 2>&1; then
  echo "create-dmg isn't installed. Run this once, then try again:"
  echo "  brew install create-dmg"
  exit 1
fi

VERSION=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$APP/Contents/Info.plist")
BUILD=$(/usr/libexec/PlistBuddy -c "Print CFBundleVersion" "$APP/Contents/Info.plist")
mkdir -p "$ROOT/dist"
DMG="$ROOT/dist/Sayd-$VERSION.dmg"
rm -f "$DMG"

echo "Making Sayd $VERSION (build $BUILD)..."

# create-dmg packs everything in a folder, so copy just the app into an empty one.
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -R "$APP" "$STAGE/"

ICON_ARGS=()
if [ -f "$APP/Contents/Resources/AppIcon.icns" ]; then
  ICON_ARGS=(--volicon "$APP/Contents/Resources/AppIcon.icns")
fi

# The window people see (option B2, Yves approved 10 Nov 2026): the Spoken rings pattern on Evergreen,
# "Drag Sayd into Applications.", Sayd on a lit tile and Applications on a dashed tile joined by a green arc,
# and "Easier Sayd than typed." under them. The picture is scripts/dmg/background.png (640 x 448) with a
# Retina copy (background@2x.png); macOS's tiffutil joins the two so the window is sharp on every screen.
# The icon positions below match the tiles drawn in the picture, so change both together.
BG_DIR="$ROOT/scripts/dmg"
BG_TMP=$(mktemp -d); BG="$BG_TMP/background.tiff"
tiffutil -cathidpicheck "$BG_DIR/background.png" "$BG_DIR/background@2x.png" -out "$BG" >/dev/null

create-dmg \
  --volname "Sayd" \
  ${ICON_ARGS[@]+"${ICON_ARGS[@]}"} \
  --background "$BG" \
  --window-pos 200 120 \
  --window-size 640 448 \
  --icon-size 112 \
  --text-size 12 \
  --icon "Sayd.app" 168 214 \
  --hide-extension "Sayd.app" \
  --app-drop-link 472 214 \
  "$DMG" "$STAGE"
rm -rf "$BG_TMP"

if [ -n "${SIGN:-}" ]; then
  echo "Signing the installer..."
  codesign --sign "$SIGN" --timestamp "$DMG"
fi

if [ -n "${NOTARY_PROFILE:-}" ]; then
  echo "Sending it to Apple to check (usually a few minutes)..."
  xcrun notarytool submit "$DMG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG"
fi

# Send the symbol files for this exact build to Sentry. Xcode keeps them in the archive,
# not in the exported app, so find the newest archive with the same version and build.
if [ -z "${SKIP_SYMBOLS:-}" ]; then
  TOKEN=$(security find-generic-password -s sayd-sentry-token -w 2>/dev/null || true)
  if [ -z "$TOKEN" ]; then
    echo "No Sentry token in your Keychain, so crash symbols weren't sent (see the top of this script)."
  elif ! command -v sentry-cli >/dev/null 2>&1; then
    echo "sentry-cli isn't installed, so crash symbols weren't sent. Run: brew install getsentry/tools/sentry-cli"
  else
    ARCHIVE=""
    while IFS= read -r -d '' A; do
      AV=$(/usr/libexec/PlistBuddy -c "Print ApplicationProperties:CFBundleShortVersionString" "$A/Info.plist" 2>/dev/null || true)
      AB=$(/usr/libexec/PlistBuddy -c "Print ApplicationProperties:CFBundleVersion" "$A/Info.plist" 2>/dev/null || true)
      if [ "$AV" = "$VERSION" ] && [ "$AB" = "$BUILD" ] && [ -d "$A/dSYMs" ]; then ARCHIVE="$A"; fi
    done < <(find "$HOME/Library/Developer/Xcode/Archives" -maxdepth 2 -name "Sayd*.xcarchive" -print0 2>/dev/null | xargs -0 ls -dtr 2>/dev/null | tr '\n' '\0')
    if [ -z "$ARCHIVE" ]; then
      echo "Couldn't find the Xcode archive for $VERSION ($BUILD), so crash symbols weren't sent."
    else
      echo "Sending crash symbols to Sentry..."
      SENTRY_AUTH_TOKEN="$TOKEN" sentry-cli debug-files upload \
        --org sayd-uo --project sayd-mac --include-sources --wait "$ARCHIVE/dSYMs" \
        || echo "Sending the symbols failed. The installer is still fine; run the script again later to retry."
    fi
  fi
fi

echo ""
echo "Done: $DMG"
echo "Size: $(du -h "$DMG" | cut -f1)"
