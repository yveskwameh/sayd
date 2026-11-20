// Local testing only: a throwaway Google service account for the Google Play billing tests in run.mjs.
// Writes the public half to test/play-test-key.pem and adds PLAY_SERVICE_ACCOUNT, PLAY_API_URL and PLAY_TOKEN_URL
// (a stand-in for Google on port 8797) to .dev.vars. The real key lives only in GitHub secrets.
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
fs.writeFileSync(new URL("./play-test-key.pem", import.meta.url), publicKey.export({ type: "spki", format: "pem" }));
const vars = new URL("../.dev.vars", import.meta.url);
let text = fs.existsSync(vars) ? fs.readFileSync(vars, "utf8") : "";
text = text.replace(/^PLAY_(SERVICE_ACCOUNT|API_URL|TOKEN_URL)=.*\n?/gm, "");
const sa = { type: "service_account", client_email: "sayd-play@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
text = text.trimEnd() + `\nPLAY_SERVICE_ACCOUNT='${JSON.stringify(sa)}'\nPLAY_API_URL=http://127.0.0.1:8797\nPLAY_TOKEN_URL=http://127.0.0.1:8797/token\n`;
fs.writeFileSync(vars, text);
console.log("Test Play service account ready (public half in test/play-test-key.pem, the rest in .dev.vars).");
