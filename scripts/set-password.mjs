#!/usr/bin/env node
// Set (or reset) an admin's password straight in the database. Used once to give the owner a first password.
//   npm run set-password -- owner@example.com            (live database)
//   npm run set-password -- owner@example.com --local    (local test database)
// Add --owner to create the person as owner if they aren't in the admins list yet.
// The password is typed in hidden, or read from the ADMIN_PASSWORD environment variable.
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import readline from "node:readline";

const args = process.argv.slice(2);
const email = (args.find((a) => !a.startsWith("--")) || "").trim().toLowerCase();
const local = args.includes("--local");
const owner = args.includes("--owner");
if (!/^[^@\s'"]+@[^@\s'"]+\.[^@\s'"]+$/.test(email)) {
  console.error("Usage: npm run set-password -- <email> [--local] [--owner]");
  process.exit(1);
}

function ask(q) {
  if (process.env.ADMIN_PASSWORD) return Promise.resolve(process.env.ADMIN_PASSWORD);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.startsWith(q)) process.stdout.write(s); }; // hide what is typed
    rl.question(q, (a) => { rl.close(); process.stdout.write("\n"); resolve(a); });
  });
}

const pw = await ask("New password (at least 8 characters): ");
if (pw.length < 8) { console.error("Too short."); process.exit(1); }
if (!process.env.ADMIN_PASSWORD && (await ask("Type it again: ")) !== pw) { console.error("The two don't match."); process.exit(1); }

const ITER = 100000; // must not exceed what Cloudflare Workers allow (same format as src/lib/auth.ts)
const salt = randomBytes(16);
const hash = `pbkdf2$${ITER}$${salt.toString("base64")}$${pbkdf2Sync(pw, salt, ITER, 32, "sha256").toString("base64")}`;
const sql = `INSERT INTO admins (email, name, is_owner, password_hash) VALUES ('${email}', '', ${owner ? 1 : 0}, '${hash}')
  ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash;
  DELETE FROM sessions WHERE email = '${email}';`;

execFileSync("npx", ["wrangler", "d1", "execute", "rosenberg-farm", local ? "--local" : "--remote", "--command", sql], { stdio: "inherit" });
console.log(`Done. ${email} can now sign in at /admin with this password.`);
