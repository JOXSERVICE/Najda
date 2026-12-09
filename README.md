Najda | نجدة

An emergency reporting and response web platform, localized for Egypt.

Developer: JOXSERVICE
Repository: https://github.com/JOXSERVICE/Najda
Contact: aldalyabdh327@gmail.com

Status: under development. Najda is not an official service and does not dispatch emergency teams. In an emergency, call 123 (Ambulance), 122 (Police) or 180 (Fire / Civil Protection).

Features
SOS reporting with GPS location
Citizen incident reports
Interactive map and road hazard reports
Volunteer registration and relief requests
Missing persons reports
AI safety assistant (Google Gemini)
Admin and responder dashboards with real-time messaging
Tech Stack
Frontend: React, TypeScript, Vite, Tailwind CSS, Leaflet
Backend: Node.js, Express, MongoDB, Socket.io
Getting Started

Requirements: Node.js 20, MongoDB, Git.

bash
git clone https://github.com/JOXSERVICE/Najda.git
cd Najda

Backend, with a .env file in src/web-dashboard/backend/:

env
PORT=5000
NODE_ENV=development
MONGO_URI=your-mongodb-connection-string
JWT_SECRET=your-long-random-secret
JWT_EXPIRES_IN=24h
GEMINI_API_KEY=your-gemini-api-key
# Local testing only. Never enable on a public server.
USE_MOCK_SLUDI=true
bash
cd src/web-dashboard/backend
npm install
npm run dev

Frontend (in a second terminal), with VITE_API_BASE_URL=http://localhost:5000 in src/web-dashboard/frontend/.env:

bash
cd src/web-dashboard/frontend
npm install
npm run dev
Known Limitations
Admin and responder login still relies on a mock identity service and needs real authentication before public use.
Submitted names, phone numbers and locations may be publicly visible. Do not collect real data until this is fixed.
No live flood or relief camp data source for Egypt yet.
The interface is mainly in English.
License and Credits

Licensed under the Apache License 2.0. Based on the open-source ResQ project; modified by JOXSERVICE. See NOTICE.