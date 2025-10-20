# Skimmer Proxy (Node/Express)

This small service keeps your Skimmer credentials server-side and exposes a safe endpoint to your Zendesk app.

## Deploy (Render example)
1) Create a new GitHub repo and add the files from this `proxy/` folder.
2) Render -> New -> Web Service -> Connect repo.
3) Build Command: `npm install`
4) Start Command: `npm start`
5) Environment:
   - `SKIMMER_COMPANY_ID` = 592f176098ff47ee83e87123c58216a9
   - `SKIMMER_API_KEY` = <your key>
   - (optional) `ALLOW_ORIGIN` = https://YOURSUBDOMAIN.zendesk.com

Once deployed you'll get a URL like `https://skimmer-proxy-abc123.onrender.com`.

## Endpoint
`GET /skimmer/customer?email=...&customerCode=...&phone=...`

## Use in the Zendesk app
Edit `assets/main.js` in your app and set:
```js
const base = "https://YOUR_RENDER_URL";
```

Then re-zip the app and upload as a private app in Zendesk Admin Center.
