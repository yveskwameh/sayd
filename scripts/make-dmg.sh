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

# The window people see: Sayd on the left, an Applications shortcut on the right.
create-dmg \
  --volname "Sayd" \
  ${ICON_ARGS[@]+"${ICON_ARGS[@]}"} \
  --window-size 560 340 \
  --icon-size 112 \
  --icon "Sayd.app" 150 160 \
  --hide-extension "Sayd.app" \
  --app-drop-link 410 160 \
  "$DMG" "$STAGE"

if [ -n "${SIGN:-}" ]; then
  echo "Signing the installer..."
  codesign --sign "$SIGN" --timestamp "$DMG"
fi

if [ -n "${NOTARY_PROFILE:-}" ]; then
  echo "Sending it to Apple to check (usually a few minutes)..."
  xcrun notarytool submit "$DMG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG"
fi

echo ""
echo "Done: $DMG"
echo "Size: $(du -h "$DMG" | cut -f1)"
