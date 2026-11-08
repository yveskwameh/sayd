// Section 6, "Ready in under a minute": the real first-run steps of the Mac and Windows apps.
// Mac (setup view, 5 Nov 2026): download, sign in with Google or an email code, allow two permissions
// (Microphone and Accessibility), then hold the talk key and talk. Windows (8 Nov 2026): the same, but Windows
// has no Accessibility permission, so only the microphone is allowed, and the talk key is Right Alt.
// The times are the target pace for the section's claim; Yves to time a real first run before launch.
export type Os = 'mac' | 'win';

export const SETUP: Record<Os, {
  file: string;
  allow: string;
  key: string;
  perms: string[];
  steps: { id: string; name: string; note: string; at: number }[];
}> = {
  mac: {
    file: 'Sayd for Mac',
    allow: 'Allow two things',
    key: 'option',
    perms: ['Microphone', 'Accessibility'],
    steps: [
      { id: 'download', name: 'Download Sayd', note: 'One small app for your Mac', at: 8 },
      { id: 'signin', name: 'Sign in', note: 'Google, or a 6-digit email code', at: 20 },
      { id: 'allow', name: 'Allow two things', note: 'Microphone and Accessibility', at: 38 },
      { id: 'talk', name: 'Hold your talk key and talk', note: 'Right Option, or any key you pick', at: 50 },
    ],
  },
  win: {
    file: 'Sayd for Windows',
    allow: 'Allow your microphone',
    key: 'alt',
    perms: ['Microphone'],
    steps: [
      { id: 'download', name: 'Download Sayd', note: 'One small app for your PC', at: 10 },
      { id: 'signin', name: 'Sign in', note: 'Google, or a 6-digit email code', at: 22 },
      { id: 'allow', name: 'Allow your microphone', note: 'The only thing Sayd asks for', at: 32 },
      { id: 'talk', name: 'Hold your talk key and talk', note: 'Right Alt, or any key you pick', at: 44 },
    ],
  },
};

export const SAY = '{um} hey team the demo is {uh} ready';
export const SET = 'Hey team, the demo is ready.';
