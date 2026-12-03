#!/usr/bin/env node
import { readFile } from "node:fs/promises";

// Keep account receipts and this secret file outside the public repository.
const endpoint = "https://banffbound-attribution.jack-de7.workers.dev";
const keyFile = process.env.BANFF_ATTRIBUTION_SECRETS;
if (!keyFile)
  throw Error(
    "Set BANFF_ATTRIBUTION_SECRETS to the private worker-secrets.json file.",
  );
const { ADMIN_TOKEN } = JSON.parse(await readFile(keyFile, "utf8"));
if (!ADMIN_TOKEN) throw Error("Missing private ADMIN_TOKEN.");
const operation = process.argv[2] || "summary";
async function request(path, data = {}) {
  const response = await fetch(endpoint + "/v1/admin/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + ADMIN_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(
      "Attribution request failed: " + (result.error || response.status),
    );
  return result;
}
if (operation === "bookings") {
  const file = process.argv[3];
  if (!file) throw Error("Provide a private JSON file with a bookings array.");
  const input = JSON.parse(await readFile(file, "utf8"));
  if (!Array.isArray(input.bookings)) throw Error("Expected bookings array.");
  const allowed = new Set([
    "partner",
    "bookingId",
    "reference",
    "status",
    "commission",
    "currency",
    "bookedAt",
    "travelAt",
  ]);
  for (const row of input.bookings)
    if (Object.keys(row).some((k) => !allowed.has(k)))
      throw Error(
        "Unexpected booking fields; exclude traveler details, sale totals and all ad identifiers.",
      );
  for (let index = 0; index < input.bookings.length; index += 100)
    console.log(
      JSON.stringify(
        await request("bookings", {
          bookings: input.bookings.slice(index, index + 100),
        }),
      ),
    );
  console.log(JSON.stringify(await request("process")));
} else if (operation === "process" || operation === "summary")
  console.log(JSON.stringify(await request(operation)));
else throw Error("Use bookings, process or summary.");
