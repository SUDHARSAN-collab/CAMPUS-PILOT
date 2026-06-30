# 🚗 Campus Pilot

Campus Pilot is a premium, real-time, peer-to-peer college ride-sharing web application custom-designed for Hindusthan Educational Institutions (**HiCET & HIT**). It allows students to share commutes on campus, reduce wait times, split travel expenses securely, and shrink their collective carbon footprint.

The user interface is designed with a clean, high-contrast **White and Golden Yellow** theme inspired by **Rapido**, built to be mobile-first and fully responsive.

---

## 🌟 Key Features

### 🎨 Premium Rapido-Inspired UI
* **Clean Aesthetics**: A bright, clean white background, soft grey borders, and rich golden yellow accents (`#d1a115`).
* **Always-On Light Theme**: The interface is optimized to remain bright and uniform, avoiding dark blue or black layouts.
* **Fully Mobile Responsive**: Adapts seamlessly to smartphones, positioning the map at the top (40vh) and action cards stacked below (60vh).

### 🛡️ Biometric Face Verification & UPI Checks
* **Circular Biometric Face Scanner**: During registration, users scan their faces using their webcam within a neon circular preview frame featuring an active laser scanline animation.
* **UPI Verification**: Registration UPI handles are validated in real-time, displaying a mock bank lookup animation followed by a verified badge.

### 📍 Real-Time Location & Booking Options
* **Flexible Pickups**: Set your pickup spot using:
  1. **GPS Geolocation**: Centers on device coordinates and reverse-geocodes to a readable address.
  2. **Map Pinning**: Click directly on the Leaflet map to set pickup or dropoff coordinates.
  3. **Address Search**: Type college locations (e.g., *Admin Block HiCET*) using Nominatim geocoding.
* **Colleges & Hotspots**: Select Hindusthan College of Engineering and Technology (HiCET) or Hindusthan Institute of Technology (HIT) to instantly load respective campus gates and academic block nodes.

### ⏱️ Digital Taxi Meter & Direct Online Payments
* **Live Accumulating Taxi Meter**: Automatically updates traveled segment distance (in meters) and computes fare increments in real-time (**20 RS per 100 meters**).
* **Direct UPI Split Payments**: Bypasses virtual wallets. When a Captain completes a ride, the Rider is presented with a secure **UPI Payment simulation gateway** outlining the exact split:
  * **To Pilot**: Net payout (`Fare - Commission`) sent directly to their personal UPI ID.
  * **To Platform**: Commission (**8 RS per 8 meters**, capped at the total fare to prevent negative values) sent to Platform Admin phone account **`8608672282`**.
* Clicking "Pay Now" simulates a secure banking PIN verification, updates the Cloud database, and pushes payment confirmation to the Captain.

### 🔑 Security & Broadcast Cryptography
* **OTP Boarding Verification**: Matches Rider and Captain using a randomly generated 4-digit OTP displayed on the Rider's HUD, which must be verified by the Captain before commute navigation starts.
* **Rider Arrival Alerts**: Automatically triggers alerts on the Rider's portal the instant the Captain coordinates report arrival at the pickup point.
* **End-to-End Cryptography**: Encrypts all local BroadcastChannel and real-time EventSource payload messages using the **RC4 cipher** derived from the Cloudinary API secret.
* **CDN Cache Bypassing**: Uses raw database query wrappers synced to Cloudinary with dynamic versioning parameters (`/v[timestamp]/`) to completely bypass CDN caching.

---

## 📂 Project Architecture

* **[index.html](file:///d:/CAMPUS%20PILOT/index.html)**: Landing page featuring portal selection cards (Rider vs. Captain) and eco-friendly commute statistics.
* **[rider.html](file:///d:/CAMPUS%20PILOT/rider.html)**: Rider Booking & Live Status HUD.
* **[rider.js](file:///d:/CAMPUS%20PILOT/rider.js)**: Manages Rider authentication, pickup pins, matching, and split UPI payment execution.
* **[captain.html](file:///d:/CAMPUS%20PILOT/captain.html)**: Captain duty dashboard.
* **[captain.js](file:///d:/CAMPUS%20PILOT/captain.js)**: Handles Captain coordinates publishing, boarding OTP prompts, and route navigation.
* **[config.js](file:///d:/CAMPUS%20PILOT/config.js)**: Cryptographic functions (RC4), Cloudinary Raw JSON database handlers, and webcam face scanner integrations.
* **[styles.css](file:///d:/CAMPUS%20PILOT/styles.css)**: Responsive style rules, custom Leaflet marker animations, and mobile layout media queries.
* **[server.py](file:///d:/CAMPUS%20PILOT/server.py)**: Python-based SSE event proxy facilitating message relays between Rider and Captain instances.

---

## 🚀 Getting Started

### 1. Run the SSE Broadcast Proxy Server
Run the local broadcasting proxy to handle real-time messaging between Rider and Captain portals:
```bash
python server.py
```

### 2. Launch the Web Application
Open your browser and navigate to:
```url
http://localhost:5000/index.html
```

### 3. Simulator Testing Flow
* Open a split browser window or open the app on two devices.
* **Captain Side**: Register a new Captain account (completing face scan & UPI ID check), log in, and toggle your status to **Active On Duty**.
* **Rider Side**: Register a Rider account, set your pickup/dropoff points, select a ride type, and click **Find Campus Pilot**.
* **Match & Verification**: The Captain accepts the incoming card. Follow the real-time matching, boarding OTP handshake, route driving simulator, and split UPI payment simulation!

---

## 💳 Cloud Database Configuration
The application operates on raw JSON database storage hosted on Cloudinary:
```javascript
Cloud Name: dggbal2zc
API Key: 892316682486665
Public ID: users_db.json
```
Data payloads are RC4-encrypted client-side before sync, securing student profile, credentials, and wallet databases.
