/**
 * Campus Pilot - Captain Controller
 * Manages duty states, receives ride requests from rider.html,
 * and simulates route path driving with GPS broadcasts using BroadcastChannel.
 */

// ==================== STATE VARIABLES ====================
let state = {
  status: "offline", // "offline", "online", "navigating_pickup", "navigating_dropoff"
  currentUser: JSON.parse(localStorage.getItem("logged_in_user")) || null,
  earnings: 0,
  tripsCount: 0,
  activeRequest: null,
  activeTrip: null,
  gpsMode: "simulated",
  meterDistanceM: 0,
  meterFare: 0,
  lastMeterCoords: null
};

// Map configurations
let map = null;
let markers = {
  pickup: null,
  dropoff: null,
  captain: null,
  hotspots: []
};
let routeLine = null;
let showHotspots = true;

// Simulation loop properties
let simInterval = null;
let simProgress = 0;
let simRoutePoints = [];

// DOM Elements
const elements = {
  collegeSelect: document.getElementById("college-select"),
  co2Stats: document.getElementById("co2-stats"),
  userBalance: document.getElementById("user-balance"),
  profileToggle: document.getElementById("profile-toggle"),
  walletToggle: document.getElementById("wallet-toggle"),
  
  // Controls
  captainDutyToggle: document.getElementById("captain-duty-toggle"),
  captainStatusLabel: document.getElementById("captain-status-label"),
  offlineMessage: document.getElementById("offline-message"),
  incomingRequestsPanel: document.getElementById("incoming-requests-panel"),
  requestsList: document.getElementById("requests-list"),
  
  capStatEarnings: document.getElementById("cap-stat-earnings"),
  capStatTrips: document.getElementById("cap-stat-trips"),
  
  // Navigation HUD
  captainNavCard: document.getElementById("captain-nav-card"),
  navStepTitle: document.getElementById("nav-step-title"),
  navDistanceEta: document.getElementById("nav-distance-eta"),
  navRiderName: document.getElementById("nav-rider-name"),
  navPickupTxt: document.getElementById("nav-pickup-txt"),
  navDropoffTxt: document.getElementById("nav-dropoff-txt"),
  navInstructionText: document.getElementById("nav-instruction-text"),
  btnNavAction: document.getElementById("btn-nav-action"),
  btnCancelCaptainTrip: document.getElementById("btn-cancel-captain-trip"),
  gpsModeSelect: document.getElementById("gps-mode-select"),
  captainMeterDistance: document.getElementById("captain-meter-distance"),
  captainMeterFare: document.getElementById("captain-meter-fare"),
  
  // Chat
  btnChatCaptain: document.getElementById("btn-chat-captain"),
  captainChatPanel: document.getElementById("captain-chat-panel"),
  closeChatCaptainBtn: document.getElementById("close-chat-captain-btn"),
  captainChatMessages: document.getElementById("captain-chat-messages"),
  captainChatInput: document.getElementById("captain-chat-input"),
  btnSendCaptainChat: document.getElementById("btn-send-captain-chat"),
  captainQuickReplies: document.getElementById("captain-quick-replies"),
  
  // Map buttons
  btnRecenterMap: document.getElementById("btn-recenter-map"),
  btnToggleHotspots: document.getElementById("btn-toggle-hotspots"),
  btnToggleSatellite: document.getElementById("btn-toggle-satellite"),
  
  // Modals
  walletModal: document.getElementById("wallet-modal"),
  btnCloseWallet: document.getElementById("btn-close-wallet"),
  modalWalletBalance: document.getElementById("modal-wallet-balance")
};

// Captain static profile details
let CAPTAIN_PROFILE = {
  name: "Sanjay Sharma",
  rating: "4.9",
  roll: "CS Senior",
  vehicle: "Royal Enfield Classic (Black)",
  plate: "TN-07-CS-2025",
  img: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=100"
};

function updateCaptainProfileInfo() {
  if (state.currentUser) {
    CAPTAIN_PROFILE.username = state.currentUser.username;
    CAPTAIN_PROFILE.name = state.currentUser.fullName;
    CAPTAIN_PROFILE.roll = state.currentUser.rollNo;
    CAPTAIN_PROFILE.vehicle = state.currentUser.vehicleInfo || "Honda Activa (Grey)";
    CAPTAIN_PROFILE.plate = state.currentUser.plateNo || "TN-37-AB-1234";
    CAPTAIN_PROFILE.phone = state.currentUser.phone || "";
    CAPTAIN_PROFILE.img = state.currentUser.img || "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=100";
    
    const avatarImg = document.getElementById("user-avatar-img");
    if (avatarImg && state.currentUser.img) {
      avatarImg.src = state.currentUser.img;
    }
  }
}

// ==================== MAP INITIALIZATION ====================
function initCaptainMap() {
  const activeCol = COLLEGES[activeCollegeKey];
  const campusCenter = activeCol.center;
  
  map = L.map('map', {
    zoomControl: false,
    minZoom: 14,
    maxZoom: 19
  }).setView(campusCenter, activeCol.zoom);

  // Tile layers
  tileLayers.dark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20
  });

  tileLayers.light = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20
  });

  tileLayers.satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri Community',
    maxZoom: 19
  });

  // Default theme map layer
  tileLayers.light.addTo(map);
  activeTileLayer = "light";
  L.control.zoom({ position: 'bottomright' }).addTo(map);

  renderHotspotsOnMap();
}

function renderHotspotsOnMap() {
  markers.hotspots.forEach(m => map.removeLayer(m));
  markers.hotspots = [];

  if (!showHotspots) return;

  Object.entries(CAMPUS_HOTSPOTS).forEach(([key, spot]) => {
    const hotspotIcon = L.divIcon({
      className: 'custom-hotspot-marker',
      html: `<i class="fa-solid fa-map-pin"></i>`,
      iconSize: [24, 24]
    });

    const marker = L.marker(spot.coords, { icon: hotspotIcon })
      .addTo(map)
      .bindPopup(`<strong>${spot.name}</strong><br>${spot.desc}`);
    
    markers.hotspots.push(marker);
  });
}

let tileLayers = { dark: null, light: null, satellite: null };
let activeTileLayer = "dark";

function toggleMapSatellite() {
  const currentBase = document.body.classList.contains("light-theme") ? "light" : "dark";
  
  if (activeTileLayer !== "satellite") {
    map.removeLayer(tileLayers[activeTileLayer]);
    tileLayers.satellite.addTo(map);
    activeTileLayer = "satellite";
    elements.btnToggleSatellite.classList.add("active");
    showToast("Satellite View", "Showing satellite imagery.", "success");
  } else {
    map.removeLayer(tileLayers.satellite);
    tileLayers[currentBase].addTo(map);
    activeTileLayer = currentBase;
    elements.btnToggleSatellite.classList.remove("active");
    showToast(currentBase === "light" ? "Light Mode Map" : "Dark Mode Map", "Showing standard map view.", "success");
  }
}

// ==================== PORTAL LOGIC ====================
function setupCaptainUI() {
  setupAuthFlow();
  
  // Theme Toggle Button Init
  const themeToggle = document.getElementById("theme-toggle");
  if (themeToggle) {
    document.body.classList.remove("dark-theme");
    document.body.classList.add("light-theme");
    localStorage.setItem("theme", "light");
    themeToggle.style.display = "none";
  }

  updateEarningsText();

  // Duty switch online/offline
  elements.captainDutyToggle.addEventListener("change", (e) => {
    setCaptainDuty(e.target.checked);
  });

  // College select change
  elements.collegeSelect.value = activeCollegeKey;
  elements.collegeSelect.addEventListener("change", (e) => {
    cancelActiveTrip();
    activeCollegeKey = e.target.value;
    localStorage.setItem("active_college", activeCollegeKey);
    CAMPUS_HOTSPOTS = COLLEGES[activeCollegeKey].hotspots;
    
    const activeCol = COLLEGES[activeCollegeKey];
    map.setView(activeCol.center, activeCol.zoom);
    renderHotspotsOnMap();
  });

  // Navigation action
  elements.btnNavAction.addEventListener("click", handleCaptainNavStep);
  elements.btnCancelCaptainTrip.addEventListener("click", cancelActiveTrip);

  // Floating map controls
  elements.btnRecenterMap.addEventListener("click", () => {
    map.setView(COLLEGES[activeCollegeKey].center, COLLEGES[activeCollegeKey].zoom);
  });
  elements.btnToggleHotspots.addEventListener("click", () => {
    showHotspots = !showHotspots;
    elements.btnToggleHotspots.classList.toggle("active", showHotspots);
    renderHotspotsOnMap();
  });
  elements.btnToggleSatellite.addEventListener("click", toggleMapSatellite);

  // Wallet
  elements.walletToggle.addEventListener("click", () => toggleModal(true));
  elements.profileToggle.addEventListener("click", () => toggleModal(true));
  elements.btnCloseWallet.addEventListener("click", () => toggleModal(false));

  // Chat
  elements.btnChatCaptain.addEventListener("click", () => toggleChat(true));
  elements.closeChatCaptainBtn.addEventListener("click", () => toggleChat(false));
  elements.btnSendCaptainChat.addEventListener("click", sendCaptainChat);
  elements.captainChatInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendCaptainChat();
  });

  elements.captainQuickReplies.querySelectorAll(".quick-reply-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      sendChatMessage(btn.textContent);
    });
  });

  // GPS Mode Selector
  if (elements.gpsModeSelect) {
    state.gpsMode = elements.gpsModeSelect.value;
    elements.gpsModeSelect.addEventListener("change", (e) => {
      state.gpsMode = e.target.value;
      showToast("GPS Mode Changed", `Mode: ${state.gpsMode === "real" ? "Real Geolocation" : "Simulation"}`, "info");
    });
  }

  // Profile Editor Bindings
  const btnEditProfile = document.getElementById("btn-edit-profile");
  const btnSaveProfile = document.getElementById("btn-save-profile");
  const btnCancelProfile = document.getElementById("btn-cancel-profile");
  const viewFields = document.getElementById("profile-view-fields");
  const editFields = document.getElementById("profile-edit-fields");

  if (btnEditProfile && btnSaveProfile && btnCancelProfile && viewFields && editFields) {
    btnEditProfile.addEventListener("click", () => {
      document.getElementById("edit-fullname").value = state.currentUser.fullName;
      document.getElementById("edit-rollno").value = state.currentUser.rollNo;
      document.getElementById("edit-vehicle").value = state.currentUser.vehicleInfo || "";
      document.getElementById("edit-plate").value = state.currentUser.plateNo || "";
      document.getElementById("edit-phone").value = state.currentUser.phone || "";
      document.getElementById("edit-upi").value = state.currentUser.upiId || "";
      
      viewFields.classList.add("hidden");
      editFields.classList.remove("hidden");
    });

    btnCancelProfile.addEventListener("click", () => {
      editFields.classList.add("hidden");
      viewFields.classList.remove("hidden");
    });

    btnSaveProfile.addEventListener("click", async () => {
      const newName = document.getElementById("edit-fullname").value.trim();
      const newRoll = document.getElementById("edit-rollno").value.trim();
      const newVeh = document.getElementById("edit-vehicle").value.trim();
      const newPlate = document.getElementById("edit-plate").value.trim();
      const newPhone = document.getElementById("edit-phone").value.trim();
      const newUpi = document.getElementById("edit-upi").value.trim();

      if (!newName || !newRoll || !newVeh || !newPlate || !newPhone || !newUpi) {
        alert("Please fill in all profile fields!");
        return;
      }

      btnSaveProfile.textContent = "Saving...";
      btnSaveProfile.disabled = true;

      try {
        const users = await loadUsersFromCloud();
        const userIndex = users.findIndex(u => u.username === state.currentUser.username);
        
        if (userIndex !== -1) {
          users[userIndex].fullName = newName;
          users[userIndex].rollNo = newRoll;
          users[userIndex].vehicleInfo = newVeh;
          users[userIndex].plateNo = newPlate;
          users[userIndex].phone = newPhone;
          users[userIndex].upiId = newUpi;

          await saveUsersToCloud(users);

          // Update local state
          state.currentUser.fullName = newName;
          state.currentUser.rollNo = newRoll;
          state.currentUser.vehicleInfo = newVeh;
          state.currentUser.plateNo = newPlate;
          state.currentUser.phone = newPhone;
          state.currentUser.upiId = newUpi;
          localStorage.setItem("logged_in_user", JSON.stringify(state.currentUser));

          // Update CAPTAIN_PROFILE static details
          updateCaptainProfileInfo();

          // Update UI
          document.getElementById("user-full-name-display").textContent = newName;
          document.getElementById("user-rollno-display").textContent = "Roll No: " + newRoll;
          document.getElementById("user-vehicle-display").textContent = "Vehicle: " + newVeh;
          document.getElementById("user-plate-display").textContent = "Plate No: " + newPlate;
          document.getElementById("user-phone-display").textContent = "Phone: " + newPhone;
          document.getElementById("user-upi-display").textContent = "UPI ID: " + newUpi;
          
          const headerName = document.getElementById("user-full-name");
          if (headerName) headerName.textContent = newName;

          showToast("Profile Updated", "Your profile details have been saved successfully.", "success");
        }
      } catch (err) {
        console.error("Failed to update profile:", err);
        alert("Error saving profile details: " + err.message);
      } finally {
        btnSaveProfile.innerHTML = '<i class="fa-solid fa-save"></i> Save';
        btnSaveProfile.disabled = false;
        editFields.classList.add("hidden");
        viewFields.classList.remove("hidden");
      }
    });
  }
}

function setCaptainDuty(isOnline) {
  if (isOnline) {
    state.status = "online";
    elements.captainStatusLabel.textContent = "Active";
    elements.captainStatusLabel.className = "captain-status-badge online";
    elements.offlineMessage.classList.add("hidden");
    elements.incomingRequestsPanel.classList.remove("hidden");
    renderIncomingRequests();
    showToast("Active On Duty", "Scanning for incoming commute requests...", "success");
  } else {
    state.status = "offline";
    elements.captainStatusLabel.textContent = "Offline";
    elements.captainStatusLabel.className = "captain-status-badge offline";
    elements.offlineMessage.classList.remove("hidden");
    elements.incomingRequestsPanel.classList.add("hidden");
    elements.captainNavCard.classList.add("hidden");
    
    if (simInterval) clearInterval(simInterval);
    clearTripMarkers();
  }
}

function renderIncomingRequests() {
  elements.requestsList.innerHTML = "";
  
  if (!state.activeRequest || state.status !== "online") {
    elements.requestsList.innerHTML = `
      <div class="empty-requests text-center p-4">
        <i class="fa-solid fa-satellite-dish animate-pulse mb-2 text-muted"></i>
        <p class="text-muted font-sm">Scanning for ride requests...</p>
      </div>
    `;
    return;
  }

  const req = state.activeRequest;
  const card = document.createElement("div");
  card.className = "ride-request-card";
  card.innerHTML = `
    <div class="req-header">
      <div class="req-user">
        <img src="https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&q=80&w=100" class="avatar-xs">
        <div>
          <span class="req-name">${req.riderName}</span>
          <div class="font-xxs text-muted">Student &bull; <i class="fa-solid fa-star text-gold"></i> 4.8</div>
        </div>
      </div>
      <div class="req-payout">${req.payout} RS</div>
    </div>
    <div class="req-route">
      <div><i class="fa-solid fa-circle-dot text-teal mr-2"></i> ${req.pickupName}</div>
      <div class="mt-2"><i class="fa-solid fa-location-dot text-coral mr-2"></i> ${req.dropoffName}</div>
    </div>
    <div class="req-btn-row">
      <button class="btn btn-secondary btn-decline">Decline</button>
      <button class="btn btn-primary btn-accept">Accept Commute</button>
    </div>
  `;

  card.querySelector(".btn-decline").addEventListener("click", () => {
    state.activeRequest = null;
    renderIncomingRequests();
  });

  card.querySelector(".btn-accept").addEventListener("click", () => {
    acceptRideRequest(req);
  });

  elements.requestsList.appendChild(card);
}

// ==================== RIDE SIMULATION driving loops ====================
function acceptRideRequest(req) {
  state.status = "navigating_pickup";
  state.activeTrip = {
    riderName: req.riderName,
    riderPhone: req.riderPhone || "",
    pickupName: req.pickupName,
    pickupCoords: req.pickupCoords,
    dropoffName: req.dropoffName,
    dropoffCoords: req.dropoffCoords,
    payout: req.payout,
    otp: req.otp,
    stage: "accepted"
  };

  // Reset meter values
  state.meterDistanceM = 0;
  state.meterFare = 0;
  state.lastMeterCoords = null;
  elements.captainMeterDistance.textContent = "0 m";
  elements.captainMeterFare.textContent = "0 RS";

  elements.incomingRequestsPanel.classList.add("hidden");
  elements.captainNavCard.classList.remove("hidden");

  // Fill HUD details
  elements.navRiderName.textContent = req.riderName;
  elements.navPickupTxt.textContent = req.pickupName;
  elements.navDropoffTxt.textContent = req.dropoffName;
  elements.navStepTitle.textContent = "En Route to Pickup";
  elements.navInstructionText.textContent = `Head towards the ${req.pickupName} pickup spot.`;
  elements.btnNavAction.textContent = "Arrived at Pickup";
  elements.btnNavAction.className = "btn btn-primary btn-block btn-glowing";
  elements.btnNavAction.disabled = false;

  const btnCall = document.getElementById("btn-call-rider");
  if (btnCall) {
    btnCall.onclick = () => {
      const ph = req.riderPhone;
      if (ph) {
        window.location.href = `tel:${ph}`;
      } else {
        alert("Rider's mobile number is not available.");
      }
    };
  }

  elements.captainChatMessages.innerHTML = "";

  // Set initial Captain location at a nearby canteen
  const hotspotKeys = Object.keys(CAMPUS_HOTSPOTS);
  const startKey = hotspotKeys.includes("canteen") ? "canteen" : (hotspotKeys.includes("hit_canteen") ? "hit_canteen" : hotspotKeys[0]);
  const startCoords = CAMPUS_HOTSPOTS[startKey].coords;

  drawTripPointsOnMap(startCoords, req.pickupCoords);

  // Broadcast acceptance
  sendRealtimeMessage("ACCEPT_REQUEST", {
    captain: CAPTAIN_PROFILE,
    startCoords: startCoords
  });

  // Navigate driving to pickup
  navigateRoute(startCoords, req.pickupCoords, () => {
    state.activeTrip.stage = "arrived";
    elements.navInstructionText.textContent = "You have arrived! Wait for the student to board.";
    elements.btnNavAction.textContent = "Start Ride (Boarded)";
    elements.btnNavAction.className = "btn btn-primary btn-block btn-glowing";
    elements.btnNavAction.disabled = false;

    // Broadcast arrived
    sendRealtimeMessage("GPS_UPDATE", { 
      coords: req.pickupCoords, 
      stage: "arrived", 
      etaText: "Waiting",
      meterDistanceM: state.meterDistanceM,
      meterFare: state.meterFare
    });

    showToast("Arrived", "Arrived at the pickup point. Wait for passenger.", "info");
  });
}

function handleCaptainNavStep() {
  if (!state.activeTrip) return;

  const trip = state.activeTrip;
  
  if (trip.stage === "arrived") {
    // Boarding OTP Verification
    const enteredOtp = prompt("Enter 4-Digit Boarding OTP from student to start commute:");
    if (enteredOtp === null) return; // Cancelled
    if (enteredOtp.trim() !== String(trip.otp)) {
      alert("⚠️ Invalid Boarding OTP! Please ask the rider for the correct OTP displayed on their screen.");
      return;
    }

    showToast("OTP Verified", "Boarding authorized. Starting ride navigation!", "success");

    // Start ride
    trip.stage = "driving";
    state.status = "navigating_dropoff";
    
    elements.navStepTitle.textContent = "Commute In Progress";
    elements.navInstructionText.textContent = `Cruising safely to ${trip.dropoffName}.`;
    elements.btnNavAction.textContent = "Driving...";
    elements.btnNavAction.disabled = true;
    elements.btnNavAction.className = "btn btn-secondary btn-block";

    drawTripPointsOnMap(trip.pickupCoords, trip.dropoffCoords);

    // Broadcast trip started
    sendRealtimeMessage("TRIP_STARTED");

    // Navigate driving to dropoff
    navigateRoute(trip.pickupCoords, trip.dropoffCoords, () => {
      elements.navInstructionText.textContent = "You have reached destination. Complete the commute.";
      elements.btnNavAction.textContent = "Complete Commute";
      elements.btnNavAction.disabled = false;
      elements.btnNavAction.className = "btn btn-primary btn-block btn-glowing";
    });
  } else if (trip.stage === "driving" && (!gpsWatchId && !simInterval)) {
    // Complete ride
    completeActiveTrip();
  }
}

function completeActiveTrip() {
  if (simInterval) clearInterval(simInterval);

  // Broadcast completion
  sendRealtimeMessage("TRIP_COMPLETED");

  showToast("Commute Reached", "Waiting for Rider payment transfer...", "info");

  // Disable button and show processing status
  elements.btnNavAction.textContent = "Processing Payment...";
  elements.btnNavAction.disabled = true;
}

function cancelActiveTrip() {
  if (simInterval) clearInterval(simInterval);
  
  alert("Commute has been cancelled.");
  state.status = "online";
  state.activeTrip = null;

  elements.captainNavCard.classList.add("hidden");
  elements.incomingRequestsPanel.classList.remove("hidden");

  clearTripMarkers();
  renderIncomingRequests();

  // Broadcast cancel
  sendRealtimeMessage("CANCEL_TRIP");
}

function drawTripPointsOnMap(start, end) {
  clearTripMarkers();

  const bikeIcon = L.divIcon({ className: 'custom-bike-marker', html: `<i class="fa-solid fa-motorcycle"></i>`, iconSize: [32, 32] });
  const pinIcon = L.divIcon({ className: 'pulse-marker dropoff', iconSize: [14, 14] });

  markers.captain = L.marker(start, { icon: bikeIcon }).addTo(map);
  markers.dropoff = L.marker(end, { icon: pinIcon }).addTo(map);

  routeLine = L.polyline([start, end], {
    color: '#ff6b35',
    dashArray: '5, 10',
    weight: 3,
    opacity: 0.8
  }).addTo(map);

  const bounds = L.latLngBounds([start, end]);
  map.fitBounds(bounds, { padding: [50, 50] });
}

function clearTripMarkers() {
  if (markers.pickup) { map.removeLayer(markers.pickup); markers.pickup = null; }
  if (markers.dropoff) { map.removeLayer(markers.dropoff); markers.dropoff = null; }
  if (markers.captain) { map.removeLayer(markers.captain); markers.captain = null; }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
}

let gpsWatchId = null;

function navigateRoute(start, end, onComplete) {
  if (gpsWatchId) {
    navigator.geolocation.clearWatch(gpsWatchId);
    gpsWatchId = null;
  }
  if (simInterval) {
    clearInterval(simInterval);
    simInterval = null;
  }

  state.lastMeterCoords = null;

  if (state.gpsMode === "real") {
    showToast("GPS Active", "Tracking real device coordinates...", "info");
    drawTripPointsOnMap(start, end);

    gpsWatchId = navigator.geolocation.watchPosition((position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const currentCoords = [lat, lng];

      if (markers.captain) markers.captain.setLatLng(currentCoords);

      if (state.activeTrip && state.activeTrip.stage === "driving") {
        if (state.lastMeterCoords) {
          const seg = L.latLng(state.lastMeterCoords).distanceTo(L.latLng(currentCoords));
          state.meterDistanceM += seg;
          state.meterFare = Math.ceil(state.meterDistanceM / 100) * 20;

          elements.captainMeterDistance.textContent = Math.round(state.meterDistanceM) + " m";
          elements.captainMeterFare.textContent = state.meterFare + " RS";
        }
        state.lastMeterCoords = currentCoords;
      }

      const currentLatLng = L.latLng(currentCoords);
      const endLatLng = L.latLng(end);
      const dist = currentLatLng.distanceTo(endLatLng);
      const distKm = dist / 1000;
      const etaText = distKm < 0.05 ? "Arrived" : `${distKm.toFixed(2)} km &bull; ${Math.max(1, Math.ceil((distKm / 20) * 60))} mins`;

      elements.navDistanceEta.innerHTML = etaText;

      sendRealtimeMessage("GPS_UPDATE", {
        coords: currentCoords,
        stage: state.activeTrip.stage,
        etaText: etaText,
        meterDistanceM: state.meterDistanceM,
        meterFare: state.meterFare
      });

      if (dist <= 25) {
        navigator.geolocation.clearWatch(gpsWatchId);
        gpsWatchId = null;
        if (onComplete) onComplete();
      }
    }, (err) => {
      console.error("GPS Watch Error:", err);
      showToast("GPS Error", "Failed to acquire real device location.", "error");
    }, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    });
  } else {
    simulateRouteDrive(start, end, onComplete);
  }
}

function simulateRouteDrive(start, end, onComplete) {
  const steps = 60;
  const points = [];
  const startLat = start[0], startLng = start[1];
  const endLat = end[0], endLng = end[1];

  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    points.push([startLat + (endLat - startLat) * ratio, startLng + (endLng - startLng) * ratio]);
  }

  simProgress = 0;
  simRoutePoints = points;

  if (simInterval) clearInterval(simInterval);

  simInterval = setInterval(() => {
    if (simProgress >= simRoutePoints.length) {
      clearInterval(simInterval);
      simInterval = null;
      if (onComplete) onComplete();
      return;
    }

    const currentCoords = simRoutePoints[simProgress];
    if (markers.captain) markers.captain.setLatLng(currentCoords);

    if (state.activeTrip && state.activeTrip.stage === "driving") {
      if (state.lastMeterCoords) {
        const seg = L.latLng(state.lastMeterCoords).distanceTo(L.latLng(currentCoords));
        state.meterDistanceM += seg;
        state.meterFare = Math.ceil(state.meterDistanceM / 100) * 20;

        elements.captainMeterDistance.textContent = Math.round(state.meterDistanceM) + " m";
        elements.captainMeterFare.textContent = state.meterFare + " RS";
      }
      state.lastMeterCoords = currentCoords;
    }

    const currentLatLng = L.latLng(currentCoords);
    const endLatLng = L.latLng(end);
    const dist = currentLatLng.distanceTo(endLatLng);
    const distKm = dist / 1000;
    const etaText = distKm < 0.1 ? `${Math.round(dist)} m` : `${distKm.toFixed(2)} km &bull; ${Math.max(1, Math.ceil((distKm / 20) * 60))} mins`;

    elements.navDistanceEta.innerHTML = etaText;

    sendRealtimeMessage("GPS_UPDATE", {
      coords: currentCoords,
      stage: state.activeTrip.stage,
      etaText: etaText,
      meterDistanceM: state.meterDistanceM,
      meterFare: state.meterFare
    });

    simProgress++;
  }, 200);
}

// ==================== CHAT SYSTEM ====================
function toggleChat(isOpen) {
  if (isOpen) {
    elements.captainChatPanel.classList.remove("hidden");
    elements.captainChatMessages.scrollTop = elements.captainChatMessages.scrollHeight;
  } else {
    elements.captainChatPanel.classList.add("hidden");
  }
}

function sendCaptainChat() {
  const text = elements.captainChatInput.value.trim();
  if (!text) return;
  sendChatMessage(text);
  elements.captainChatInput.value = "";
}

function sendChatMessage(text) {
  addChatMessageElement("sent", text);
  sendRealtimeMessage("CHAT_MESSAGE", { sender: "captain", text: text });
}

function addChatMessageElement(type, text) {
  const box = elements.captainChatMessages;
  const msgEl = document.createElement("div");
  msgEl.className = `chat-msg ${type}`;
  msgEl.textContent = text;
  box.appendChild(msgEl);
  box.scrollTop = box.scrollHeight;

  if (type === "received") {
    elements.btnChatCaptain.style.boxShadow = "0 0 15px rgba(209, 161, 21, 0.4)";
    setTimeout(() => { elements.btnChatCaptain.style.boxShadow = ""; }, 1500);
  }
}

// ==================== WALLET & STATE UPDATES ====================
function toggleModal(isOpen) {
  if (isOpen) {
    elements.walletModal.classList.remove("hidden");
    elements.modalWalletBalance.textContent = state.earnings;

    if (state.currentUser) {
      const nameDisp = document.getElementById("user-full-name-display");
      const rollDisp = document.getElementById("user-rollno-display");
      const vehDisp = document.getElementById("user-vehicle-display");
      const plateDisp = document.getElementById("user-plate-display");
      const phoneDisp = document.getElementById("user-phone-display");
      const upiDisp = document.getElementById("user-upi-display");
      const imgDisp = document.getElementById("modal-profile-img");

      if (nameDisp) nameDisp.textContent = state.currentUser.fullName;
      if (rollDisp) rollDisp.textContent = "Roll No: " + state.currentUser.rollNo;
      if (vehDisp) vehDisp.textContent = "Vehicle: " + (state.currentUser.vehicleInfo || "None");
      if (plateDisp) plateDisp.textContent = "Plate No: " + (state.currentUser.plateNo || "");
      if (phoneDisp) phoneDisp.textContent = "Phone: " + (state.currentUser.phone || "-");
      if (upiDisp) upiDisp.textContent = "UPI ID: " + (state.currentUser.upiId || "-");
      if (imgDisp && state.currentUser.img) imgDisp.src = state.currentUser.img;
    }
  } else {
    elements.walletModal.classList.add("hidden");
    const editFields = document.getElementById("profile-edit-fields");
    const viewFields = document.getElementById("profile-view-fields");
    if (editFields && viewFields) {
      editFields.classList.add("hidden");
      viewFields.classList.remove("hidden");
    }
  }
}

async function updateEarningsText() {
  elements.userBalance.textContent = state.earnings;
  elements.capStatEarnings.textContent = state.earnings;
  elements.capStatTrips.textContent = state.tripsCount;
  localStorage.setItem("captain_earnings", state.earnings);
  localStorage.setItem("captain_trips", state.tripsCount);
  
  if (state.currentUser) {
    state.currentUser.balance = state.earnings;
    localStorage.setItem("logged_in_user", JSON.stringify(state.currentUser));
    
    // Sync balance in Cloudinary backend
    try {
      const users = await loadUsersFromCloud();
      const userIndex = users.findIndex(u => u.username === state.currentUser.username);
      if (userIndex !== -1) {
        users[userIndex].balance = state.earnings;
        await saveUsersToCloud(users);
        console.log("[Cloudinary] Balance synced successfully.");
      }
    } catch (err) {
      console.warn("Failed to sync balance with Cloudinary", err);
    }
  }
}

// ==================== REAL-TIME NETWORK ENGINE LISTENER ====================
registerRealtimeHandler(function(msg) {
  if (msg.type === "RIDE_REQUEST") {
    state.activeRequest = msg.data;
    if (state.status === "online") {
      renderIncomingRequests();
      showToast("Incoming Ride Request!", `From ${msg.riderName || 'Rider'}`, "info");
    }
  }

  else if (msg.type === "CANCEL_REQUEST") {
    state.activeRequest = null;
    if (state.status === "online") {
      renderIncomingRequests();
      showToast("Request Cancelled", "Rider cancelled the search.", "warning");
    }
  }

  else if (msg.type === "CHAT_MESSAGE") {
    if (msg.data.sender === "rider") {
      addChatMessageElement("received", msg.data.text);
    }
  }

  else if (msg.type === "CANCEL_TRIP") {
    alert("Rider has cancelled this trip.");
    if (simInterval) clearInterval(simInterval);
    
    state.activeTrip = null;
    state.status = "online";
    elements.captainNavCard.classList.add("hidden");
    elements.incomingRequestsPanel.classList.remove("hidden");
    
    clearTripMarkers();
    renderIncomingRequests();
    recenterMapOnCampus();
  }

  else if (msg.type === "PAYMENT_COMPLETED") {
    if (msg.data.captainUsername === state.currentUser.username) {
      // Reload user record from Cloudinary to get updated balance
      (async () => {
        try {
          const users = await loadUsersFromCloud();
          const freshUser = users.find(u => u.username === state.currentUser.username);
          if (freshUser) {
            state.earnings = freshUser.balance;
            state.currentUser.balance = freshUser.balance;
            localStorage.setItem("logged_in_user", JSON.stringify(state.currentUser));
          }
          
          state.tripsCount += 1;
          
          // Update earnings UI
          elements.userBalance.textContent = state.earnings;
          elements.capStatEarnings.textContent = state.earnings;
          elements.capStatTrips.textContent = state.tripsCount;
          localStorage.setItem("captain_earnings", state.earnings);
          localStorage.setItem("captain_trips", state.tripsCount);
          
          showToast("Payment Confirmed", `Received payout: ${msg.data.payout} RS! Commission of ${msg.data.commission} RS sent to 8608672282.`, "success");
          
          // Reset portal back to online scanner
          state.activeTrip = null;
          state.status = "online";
          elements.captainNavCard.classList.add("hidden");
          elements.incomingRequestsPanel.classList.remove("hidden");
          elements.btnNavAction.disabled = false;
          clearTripMarkers();
          renderIncomingRequests();
        } catch (err) {
          console.error("Failed to load payout details:", err);
        }
      })();
    }
  }
});

function recenterMapOnCampus() {
  map.setView(COLLEGES[activeCollegeKey].center, COLLEGES[activeCollegeKey].zoom);
}

// ==================== INITIALIZATION ====================
window.addEventListener("DOMContentLoaded", () => {
  initCaptainMap();
  setupCaptainUI();
});

// ==================== USER REGISTRATION & LOGIN FLOW ====================
function setupAuthFlow() {
  const overlay = document.getElementById("login-overlay");
  if (!overlay) return;
  
  if (state.currentUser) {
    overlay.classList.add("hidden");
    state.earnings = state.currentUser.balance;
    updateEarningsText();
    updateCaptainProfileInfo();
    
    // Update profile displays
    const userFullName = document.getElementById("user-full-name");
    const avatarImg = document.getElementById("user-avatar-img");
    if (userFullName) userFullName.textContent = state.currentUser.fullName;
    if (avatarImg) avatarImg.title = `Logged in as ${state.currentUser.username}`;
    
    // Fill tabs modal
    const modalBal = document.getElementById("modal-wallet-balance");
    if (modalBal) modalBal.textContent = state.earnings;
    
    // Modify profile modal fields to show actual vehicle info
    const vehicleP = document.querySelector('.profile-main p:nth-of-type(2)');
    const rollP = document.querySelector('.profile-main p:nth-of-type(1)');
    if (rollP) rollP.textContent = `Roll No: ${state.currentUser.rollNo}`;
    if (vehicleP) vehicleP.textContent = `Vehicle: ${state.currentUser.vehicleInfo || 'None'} (${state.currentUser.plateNo || ''})`;
  } else {
    overlay.classList.remove("hidden");
  }

  // Bind logout button
  const btnLogout = document.getElementById("btn-logout");
  if (btnLogout) {
    btnLogout.addEventListener("click", () => {
      localStorage.removeItem("logged_in_user");
      window.location.reload();
    });
  }

  // Bind tab switching
  const tabLoginBtn = document.getElementById("tab-login-btn");
  const tabRegisterBtn = document.getElementById("tab-register-btn");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");

  if (tabLoginBtn && tabRegisterBtn) {
    tabLoginBtn.addEventListener("click", () => {
      tabLoginBtn.classList.add("active");
      tabRegisterBtn.classList.remove("active");
      loginForm.classList.remove("hidden");
      registerForm.classList.add("hidden");
    });

    tabRegisterBtn.addEventListener("click", () => {
      tabRegisterBtn.classList.add("active");
      tabLoginBtn.classList.remove("active");
      registerForm.classList.remove("hidden");
      loginForm.classList.add("hidden");
      initBiometricValidators();
    });
  }

  // Handle Login submission
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const usernameInput = document.getElementById("login-username").value.trim();
        const passwordInput = document.getElementById("login-password").value;

        // 1. Fetch users from Cloudinary
        const users = await loadUsersFromCloud();
        
        // 2. Find matching user
        const user = users.find(u => u.username === usernameInput && u.password === passwordInput);
        
        if (user) {
          if (user.role !== "captain") {
            alert("This is the Captain Portal. Please login with a Captain account, or register a Captain account here.");
            return;
          }
          state.currentUser = user;
          state.earnings = user.balance;
          localStorage.setItem("logged_in_user", JSON.stringify(user));
          
          overlay.classList.add("hidden");
          updateEarningsText();
          updateCaptainProfileInfo();
          
          const userFullName = document.getElementById("user-full-name");
          if (userFullName) userFullName.textContent = user.fullName;
          
          const vehicleP = document.querySelector('.profile-main p:nth-of-type(2)');
          const rollP = document.querySelector('.profile-main p:nth-of-type(1)');
          if (rollP) rollP.textContent = `Roll No: ${user.rollNo}`;
          if (vehicleP) vehicleP.textContent = `Vehicle: ${user.vehicleInfo || 'None'} (${user.plateNo || ''})`;

          showToast("Success", `Welcome back, Captain ${user.fullName}!`, "success");
        } else {
          alert("Invalid username or password");
        }
      } catch (err) {
        console.error("Login request error:", err);
        alert("Login Exception: " + err.message);
      }
    });
  }

  // Handle Registration submission
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const usernameEl = document.getElementById("reg-username");
        const passwordEl = document.getElementById("reg-password");
        const fullnameEl = document.getElementById("reg-fullname");
        const rollnoEl = document.getElementById("reg-rollno");
        const vehicleEl = document.getElementById("reg-vehicle");
        const plateEl = document.getElementById("reg-plate");
        const phoneEl = document.getElementById("reg-phone");
        const upiEl = document.getElementById("reg-upi");
 
        if (!usernameEl || !passwordEl || !fullnameEl || !rollnoEl || !vehicleEl || !plateEl || !phoneEl || !upiEl) {
          alert("Error: One or more registration inputs were not found in the DOM!");
          return;
        }

        // Biometrics validations
        if (!upiVerified) {
          alert("Please enter a valid UPI ID (e.g. username@bank)!");
          return;
        }
        if (!faceVerified) {
          alert("Please complete Face Verification first!");
          return;
        }

        const usernameInput = usernameEl.value.trim();
        const passwordInput = passwordEl.value;
        const fullnameInput = fullnameEl.value.trim();
        const rollnoInput = rollnoEl.value.trim();
        const vehicleInput = vehicleEl.value.trim();
        const plateInput = plateEl.value.trim();
        const phoneInput = phoneEl.value.trim();
        const upiInput = upiEl.value.trim();

        // 1. Fetch current users list from Cloudinary
        const users = await loadUsersFromCloud();
        
        // 2. Check if username already exists
        const exists = users.some(u => u.username.toLowerCase() === usernameInput.toLowerCase());
        if (exists) {
          alert("Username already exists!");
          return;
        }

        // 3. Add new captain
        const newUser = {
          username: usernameInput,
          password: passwordInput,
          role: "captain",
          fullName: fullnameInput,
          rollNo: rollnoInput,
          phone: phoneInput,
          upiId: upiInput,
          img: capturedFaceDataUrl || "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=100",
          balance: 0,
          vehicleInfo: vehicleInput,
          plateNo: plateInput
        };
        users.push(newUser);

        // 4. Save updated list to Cloudinary
        await saveUsersToCloud(users);

        alert("Captain account created successfully! Please login with your new account.");
        tabLoginBtn.click();
        document.getElementById("login-username").value = usernameInput;
        document.getElementById("login-password").value = passwordInput;
      } catch (err) {
        console.error("Registration error:", err);
        alert("Registration Exception: " + err.message);
      }
    });
  }
}
