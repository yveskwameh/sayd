// Local testing only: a throwaway App Store Connect In-App Purchase key for the App Store billing tests in run.mjs.
// Writes the public half to test/appstore-test-key.pem and adds APPSTORE_PRIVATE_KEY, APPSTORE_KEY_ID,
// APPSTORE_ISSUER_ID and APPSTORE_API_URL (a stand-in for Apple's App Store Server API on port 8796) to .dev.vars.
// The real key comes from App Store Connect and lives only in GitHub secrets.
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
fs.writeFileSync(new URL("./appstore-test-key.pem", import.meta.url), publicKey.export({ type: "spki", format: "pem" }));
const vars = new URL("../.dev.vars", import.meta.url);
let text = fs.existsSync(vars) ? fs.readFileSync(vars, "utf8") : "";
text = text.replace(/^APPSTORE_PRIVATE_KEY=.*?(?:\n-----END PRIVATE KEY-----"?)?\n?/ms, "").replace(/^APPSTORE_(KEY_ID|ISSUER_ID|API_URL)=.*\n?/gm, "");
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).trim();
text = text.trimEnd() + `\nAPPSTORE_PRIVATE_KEY="${pem}"\nAPPSTORE_KEY_ID=ASCTEST123\nAPPSTORE_ISSUER_ID=issuer-test\nAPPSTORE_API_URL=http://127.0.0.1:8796\n`;
fs.writeFileSync(vars, text);
console.log("Test App Store key ready (public half in test/appstore-test-key.pem, the rest in .dev.vars).");
