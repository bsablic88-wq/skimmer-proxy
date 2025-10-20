import express from "express";
import fetch from "node-fetch";

const app = express();
const PORT = process.env.PORT || 8080;

// Skimmer public API
const SKIMMER_BASE = process.env.SKIMMER_BASE || "https://publicapi.getskimmer.com";

// Required auth (set these in your hosting provider env vars)
const COMPANY_ID = process.env.SKIMMER_COMPANY_ID;
const API_KEY = process.env.SKIMMER_API_KEY;

// Optional CORS allowlist: set ALLOW_ORIGIN to your Zendesk subdomain origin, e.g. https://yourdomain.zendesk.com
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || "*";

if (!COMPANY_ID || !API_KEY) {
  console.error("Missing SKIMMER_COMPANY_ID or SKIMMER_API_KEY");
}

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOW_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

function authHeaders() {
  return {
    "skimmer-api-key": API_KEY,
    "skimmer-company-id": COMPANY_ID,
    "Accept": "application/json",
  };
}

// Normalize Skimmer responses into the shape used by the app
function normalize(raw) {
  const customer = raw.customer || {};
  const svc = raw.service_location || raw.serviceLocation || {};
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
      firstServiceDate: customer.first_service_date
    },
    serviceLocation: {
      address: svc.address?.line1,
      city: svc.address?.city,
      state: svc.address?.state,
      zip: svc.address?.zip,
      gateCode: svc.gate_code,
      dogsName: svc.dogs_name,
      rate: svc.rate,
      rateType: svc.rate_type,
      laborCost: svc.labor_cost,
      laborCostType: svc.labor_cost_type,
      minutesAtStop: svc.minutes_at_stop,
      notes: svc.notes
    },
    routeAssignments: (raw.route_assignments||raw.routeAssignments||[]).map(r => ({
      tech: r.tech_name || r.tech,
      dayOfWeek: r.day_of_week || r.dayOfWeek,
      stopAfter: r.stop_after || r.stopAfter,
      skipWeeks: r.skip_weeks || r.skipWeeks
    })),
    workOrders: (raw.work_orders||raw.workOrders||[]).map(w => ({
      workOrderType: w.type || w.workOrderType,
      serviceDate: w.service_date || w.serviceDate,
      estimatedMinutes: w.estimated_minutes || w.estimatedMinutes,
      scheduledTime: w.scheduled_time || w.scheduledTime
    })),
    recurringSchedules: (raw.recurring_schedules||raw.recurringSchedules||[]).map(w => ({
      workOrderType: w.type || w.workOrderType,
      tech: w.tech_name || w.tech,
      lastFinishedDate: w.last_finished_date || w.lastFinishedDate
    })),
    reminders: (raw.reminders||[]).map(w => ({
      workOrderType: w.type || w.workOrderType,
      lastFinishedDate: w.last_finished_date || w.lastFinishedDate
    })),
    links: raw.links || {}
  };
}

app.get("/skimmer/customer", async (req, res) => {
  const { email, customerCode, phone } = req.query;
  try {
    // Use the ServiceLocations endpoint with Filters; adjust to your tenant's field names as needed.
    const url = new URL(`${SKIMMER_BASE}/ServiceLocations`);
    const filters = [];
    if (customerCode) filters.push(`CustomCode,eq,${customerCode}`);
    if (email)       filters.push(`Email,eq,${email}`);
    if (phone)       filters.push(`Phone,eq,${phone}`);
    if (filters.length) url.searchParams.set("Filters", filters.join(","));

    const r = await fetch(url, { headers: authHeaders() });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).send(text);
    }
    const list = await r.json();
    const first = list?.items?.[0] || list?.Items?.[0];
    if (!first) return res.json({}); // no match

    const id = first.id || first.Id || first.ID;
    const detailResp = await fetch(`${SKIMMER_BASE}/ServiceLocations/${id}`, { headers: authHeaders() });
    const detail = await detailResp.json();

    // Shape into a single object the app expects
    const raw = {
      customer: detail.customer,
      service_location: detail,
      route_assignments: detail.routeAssignments,
      work_orders: detail.workOrders,
      recurring_schedules: detail.recurringSchedules,
      reminders: detail.reminders,
      links: detail.links
    };

    res.json(normalize(raw));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "proxy_error", message: e.message });
  }
});

app.listen(PORT, () => console.log(`Skimmer proxy listening on :${PORT}`));
