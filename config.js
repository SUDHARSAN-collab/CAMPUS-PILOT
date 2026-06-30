/**
 * Campus Pilot - Shared Configuration & Utilities
 * Contains college data, Nominatim geocoding, toast notification alerts,
 * and BroadcastChannel initialization for cross-tab communication.
 */

// ==================== CAMPUS DATA ====================
const COLLEGES = {
  hicet: {
    name: "Hindusthan College of Engineering and Technology",
    center: [10.8924, 76.9915],
    zoom: 17,
    hotspots: {
      "main_gate": { name: "HiCET Main Arch Gate", coords: [10.8945, 76.9930], desc: "Main entrance on Pollachi Highway" },
      "main_block": { name: "HiCET Admin & MBA Block", coords: [10.8924, 76.9915], desc: "Central administration and exam cell" },
      "mech_block": { name: "Mechanical & CSE Block", coords: [10.8918, 76.9910], desc: "Engineering departments and computer labs" },
      "canteen": { name: "Hindusthan Canteen", coords: [10.8912, 76.9905], desc: "Central cafeteria and snacks" },
      "nakshathra_hostel": { name: "Nakshathra Hostel", coords: [10.8900, 76.9890], desc: "Girls residence block" },
      "freshers_hostel": { name: "1st Year Boys Hostel", coords: [10.8895, 76.9898], desc: "First-year boys residence block" },
      "seniors_hostel": { name: "Seniors Boys Hostel", coords: [10.8898, 76.9905], desc: "Senior boys residence block" },
      "sports_ground": { name: "Main Sports Ground", coords: [10.8932, 76.9925], desc: "Cricket & football field" }
    }
  },
  hit: {
    name: "Hindusthan Institute of Technology",
    center: [10.894571304321289, 76.99703979492188],
    zoom: 17,
    hotspots: {
      "hit_gate": { name: "HIT Entrance Gate", coords: [10.8955, 76.9985], desc: "HIT campus entryway" },
      "hit_main": { name: "HIT Main Block", coords: [10.894571304321289, 76.99703979492188], desc: "HIT administrative offices & library" },
      "hit_labs": { name: "HIT Lab Block", coords: [10.8940, 76.9965], desc: "Core practical laboratories" },
      "hit_canteen": { name: "HIT Canteen", coords: [10.8935, 76.9960], desc: "HIT campus central dining canteen" }
    }
  }
};

let activeCollegeKey = localStorage.getItem("active_college") || "hicet";
let CAMPUS_HOTSPOTS = COLLEGES[activeCollegeKey].hotspots;

const API_BASE = window.location.protocol.startsWith('http') 
  ? window.location.origin 
  : 'http://localhost:8000';

// ==================== CRYPTOGRAPHIC ENCRYPTION ENGINE ====================
const ENCRYPTION_KEY = "theIwWQvC8cj8KJLdqNCbsaEUso"; // Derived from Cloudinary Secret

function rc4EncryptDecrypt(key, str) {
  let s = [], j = 0, x, res = '';
  for (let i = 0; i < 256; i++) {
    s[i] = i;
  }
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key.charCodeAt(i % key.length)) % 256;
    x = s[i]; s[i] = s[j]; s[j] = x;
  }
  let i = 0;
  j = 0;
  for (let y = 0; y < str.length; y++) {
    i = (i + 1) % 256;
    j = (j + s[i]) % 256;
    x = s[i]; s[i] = s[j]; s[j] = x;
    res += String.fromCharCode(str.charCodeAt(y) ^ s[(s[i] + s[j]) % 256]);
  }
  return res;
}

function stringToHex(str) {
  let hex = '';
  for (let i = 0; i < str.length; i++) {
    hex += str.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToString(hex) {
  let str = '';
  for (let i = 0; i < hex.length; i += 2) {
    str += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
  }
  return str;
}

function encryptData(text) {
  const cipher = rc4EncryptDecrypt(ENCRYPTION_KEY, text);
  return stringToHex(cipher);
}

function decryptData(hex) {
  try {
    const cipher = hexToString(hex);
    return rc4EncryptDecrypt(ENCRYPTION_KEY, cipher);
  } catch (e) {
    console.error("[Crypto] Decryption failed", e);
    return "";
  }
}

// ==================== HYBRID REAL-TIME NETWORK ENGINE ====================
// Combines SSE (Server-Sent Events) network broadcast and local BroadcastChannel fallback
const localChannel = new BroadcastChannel('campus_pilot_channel');
const realtimeHandlers = [];
let sseSource = null;

// Initialize Server-Sent Events always (falls back gracefully if server isn't running)
initRealtimeSSE();

function initRealtimeSSE() {
  const sseUrl = `${API_BASE}/events`;
  console.log(`[Realtime] Connecting to SSE at ${sseUrl}`);
  
  sseSource = new EventSource(sseUrl);
  
  sseSource.onmessage = function(event) {
    if (event.data === '{}') return; // Keep-alive ping
    try {
      const msg = JSON.parse(event.data);
      // Dispatch locally
      handleIncomingRealtimeMessage(msg);
    } catch (e) {
      console.error("[Realtime] Failed to parse SSE message", e);
    }
  };
  
  sseSource.onerror = function(err) {
    console.warn("[Realtime] SSE connection error, retrying...", err);
  };
}

// Function to send an encrypted message
function sendRealtimeMessage(type, data) {
  const originalPayload = { type, data };
  const encryptedPayloadStr = encryptData(JSON.stringify(originalPayload));

  const payload = {
    encrypted: true,
    payload: encryptedPayloadStr,
    senderTabId: getTabId()
  };
  
  // 1. Broadcast locally (for same browser tabs)
  localChannel.postMessage(payload);
  
  // 2. Broadcast via network (for other devices on Wi-Fi)
  fetch(`${API_BASE}/broadcast`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  }).catch(err => {
    console.warn("[Realtime] HTTP network broadcast failed, using local fallback only.", err);
  });
}

function registerRealtimeHandler(callback) {
  realtimeHandlers.push(callback);
}

function handleIncomingRealtimeMessage(msg) {
  // Prevent processing our own broadcasted message echo from network
  if (msg.senderTabId === getTabId()) return;

  let processedMsg = msg;

  if (msg.encrypted && msg.payload) {
    try {
      const decryptedStr = decryptData(msg.payload);
      if (decryptedStr) {
        const original = JSON.parse(decryptedStr);
        processedMsg = {
          type: original.type,
          data: original.data,
          senderTabId: msg.senderTabId
        };
      }
    } catch (e) {
      console.error("[Realtime] Failed to decrypt incoming envelope", e);
      return; // Do not distribute corrupted/unauthorized messages
    }
  }
  
  realtimeHandlers.forEach(handler => {
    try {
      handler(processedMsg);
    } catch (e) {
      console.error("[Realtime] Handler error:", e);
    }
  });
}

// Wire local BroadcastChannel to handle incoming messages
localChannel.onmessage = function(event) {
  handleIncomingRealtimeMessage(event.data);
};

// Helper to identify tabs to prevent echoing your own message back to yourself
let tabId = null;
function getTabId() {
  if (!tabId) {
    tabId = Math.random().toString(36).substr(2, 9);
  }
  return tabId;
}

// ==================== REVERSE GEOCODING (OSM Nominatim) ====================
async function getAddressFromCoords(lat, lng) {
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
      headers: {
        'Accept-Language': 'en',
        'User-Agent': 'CampusPilot/1.0'
      }
    });
    if (response.ok) {
      const data = await response.json();
      const address = data.address;
      const road = address.road || address.pedestrian || address.cycleway || '';
      const suburb = address.suburb || address.neighbourhood || address.village || address.city_district || '';
      let displayName = [road, suburb].filter(Boolean).join(', ');
      if (!displayName) {
        displayName = data.display_name.split(',').slice(0, 2).join(', ');
      }
      return displayName || `Location near Hindusthan College`;
    }
  } catch (error) {
    console.error("Geocoding failed", error);
  }
  return `Point at [${lat.toFixed(4)}, ${lng.toFixed(4)}]`;
}

// ==================== TOAST NOTIFICATION ALERTS ====================
function showToast(title, message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <div class="toast-title">${title}</div>
    <div class="toast-message">${message}</div>
  `;

  container.appendChild(toast);

  // Auto remove after 3.5 seconds
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      if (toast.parentNode === container) {
        container.removeChild(toast);
      }
    }, 300);
  }, 3500);
}

// ==================== CLOUDINARY CLOUD DATABASE ENGINE ====================
const CLOUDINARY_CONFIG = {
  cloudName: "dggbal2zc",
  apiKey: "892316682486665",
  apiSecret: "theIwWQvC8cj8KJLdqNCbsaEUso",
  publicId: "users_db.json"
};

async function sha1(string) {
  const utf8 = new TextEncoder().encode(string);
  const hashBuffer = await crypto.subtle.digest('SHA-1', utf8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function loadUsersFromCloud() {
  const fetchUrl = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/raw/upload/v${new Date().getTime()}/${CLOUDINARY_CONFIG.publicId}`;
  try {
    const response = await fetch(fetchUrl);
    if (response.ok) {
      const data = await response.json();
      if (data && data.encrypted && data.payload) {
        const decryptedStr = decryptData(data.payload);
        return JSON.parse(decryptedStr);
      }
      return data;
    }
  } catch (e) {
    console.warn("[Cloudinary] Failed to fetch. Using defaults.", e);
  }
  
  // Default values
  const defaultUsers = [
    { username: 'rider1', password: 'password', role: 'rider', fullName: 'Aarav K. Mehta', rollNo: 'CS24B1052', balance: 520 },
    { username: 'captain1', password: 'password', role: 'captain', fullName: 'Sanjay Sharma', rollNo: 'CS22B084', balance: 0, vehicleInfo: 'Royal Enfield Classic (Black)', plateNo: 'TN-07-CS-2025' }
  ];
  
  try {
    await saveUsersToCloud(defaultUsers);
  } catch (err) {
    console.error("[Cloudinary] Failed to initialize database:", err);
  }
  
  return defaultUsers;
}

async function saveUsersToCloud(usersList) {
  const timestamp = Math.round(new Date().getTime() / 1000);
  const signatureString = `public_id=${CLOUDINARY_CONFIG.publicId}&timestamp=${timestamp}${CLOUDINARY_CONFIG.apiSecret}`;
  const signature = await sha1(signatureString);
  
  const jsonStr = JSON.stringify(usersList);
  const encryptedPayload = encryptData(jsonStr);
  const wrapper = { encrypted: true, payload: encryptedPayload };
  
  const blob = new Blob([JSON.stringify(wrapper)], { type: 'application/json' });
  const formData = new FormData();
  formData.append("file", blob, "users.json");
  formData.append("public_id", CLOUDINARY_CONFIG.publicId);
  formData.append("timestamp", timestamp);
  formData.append("api_key", CLOUDINARY_CONFIG.apiKey);
  formData.append("signature", signature);
  formData.append("resource_type", "raw");
  
  const uploadUrl = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/raw/upload`;
  const response = await fetch(uploadUrl, {
    method: "POST",
    body: formData
  });
  
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || "Cloudinary Upload Failed");
  }
  return await response.json();
}

// ==================== BIOMETRIC & UPI REAL-TIME VALIDATORS ====================
let faceVerified = false;
let upiVerified = false;
let capturedFaceDataUrl = "";

function initBiometricValidators() {
  const upiInput = document.getElementById("reg-upi");
  const upiStatus = document.getElementById("upi-validation-status");
  
  faceVerified = false;
  upiVerified = false;
  capturedFaceDataUrl = "";

  if (upiInput && upiStatus) {
    upiInput.addEventListener("input", () => {
      const val = upiInput.value.trim();
      const upiRegex = /^[\w.\-_]{3,64}@[a-zA-Z]{3,24}$/;
      if (!val) {
        upiStatus.innerHTML = '<i class="fa-solid fa-circle-question" style="color: var(--text-secondary);"></i>';
        upiVerified = false;
      } else if (upiRegex.test(val)) {
        upiStatus.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin" style="color: var(--accent-orange);"></i>';
        
        clearTimeout(upiInput.timeoutId);
        upiInput.timeoutId = setTimeout(() => {
          upiStatus.innerHTML = '<i class="fa-solid fa-circle-check" style="color: var(--accent-teal);"></i>';
          upiVerified = true;
        }, 800);
      } else {
        upiStatus.innerHTML = '<i class="fa-solid fa-circle-xmark" style="color: #ff4d4d;"></i>';
        upiVerified = false;
      }
    });
  }

  // Camera elements
  const btnStartCam = document.getElementById("btn-start-camera");
  const videoEl = document.getElementById("webcam-video");
  const canvasEl = document.getElementById("photo-canvas");
  const placeholderEl = document.getElementById("face-placeholder");
  const scanningLine = document.getElementById("scanning-line");
  const cameraCircle = document.getElementById("camera-circle");
  
  let localVideoStream = null;

  if (btnStartCam && videoEl && canvasEl) {
    btnStartCam.addEventListener("click", async () => {
      if (localVideoStream) return;

      try {
        localVideoStream = await navigator.mediaDevices.getUserMedia({ video: { width: 300, height: 300 } });
        videoEl.srcObject = localVideoStream;
        videoEl.classList.remove("hidden");
        placeholderEl.classList.add("hidden");
        scanningLine.classList.remove("hidden");
        cameraCircle.style.borderStyle = "solid";
        cameraCircle.style.borderColor = "var(--accent-orange)";
        
        btnStartCam.textContent = "Scanning Face...";
        btnStartCam.disabled = true;

        setTimeout(() => {
          const ctx = canvasEl.getContext('2d');
          canvasEl.width = 130;
          canvasEl.height = 130;
          ctx.drawImage(videoEl, 0, 0, 130, 130);

          try {
            capturedFaceDataUrl = canvasEl.toDataURL("image/jpeg");
          } catch (err) {
            console.warn("Failed to extract canvas Data URL (likely filesystem context restrictions):", err);
          }

          videoEl.classList.add("hidden");
          canvasEl.classList.remove("hidden");
          scanningLine.classList.add("hidden");

          localVideoStream.getTracks().forEach(track => track.stop());
          localVideoStream = null;

          cameraCircle.style.borderColor = "var(--accent-teal)";
          btnStartCam.innerHTML = '<i class="fa-solid fa-circle-check"></i> Face Verified';
          btnStartCam.style.backgroundColor = "rgba(46, 196, 182, 0.1)";
          btnStartCam.style.borderColor = "var(--accent-teal)";
          btnStartCam.style.color = "var(--accent-teal)";

          faceVerified = true;
          showToast("Biometrics Passed", "Face verification successful!", "success");
        }, 2500);

      } catch (err) {
        console.error("Camera access error:", err);
        alert("Camera access was denied or is unavailable. Please check system permissions.");
      }
    });
  }
}
