# Najda | نجدة

**Najda** is an emergency reporting and community-risk awareness platform for Egypt. The project includes a citizen and staff web application, a backend API, and a React Native mobile app. It helps people share and follow reports and community needs, but it is **not an official emergency service and does not dispatch ambulance, police, or fire services**.

Najda is designed and developed by **JOXSERVICE** for the needs of communities in Egypt.

For emergencies, contact the relevant official service directly:

| Service | Number |
|---|---:|
| Ambulance | 123 |
| Police | 122 |
| Civil Protection / Fire | 180 |
| Dangerous electrical poles or wires | 121 |

## Who is it for?

- **Citizens:** Submit reports, share a location, follow public hazards and reports, request assistance, or volunteer.
- **Administrators and responders:** Review reports, follow incidents and resources, and use map and reporting dashboards.
- **Local communities:** Access safety guidance and available relief and road information.

## Main features

### Web application

- A citizen home page for emergency and hazard reports, including floods and rain, building collapse, fires, gas leaks, dangerous electrical poles or wires, and road accidents.
- Incident and road-hazard reporting forms. Depending on the form, a report can include a location, photo, and short note.
- Flood and electrical hazard reports are reviewed by an administrator or responder. Hazards do not appear on the citizen map until verified. Flood reports expire after 12 hours; resolving a report removes it from the map.
- Interactive maps for reports and hazards, road monitoring, and safe routes.
- SOS pages, emergency contact numbers, and available case tracking.
- Missing-person reporting, search, and review.
- Relief requests, volunteer registration, and resource management.
- A Google Gemini-powered chat assistant, with model selection through `GEMINI_MODEL`.
- Administrative dashboards, reports, analytics, and notifications for administrators and responders.

### Mobile app

- A React Native app for reports, SOS, maps, risk assessment, chat, and notifications.
- Supports location services, local storage for some data, and online/offline connectivity handling.
- Includes citizen and responder interfaces and multiple language resources.
- The project contains a separate eSignet/SLUDI integration; some current sign-in paths are experimental and use mock or fallback authentication.

## Privacy and safety

- Public responses are designed to return a limited set of fields rather than identity and contact information. Public SOS data is limited to the identifier, status, priority, timestamp, and rounded location; records with `public_visibility` set to `false` are excluded.
- Reporter names and phone numbers should not be shown on public maps.
- Administrator and responder pages are intended for internal use, but current administrator authentication relies on an experimental identity service. It is not production-ready until real authentication and authorization have been implemented and reviewed.
- The repository contains historical data files in `docs/Data` that may include personal information. Do not use them as published demo data or move them to a public environment without review and sanitization.
- Do not commit passwords, API keys, or database connection details. Use local, untracked `.env` files.

## Architecture and technology

```text
src/
├── web-dashboard/
│   ├── frontend/   React and TypeScript web application
│   └── backend/    Node.js services and REST API
└── MobileApp/      React Native mobile application
```

- **Web frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Leaflet/React Leaflet, and Recharts.
- **Backend:** Node.js, Express, MongoDB through Mongoose, Socket.IO, JWT, input validation, and request-rate limiting.
- **AI:** Google Generative AI; configured with `GEMINI_API_KEY` and `GEMINI_MODEL`.
- **Mobile:** React Native, React Navigation, AsyncStorage, NetInfo, location services, maps, and notifications.
- **Maps and addresses:** Leaflet maps and a backend proxy for reverse geocoding through Nominatim.

Backend data models include users, incident and hazard reports, road reports, SOS signals, disasters, resources, volunteers, missing persons, and chat logs.

## Run locally

### Requirements

- Node.js (version 20 is recommended for the web app and backend).
- A local MongoDB instance for testing, or an appropriate development database.
- Git.
- For the mobile app: the native React Native requirements for Android or iOS, plus an emulator or device.

### Backend

Create a local `src/web-dashboard/backend/.env` file and configure values for your environment:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/najda_local
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=24h
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=your-supported-gemini-model
FRONTEND_URL=http://localhost:5173
```

Then run:

```bash
cd src/web-dashboard/backend
npm install
npm run dev
```

### Web frontend

Create `src/web-dashboard/frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:5000
```

In another terminal:

```bash
cd src/web-dashboard/frontend
npm install
npm run dev
```

To build the production frontend:

```bash
cd src/web-dashboard/frontend
npm run build
```

### Mobile app

```bash
cd src/MobileApp
npm install
npm start
```

Then run `npm run android` or `npm run ios` after configuring the required React Native and platform tooling. iOS may require installing CocoaPods, depending on your setup.

### Local demo data

The backend provides a seed script for demo hazard and road reports in Egypt. Run it only with a local database:

```bash
cd src/web-dashboard/backend
npm run seed:demo-local
```

The script checks the database URL and refuses to connect to a non-local database. Use demo data only; do not run it against production data.

## Status and known limitations

- The project is under development and is not an official channel for requesting emergency services.
- Experimental administrator and responder authentication means the system is not ready for production use.
- The project does not currently have a complete direct integration with Egyptian government sources for all flood and relief data.
- Some mobile screens and identity/payment integrations remain experimental or require review before real-world use.
- Language support and the user experience vary across web and mobile sections.

## Project information

- Developer: **JOXSERVICE**
- Contact: **aldalyabdh327@gmail.com**
- Repository: [github.com/JOXSERVICE/Najda](https://github.com/JOXSERVICE/Najda)
- License and credits: See `LICENSE` and `NOTICE`. Required credit to the open-source ResQ project is retained.
