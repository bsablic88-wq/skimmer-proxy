// server.js
import express from "express";
import fetch from "node-fetch";

const app = express();

// ----- Config -----
const PORT = process.env.PORT || 10000;
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN; // e.g. https://nevergreenpools.zendesk.com
const SKIMMER_BASE = process.env.SKIMMER_BASE || "https://publicapi.getskimmer.com";
const SKIMMER_COMPANY_ID = process.env.SKIMMER_COMPANY_ID;
const SKIMMER_API_KEY = process.env.SKIMMER_API_KEY;

// ----- CORS (for ZAF iframe preflight) -----
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOW_ORIGIN || "*");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Requested-With, Authorization, skimmer-company-id, skimmer-api-key"
  );
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.get("/", (_req, res) => res.type("text/plain").send("Skimmer proxy is up"));

// ----- Helpers -----
async function skimmerGet(path) {
  const url = `${SKIMMER_BASE.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
  const resp = await fetch(url, {
    headers: {
      "skimmer-company-id": SKIMMER_COMPANY_ID,
      "skimmer-api-key": SKIMMER_API_KEY,
      accept: "application/json",
    },
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!resp.ok) {
    const err = new Error(`Skimmer ${resp.status}`);
    err.status = resp.status;
    err.body = text.slice(0, 1000);
    throw err;
  }
  return json ?? {};
}

function normalize(detail) {
  if (detail && (detail.customer || detail.serviceLocation)) return detail; // already normalized
  const raw = detail || {};
  const customer = raw.customer || {};
  return {
    customer: {
      firstName: customer.first_name,
      lastName: customer.last_name,
      company: customer.company,
      customerCode: customer.code,
      billingAddress: customer.billing_address?.line1,
      billingCity: customer.billing_address?.city,
      billingState: customer.billing_address?.state,
      billingZip: customer.billing_address?.zip,
      mobilePhone1: customer.phones?.[0]?.number,
      mobilePhone1Label: customer.phones?.[0]?.label,
      mobilePhone2: customer.phones?.[1]?.number,
      mobilePhone2Label: customer.phones?.[1]?.label,
      homePhone: customer.home_phone,
      workPhone: customer.work_phone,
      email1: customer.emails?.[0],
      email2: customer.emails?.[1],
      email3: customer.emails?.[2],
      email4: customer.emails?.[3],
      tags: customer.tags,
      notes: customer.notes,
      firstServiceDate: customer.first_service_date,
    },
    serviceLocation: {
      address: raw.address?.line1,
      city: raw.address?.city,
      state: raw.address?.state,
      zip: raw.address?.zip,
      gateCode: raw.gate_code,
      dogsName: raw.dogs_name,
      rate: raw.rate,
      rateType: raw.rate_type,
      laborCost: raw.labor_cost,
      laborCostType: raw.labor_cost_type,
      minutesAtStop: raw.minutes_at_stop,
      notes: raw.notes,
    },
    routeAssignments: raw.routeAssignments || [],
    workOrders: raw.workOrders || [],
    recurringSchedules: raw.recurringSchedules || [],
    reminders: raw.reminders || [],
    links: raw.links || {},
  };
}

// ----- Route your app calls -----
app.get("/skimmer/customer", async (req, res) => {
  try {
    const { email, customerCode } = req.query;
    if (!email && !customerCode) {
      return res.status(400).json({ error: "email or customerCode is required" });
    }

    // Find service location by email or code
    const filters = [];
    if (email) filters.push(`Email,eq,${email}`);
    if (customerCode) filters.push(`Code,eq,${customerCode}`);
    const list = await skimmerGet(`ServiceLocations${filters.length ? `?Filters=${encodeURIComponent(filters.join(","))}` : ""}`);
    const items = list.items || list.Items || [];
    if (!items.length) return res.json({}); // not found

    const id = items[0].id || items[0].Id || items[0].ID;
    const detail = await skimmerGet(`ServiceLocations/${id}`);
    const data = normalize(detail);

    const firstService =
      data.customer?.firstServiceDate ||
      (data.workOrders || []).find(w => /new customer set up \(sop\)/i.test(w.workOrderType || w.type || ""))?.serviceDate ||
      null;

    const tech = (data.routeAssignments || [])[0]?.tech || (data.recurringSchedules || [])[0]?.tech || "";
    const rate = (data.serviceLocation?.rate ?? "").toString();
    const code = data.customer?.customerCode || "";

    res.setHeader("Cache-Control", "no-store");
    res.json({ ...data, firstServiceDate: firstService, tech, rate, customerCode: code });
  } catch (e) {
    res.status(e.status || 500).json({ error: String(e.message || "proxy_error"), status: e.status || 500, body: e.body });
  }
});

app.listen(PORT, () => console.log(`Skimmer proxy listening on :${PORT}`));
