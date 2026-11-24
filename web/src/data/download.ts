// Downloads for both systems. Every Download button on the site points to /download, which picks the visitor's
// system and shows the right buttons from here.
// Windows: the installer that GitHub publishes to Cloudflare R2 (download.getsayd.xyz). These links never change:
// each publish replaces the file, and installed copies update themselves.
// Mac: put the signed .dmg's address in `url` (and its version) when the first build is ready. While `url` is empty
// the page says the Mac download opens soon and offers an email instead, so no button ever leads nowhere.
export const WINDOWS = {
  url: 'https://download.getsayd.xyz/windows/Sayd-Setup-x64.exe',
  armUrl: 'https://download.getsayd.xyz/windows/Sayd-Setup-arm64.exe',
  requires: 'Windows 10 or 11',
};

export const MAC = {
  url: 'https://download.getsayd.xyz/mac/Sayd.dmg',
  version: '1.0.4',
  requires: 'macOS 14 or later',
};

/** Both requirements in one line, for notes under buttons. */
export const REQUIRES = `${MAC.requires}, or ${WINDOWS.requires}`;

/** @deprecated The Mac entry, under its old name. */
export const DOWNLOAD = MAC;
