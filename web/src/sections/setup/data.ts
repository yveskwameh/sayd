// Section 6, "Ready in under a minute": the real first-run steps of the Mac app (setup view, 5 Nov 2026).
// Download, sign in with Google or an email code, allow the two permissions (Microphone and Accessibility),
// then hold the talk key and talk. The times are the target pace for the section's claim; Yves to time a
// real first run before launch.
export const STEPS = [
  { id: 'download', name: 'Download Sayd', note: 'One small app for your Mac', at: 8 },
  { id: 'signin', name: 'Sign in', note: 'Google, or a 6-digit email code', at: 20 },
  { id: 'allow', name: 'Allow two things', note: 'Microphone and Accessibility', at: 38 },
  { id: 'talk', name: 'Hold your talk key and talk', note: 'Right Option, or any key you pick', at: 50 },
];
export const SAY = '{um} hey team the demo is {uh} ready';
export const SET = 'Hey team, the demo is ready.';
export const PERMS = ['Microphone', 'Accessibility'];
