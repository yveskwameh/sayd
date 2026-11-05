// "Works in the apps you already use": one sentence, said once, landing in different apps.
// Every app in Sayd has one writing style (Settings, per app); tone and sign-off belong to the style.
// So the result depends on the style the app is set to, exactly as in the app.

export type StyleId = 'instant' | 'polish' | 'structure';

export const SPOKEN = '{um} {so} can we push the design review to thursday because {uh} the client sent new copy and {I} I need {like} a day to fold it in';

// [[...]] marks what Sayd changed beyond taking words out. \n is a line break.
export const STYLES: Record<StyleId, { name: string; note: string; text: string }> = {
  instant: {
    name: 'Instant',
    note: 'Your words, minus the ums',
    text: 'Can we push the design review to Thursday because the client sent new copy and I need a day to fold it in.',
  },
  polish: {
    name: 'Polish',
    note: 'Formal tone, with your sign-off',
    text: '[[Could]] we push the design review to Thursday[[?]] [[The]] client sent new copy[[,]] and I need a day to fold it in.[[\n\nBest,\nSam]]',
  },
  structure: {
    name: 'Structure',
    note: 'Paragraphs and lists',
    text: 'Can we push the design review to Thursday[[?]][[\n\n]][[The]] client sent new copy[[,]] and I need a day to fold it in.',
  },
};

export const APPS: { id: string; name: string; style: StyleId }[] = [
  { id: 'gmail', name: 'Gmail', style: 'polish' },
  { id: 'slack', name: 'Slack', style: 'instant' },
  { id: 'claude', name: 'Claude', style: 'structure' },
  { id: 'chatgpt', name: 'ChatGPT', style: 'instant' },
  { id: 'whatsapp', name: 'WhatsApp', style: 'instant' },
  { id: 'cursor', name: 'Cursor', style: 'instant' },
];

// Named in plain text for search: the apps people use alongside dictation.
export const MORE = ['Outlook', 'Apple Mail', 'Notion', 'Google Docs', 'Linear', 'Figma', 'LinkedIn', 'X', 'Discord', 'Telegram', 'Messages', 'Notes', 'GitHub', 'VS Code'];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Result text as HTML: changes wrapped in <mark>, line breaks as <br>. */
export function html(text: string, marks = true) {
  return esc(text)
    .replace(/\[\[([\s\S]*?)\]\]/g, (_, m) => (marks ? `<mark>${m}</mark>` : m))
    .replace(/\n/g, '<br>');
}

/** The spoken line as HTML: filler in <s>. */
export function spokenHtml() {
  return esc(SPOKEN).replace(/\{(.*?)\}/g, '<s>$1</s>');
}

/** Plain result text, marks removed. */
export const plain = (text: string) => text.replace(/\[\[|\]\]/g, '');
