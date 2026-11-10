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
if ! command -v dmgbuild >/dev/null 2>&1; then
  echo "dmgbuild isn't installed. Run these once, then try again:"
  echo "  brew install pipx && pipx ensurepath"
  echo "  pipx install dmgbuild"
  echo "  (then close Terminal and open it again)"
  exit 1
fi

VERSION=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$APP/Contents/Info.plist")
BUILD=$(/usr/libexec/PlistBuddy -c "Print CFBundleVersion" "$APP/Contents/Info.plist")
mkdir -p "$ROOT/dist"
DMG="$ROOT/dist/Sayd-$VERSION.dmg"
rm -f "$DMG"

echo "Making Sayd $VERSION (build $BUILD)..."


# The window people see (option B2, Yves approved 10 Nov 2026): the Spoken rings pattern on Evergreen,
# "Drag Sayd into Applications.", Sayd on a lit tile and Applications on a dashed tile joined by a green arc,
# and "Easier Sayd than typed." under them. dmgbuild writes the window straight into the dmg (no Finder
# automation, which newer macOS versions half ignore). Layout: scripts/dmg/settings.py. Picture:
# scripts/dmg/background.png (640 x 448) plus background@2x.png, joined for Retina screens by dmgbuild.
dmgbuild -s "$ROOT/scripts/dmg/settings.py" \
  -D app="$APP" \
  -D bg="$ROOT/scripts/dmg/background.png" \
  -D volicon="$APP/Contents/Resources/AppIcon.icns" \
  "Sayd" "$DMG"

# Check the app inside the installer the same strict way publish-mac-update.sh does, before Apple's check,
# so a problem shows up here and not at publish time.
CHECK_MNT=$(mktemp -d)
hdiutil attach -nobrowse -readonly -mountpoint "$CHECK_MNT" "$DMG" >/dev/null 2>&1
if ! codesign --verify --deep --strict "$CHECK_MNT/Sayd.app"; then
  hdiutil detach "$CHECK_MNT" -quiet || true
  echo "The Sayd.app inside the installer fails the strict signature check (see the line above), so it stops here."
  exit 1
fi
hdiutil detach "$CHECK_MNT" -quiet || true
echo "Signature check inside the installer: OK"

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
