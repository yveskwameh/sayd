// The Mac download. Put the signed .dmg's address in `url` (and its version) when the first build is ready,
// and every Download page button points to it. While `url` is empty the page says the download opens soon
// and offers an email instead, so no button ever leads nowhere.
export const DOWNLOAD = {
  url: '',
  version: '',
  requires: 'macOS 26 or later',
};
