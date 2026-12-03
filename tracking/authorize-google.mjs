#!/usr/bin/env node
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";

// Manual Google consent only. Never prints tokens or overwrites the existing token.
const source = process.env.BANFF_GOOGLE_ENV,
  directory = process.env.BANFF_ATTRIBUTION_PRIVATE;
if (!source || !directory)
  throw Error(
    "Set BANFF_GOOGLE_ENV and BANFF_ATTRIBUTION_PRIVATE to private paths.",
  );
const config = {};
for (const line of (await readFile(source, "utf8")).split(/\r?\n/)) {
  const match = line.match(/^(?:export\s+)?(GOOGLE_[A-Z_]+)\s*=\s*(.*)$/);
  if (match) config[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
}
if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET)
  throw Error("Google client configuration missing.");
await mkdir(directory, { recursive: true, mode: 0o700 });
const state = randomBytes(32).toString("base64url"),
  redirect = "http://localhost:3000/oauth2callback";
const required = [
  "https://www.googleapis.com/auth/datamanager",
  "https://www.googleapis.com/auth/adwords",
];
const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
authorization.search = new URLSearchParams({
  client_id: config.GOOGLE_CLIENT_ID,
  redirect_uri: redirect,
  response_type: "code",
  scope: required.join(" "),
  access_type: "offline",
  prompt: "consent",
  state,
}).toString();
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost:3000");
  if (url.pathname !== "/oauth2callback") {
    response.writeHead(404);
    response.end("Not found");
    return;
  }
  const html = (status, text) => {
    response.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'",
    });
    response.end(
      '<!doctype html><meta charset="utf-8"><title>BanffBound authorization</title><p>' +
        text +
        "</p>",
    );
  };
  if (url.searchParams.get("state") !== state) {
    html(400, "Invalid authorization state.");
    return;
  }
  if (!url.searchParams.get("code")) {
    html(400, "Authorization was not completed. Return to Codex.");
    return;
  }
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: config.GOOGLE_CLIENT_ID,
        client_secret: config.GOOGLE_CLIENT_SECRET,
        code: url.searchParams.get("code"),
        grant_type: "authorization_code",
        redirect_uri: redirect,
      }),
    });
    const token = await tokenResponse.json();
    if (
      !tokenResponse.ok ||
      !token.refresh_token ||
      !required.every((scope) => String(token.scope).split(" ").includes(scope))
    )
      throw Error("GOOGLE_REQUIRED_SCOPES_NOT_GRANTED");
    const workerSecrets = {
      GOOGLE_CLIENT_ID: config.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: config.GOOGLE_CLIENT_SECRET,
      GOOGLE_REFRESH_TOKEN: token.refresh_token,
      GOOGLE_ADS_DEVELOPER_TOKEN: config.GOOGLE_ADS_DEVELOPER_TOKEN,
    };
    if (config.GOOGLE_ADS_LOGIN_CUSTOMER_ID)
      workerSecrets.GOOGLE_LOGIN_CUSTOMER_ID =
        config.GOOGLE_ADS_LOGIN_CUSTOMER_ID.replaceAll("-", "");
    await writeFile(
      join(directory, "google-worker-secrets.json"),
      JSON.stringify(workerSecrets),
      { mode: 0o600, flag: "wx" },
    );
    await writeFile(
      join(directory, "google-authorization-receipt.json"),
      JSON.stringify({
        completedAt: new Date().toISOString(),
        scopes: token.scope.split(" "),
      }),
      { mode: 0o600 },
    );
    html(
      200,
      "Google permission has been saved securely. Return to Codex to verify the account and enable commission imports.",
    );
    console.log(
      "Google authorization saved privately. No credentials printed.",
    );
    server.close();
  } catch {
    html(
      500,
      "Authorization could not be saved or required scopes were not granted. Return to Codex.",
    );
    console.log("Google authorization incomplete; no secrets printed.");
  }
});
server.listen(3000, "127.0.0.1", async () => {
  await writeFile(
    join(directory, "google-authorization-url.txt"),
    authorization.href,
    { mode: 0o600 },
  );
  console.log(
    "Authorization listener ready on localhost:3000; approval URL saved privately.",
  );
});
server.on("error", () => {
  console.log("Authorization listener could not start. Check port 3000.");
  process.exitCode = 1;
});
