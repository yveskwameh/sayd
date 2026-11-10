// Local testing only: makes a throwaway Sign in with Apple key for the Apple tests in run.mjs.
// Writes the public half to test/apple-test-key.pem and adds APPLE_PRIVATE_KEY and APPLE_KEY_ID to .dev.vars.
// Never use this for the real key (that one comes from developer.apple.com and lives only in GitHub secrets).
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
fs.writeFileSync(new URL("./apple-test-key.pem", import.meta.url), publicKey.export({ type: "spki", format: "pem" }));
const vars = new URL("../.dev.vars", import.meta.url);
let text = fs.existsSync(vars) ? fs.readFileSync(vars, "utf8") : "";
text = text.replace(/^APPLE_PRIVATE_KEY=.*?(?:\n-----END PRIVATE KEY-----"?)?\n?/ms, "").replace(/^APPLE_KEY_ID=.*\n?/m, "");
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).trim();
text = text.trimEnd() + `\nAPPLE_PRIVATE_KEY="${pem}"\nAPPLE_KEY_ID=TESTKEY123\n`;
fs.writeFileSync(vars, text);
console.log("Test Apple key ready (public half in test/apple-test-key.pem, private half in .dev.vars).");
