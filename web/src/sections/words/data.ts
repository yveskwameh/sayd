// Section 3, "What it does to your words": one small before-and-after per thing Sayd fixes.
// raw: what was said ({word} = filler that falls out). clean: what lands in the app.
export const DEMOS = [
  { id: 'filler', name: 'Filler', raw: '{um} so I {I} think we should {uh} {like} ship it today', clean: 'So I think we should ship it today.' },
  { id: 'fix', name: 'Corrections', raw: 'lets meet at three no wait four', clean: "Let's meet at four." },
  { id: 'punct', name: 'Punctuation', raw: 'ok so the plan is simple we ship friday then we rest', clean: 'Okay, so the plan is simple. We ship Friday, then we rest.' },
  { id: 'dict', name: 'Your words', raw: 'send the deck to a kin tune day at pay stack', clean: 'Send the deck to Akintunde at Paystack.', note: 'Akintunde and Paystack are in your Dictionary' },
  { id: 'pidgin', name: 'Pidgin', raw: 'abeg tell them say i go late small', clean: "Please tell them I'll be a little late." },
];
