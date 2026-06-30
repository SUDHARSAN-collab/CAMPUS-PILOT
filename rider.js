/**
 * Campus Pilot - Rider Controller
 * Handles map pinning, geocoding lookups, ride requests,
 * and real-time cross-tab sync with captain.html using BroadcastChannel.
 */

// ==================== STATE VARIABLES ====================
let state = {
  status: "idle", // "idle", "searching", "active", "completed"
  currentUser: JSON.parse(localStorage.getItem("logged_in_user")) || null,
  balance: 520,
  co2Saved: parseFloat(localStorage.getItem("rider_co2")) || 18.6,
  activePickup: "",
  activeDropoff: "",
  activeRideType: "bike",
  activeRideCost: 15,
  selectedRating: 0,
  customPickupCoords: null,
  customDropoffCoords: null,
  activeTrip: null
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

// DOM Elements
const elements = {
  collegeSelect: document.getElementById("college-select"),
  co2Stats: document.getElementById("co2-stats"),
  userBalance: document.getElementById("user-balance"),
  profileToggle: document.getElementById("profile-toggle"),
  walletToggle: document.getElementById("wallet-toggle"),
  
  // Controls
  riderPickupText: document.getElementById("rider-pickup-text"),
  btnGpsPickup: document.getElementById("btn-gps-pickup"),
  riderDropoff: document.getElementById("rider-dropoff"),
  vehicleOptions: document.querySelectorAll(".vehicle-option"),
  btnRequestRide: document.getElementById("btn-request-ride"),
  
  // Searching
  riderSearchingCard: document.getElementById("rider-searching-card"),
  btnCancelRequest: document.getElementById("btn-cancel-request"),
  
  // Active
  riderTripCard: document.getElementById("rider-trip-card"),
  riderTripStatus: document.getElementById("rider-trip-status"),
  riderTripEta: document.getElementById("rider-trip-eta"),
  tripCaptainImg: document.getElementById("trip-captain-img"),
  tripCaptainName: document.getElementById("trip-captain-name"),
  tripCaptainPlate: document.getElementById("trip-captain-plate"),
  tripCaptainVehicle: document.getElementById("trip-captain-vehicle"),
  btnCancelActiveTrip: document.getElementById("btn-cancel-active-trip"),
  riderMeterDistance: document.getElementById("rider-meter-distance"),
  riderMeterFare: document.getElementById("rider-meter-fare"),
  riderOtpDisplay: document.getElementById("rider-otp-display"),
  
  // Chat
  btnChatRider: document.getElementById("btn-chat-rider"),
  riderChatPanel: document.getElementById("rider-chat-panel"),
  closeChatRiderBtn: document.getElementById("close-chat-rider-btn"),
  riderChatMessages: document.getElementById("rider-chat-messages"),
  riderChatInput: document.getElementById("rider-chat-input"),
  btnSendRiderChat: document.getElementById("btn-send-rider-chat"),
  riderQuickReplies: document.getElementById("rider-quick-replies"),
  
  // Complete
  riderCompleteCard: document.getElementById("rider-complete-card"),
  completePaid: document.getElementById("complete-paid"),
  completeCo2: document.getElementById("complete-co2"),
  ratingStars: document.querySelectorAll(".stars-rating i"),
  feedbackText: document.getElementById("feedback-text"),
  btnCloseComplete: document.getElementById("btn-close-complete"),
  
  // Map buttons
  btnRecenterMap: document.getElementById("btn-recenter-map"),
  btnToggleHotspots: document.getElementById("btn-toggle-hotspots"),
  btnToggleSatellite: document.getElementById("btn-toggle-satellite"),
  
  // Pin overlays
  btnPinPickup: document.getElementById("btn-pin-pickup"),
  btnPinDropoff: document.getElementById("btn-pin-dropoff"),
  mapSelectionHint: document.getElementById("map-selection-hint"),
  mapHintText: document.getElementById("map-hint-text"),
  
  // Modals
  walletModal: document.getElementById("wallet-modal"),
  btnCloseWallet: document.getElementById("btn-close-wallet"),
  modalWalletBalance: document.getElementById("modal-wallet-balance"),
  totalCo2Saved: document.getElementById("total-co2-saved"),
  btnTopUps: document.querySelectorAll(".btn-top-up")
};

// ==================== MAP INITIALIZATION ====================
function initRiderMap() {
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
  map.on('click', handleMapClick);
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

// ==================== MAP INTERACTION AND PINNING ====================
async function setPickupAtCoords(lat, lng, optionalName = null) {
  const coordsKey = `custom_${lat.toFixed(5)}_${lng.toFixed(5)}`;
  const displayCoords = optionalName || `Map: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`;

  state.activePickup = coordsKey;
  state.customPickupCoords = [lat, lng];
  CAMPUS_HOTSPOTS[coordsKey] = { name: displayCoords, coords: [lat, lng], desc: "Geocoded location" };
  elements.riderPickupText.value = displayCoords;

  const pickupIcon = L.divIcon({ className: 'pulse-marker', iconSize: [14, 14] });
  if (markers.pickup) map.removeLayer(markers.pickup);
  markers.pickup = L.marker([lat, lng], { icon: pickupIcon }).addTo(map)
    .bindPopup(`<strong>Pickup:</strong> ${displayCoords}`).openPopup();

  if (state.activePickup && state.activeDropoff) {
    const pCoords = CAMPUS_HOTSPOTS[state.activePickup].coords;
    const dCoords = CAMPUS_HOTSPOTS[state.activeDropoff].coords;
    
    if (routeLine) map.removeLayer(routeLine);
    routeLine = L.polyline([pCoords, dCoords], {
      color: '#ff6b35',
      dashArray: '5, 10',
      weight: 3,
      opacity: 0.8
    }).addTo(map);

    const bounds = L.latLngBounds([pCoords, dCoords]);
    map.fitBounds(bounds, { padding: [50, 50] });
  }

  calculateFares();
  cancelMapSelectionMode();

  if (!optionalName) {
    showToast("Geocoding Location", "Looking up address...", "info");
    const addressName = await getAddressFromCoords(lat, lng);
    CAMPUS_HOTSPOTS[coordsKey].name = addressName;
    elements.riderPickupText.value = addressName;
    if (markers.pickup) {
      markers.pickup.setPopupContent(`<strong>Pickup:</strong> ${addressName}`);
    }
    showToast("Location Pinned", `Set: ${addressName}`, "success");
  } else {
    showToast("Location Pinned", `Set: ${optionalName}`, "success");
  }
}

async function handleMapClick(e) {
  const lat = e.latlng.lat;
  const lng = e.latlng.lng;

  const activeCol = COLLEGES[activeCollegeKey];
  const campusCenterLatLng = L.latLng(activeCol.center);
  const clickLatLng = L.latLng(lat, lng);
  const distKm = campusCenterLatLng.distanceTo(clickLatLng) / 1000;

  if (distKm > 5) {
    showToast("Out of Service Zone", "Campus Pilot operates within a 5km radius of the campus center.", "error");
    return;
  }

  let target = mapSelectionMode;
  if (!target) {
    if (!state.activePickup) {
      target = "pickup";
    } else {
      target = "dropoff";
    }
  }

  if (target === "pickup") {
    await setPickupAtCoords(lat, lng);
  } else {
    const coordsKey = `custom_${lat.toFixed(5)}_${lng.toFixed(5)}`;
    const displayCoords = `Map: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`;

    const dropdown = elements.riderDropoff;
    const tempOption = document.createElement("option");
    tempOption.value = coordsKey;
    tempOption.textContent = "Resolving Address...";
    
    const existingMapOpt = dropdown.querySelector('option[value^="custom_"]');
    if (existingMapOpt) dropdown.removeChild(existingMapOpt);
    
    dropdown.appendChild(tempOption);
    dropdown.value = coordsKey;

    state.activeDropoff = coordsKey;
    state.customDropoffCoords = [lat, lng];
    CAMPUS_HOTSPOTS[coordsKey] = { name: displayCoords, coords: [lat, lng], desc: "Pinned location" };
    
    const dropoffIcon = L.divIcon({ className: 'pulse-marker dropoff', iconSize: [14, 14] });
    if (markers.dropoff) map.removeLayer(markers.dropoff);
    markers.dropoff = L.marker([lat, lng], { icon: dropoffIcon }).addTo(map)
      .bindPopup(`<strong>Dropoff:</strong> Map Pinned Point`);

    if (state.activePickup && state.activeDropoff) {
      const pCoords = CAMPUS_HOTSPOTS[state.activePickup].coords;
      const dCoords = CAMPUS_HOTSPOTS[state.activeDropoff].coords;
      
      if (routeLine) map.removeLayer(routeLine);
      routeLine = L.polyline([pCoords, dCoords], {
        color: '#ff6b35',
        dashArray: '5, 10',
        weight: 3,
        opacity: 0.8
      }).addTo(map);

      const bounds = L.latLngBounds([pCoords, dCoords]);
      map.fitBounds(bounds, { padding: [50, 50] });
    }

    calculateFares();
    cancelMapSelectionMode();

    showToast("Geocoding Location", "Looking up address...", "info");
    const addressName = await getAddressFromCoords(lat, lng);
    
    CAMPUS_HOTSPOTS[coordsKey].name = addressName;
    const tempOptionEl = elements.riderDropoff.querySelector(`option[value="${coordsKey}"]`);
    if (tempOptionEl) tempOptionEl.textContent = addressName;
    
    showToast("Location Pinned", `Set: ${addressName}`, "success");
  }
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

function cancelMapSelectionMode() {
  mapSelectionMode = null;
  elements.mapSelectionHint.classList.add("hidden");
  document.getElementById("map").style.cursor = "";
  elements.btnPinPickup.classList.remove("active");
  elements.btnPinDropoff.classList.remove("active");
}

// ==================== CALCULATION SYSTEM ====================
function calculateFares() {
  const pickupKey = state.activePickup;
  const dropoffKey = elements.riderDropoff.value;
  
  if (!pickupKey || !dropoffKey) return;
  
  const pickup = CAMPUS_HOTSPOTS[pickupKey];
  const dropoff = CAMPUS_HOTSPOTS[dropoffKey];
  
  const distMeters = L.latLng(pickup.coords).distanceTo(L.latLng(dropoff.coords));
  // Calculate fare by 20 Coins per 100 meters
  const finalPrice = Math.ceil(distMeters / 100) * 20;
  
  state.activeRideCost = finalPrice;
  state.activeRideDistanceM = distMeters;

  elements.vehicleOptions.forEach(opt => {
    opt.querySelector(".price-val").textContent = finalPrice;
  });

  const distKm = distMeters / 1000;
  const speed = { bike: 20, auto: 15, scooter: 10 };
  const timeMin = Math.max(1, Math.round((distKm / speed[state.activeRideType]) * 60 + 1));
  
  document.querySelector('.vehicle-option[data-type="bike"] .v-time').textContent = `${timeMin} min away`;
  document.querySelector('.vehicle-option[data-type="auto"] .v-time').textContent = `${timeMin + 2} min away`;
}

// ==================== PORTAL LOGIC ====================
function populateLocations() {
  const select = elements.riderDropoff;
  while (select.options.length > 1) select.remove(1);
  
  Object.entries(CAMPUS_HOTSPOTS).forEach(([key, spot]) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = spot.name;
    select.appendChild(option);
  });
}

function setupRiderUI() {
  setupAuthFlow();
  
  // Theme Toggle Button Init
  const themeToggle = document.getElementById("theme-toggle");
  if (themeToggle) {
    document.body.classList.remove("dark-theme");
    document.body.classList.add("light-theme");
    localStorage.setItem("theme", "light");
    themeToggle.style.display = "none";
  }

  populateLocations();
  updateBalancesText();

  // GPS Position Button Init
  if (elements.btnGpsPickup) {
    elements.btnGpsPickup.addEventListener("click", () => {
      if (!navigator.geolocation) {
        alert("Geolocation is not supported by your browser!");
        return;
      }
      
      showToast("GPS Position", "Accessing device GPS...", "info");
      
      navigator.geolocation.getCurrentPosition(async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        
        // Check if within service zone (5km from center)
        const activeCol = COLLEGES[activeCollegeKey];
        const campusCenterLatLng = L.latLng(activeCol.center);
        const clickLatLng = L.latLng(lat, lng);
        const distKm = campusCenterLatLng.distanceTo(clickLatLng) / 1000;

        if (distKm > 5) {
          showToast("Out of Service Zone", "Your GPS position is outside our 5km service radius.", "error");
          return;
        }

        map.setView([lat, lng], 17);
        await setPickupAtCoords(lat, lng);
      }, (error) => {
        console.warn("GPS Access Error:", error);
        alert("Unable to access GPS location. Please check location permissions.");
      }, {
        enableHighAccuracy: true,
        timeout: 8000
      });
    });
  }

  // Manual Input keypress (Enter) Search geocoding
  if (elements.riderPickupText) {
    elements.riderPickupText.addEventListener("keypress", async (e) => {
      if (e.key === "Enter") {
        const query = elements.riderPickupText.value.trim();
        if (!query) return;

        showToast("Searching Location", `Looking up "${query}"...`, "info");
        
        try {
          const searchUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
          const response = await fetch(searchUrl, {
            headers: { 'User-Agent': 'CampusPilot/1.0' }
          });
          
          if (response.ok) {
            const results = await response.json();
            if (results && results.length > 0) {
              const lat = parseFloat(results[0].lat);
              const lng = parseFloat(results[0].lon);
              const displayName = results[0].display_name.split(',').slice(0, 2).join(', ');

              // Check if within service zone (5km from center)
              const activeCol = COLLEGES[activeCollegeKey];
              const campusCenterLatLng = L.latLng(activeCol.center);
              const clickLatLng = L.latLng(lat, lng);
              const distKm = campusCenterLatLng.distanceTo(clickLatLng) / 1000;

              if (distKm > 5) {
                showToast("Out of Service Zone", `"${query}" is outside our 5km service radius.`, "error");
                return;
              }

              map.setView([lat, lng], 17);
              await setPickupAtCoords(lat, lng, displayName);
            } else {
              showToast("No Results", `Could not find coordinates for "${query}".`, "error");
            }
          }
        } catch (err) {
          console.error("Search error:", err);
          showToast("Error", "Failed to search location.", "error");
        }
      }
    });
  }

  // Pin Buttons
  elements.btnPinPickup.addEventListener("click", () => {
    if (mapSelectionMode === "pickup") cancelMapSelectionMode();
    else {
      cancelMapSelectionMode();
      mapSelectionMode = "pickup";
      elements.btnPinPickup.classList.add("active");
      elements.mapHintText.textContent = "Click on the map to set PICKUP point";
      elements.mapSelectionHint.classList.remove("hidden");
      document.getElementById("map").style.cursor = "crosshair";
    }
  });

  elements.btnPinDropoff.addEventListener("click", () => {
    if (mapSelectionMode === "dropoff") cancelMapSelectionMode();
    else {
      cancelMapSelectionMode();
      mapSelectionMode = "dropoff";
      elements.btnPinDropoff.classList.add("active");
      elements.mapHintText.textContent = "Click on the map to set DROPOFF point";
      elements.mapSelectionHint.classList.remove("hidden");
      document.getElementById("map").style.cursor = "crosshair";
    }
  });

  // College select change
  elements.collegeSelect.value = activeCollegeKey;
  elements.collegeSelect.addEventListener("change", (e) => {
    cancelActiveTrip();
    activeCollegeKey = e.target.value;
    localStorage.setItem("active_college", activeCollegeKey);
    CAMPUS_HOTSPOTS = COLLEGES[activeCollegeKey].hotspots;
    populateLocations();
    
    const activeCol = COLLEGES[activeCollegeKey];
    map.setView(activeCol.center, activeCol.zoom);
    renderHotspotsOnMap();
  });

  // Vehicle choices
  elements.vehicleOptions.forEach(opt => {
    opt.addEventListener("click", () => {
      elements.vehicleOptions.forEach(o => o.classList.remove("active"));
      opt.classList.add("active");
      state.activeRideType = opt.getAttribute("data-type");
      calculateFares();
    });
  });

  elements.riderDropoff.addEventListener("change", calculateFares);

  // Booking Ride
  elements.btnRequestRide.addEventListener("click", startRideBooking);
  elements.btnCancelRequest.addEventListener("click", cancelRideBooking);
  elements.btnCancelActiveTrip.addEventListener("click", cancelActiveTrip);

  // Floating controls
  elements.btnRecenterMap.addEventListener("click", () => {
    map.setView(COLLEGES[activeCollegeKey].center, COLLEGES[activeCollegeKey].zoom);
  });
  elements.btnToggleHotspots.addEventListener("click", () => {
    showHotspots = !showHotspots;
    elements.btnToggleHotspots.classList.toggle("active", showHotspots);
    renderHotspotsOnMap();
  });
  elements.btnToggleSatellite.addEventListener("click", toggleMapSatellite);

  // Wallet Top-ups
  elements.walletToggle.addEventListener("click", () => toggleModal(true));
  elements.profileToggle.addEventListener("click", () => toggleModal(true));
  elements.btnCloseWallet.addEventListener("click", () => toggleModal(false));
  elements.btnTopUps.forEach(btn => {
    btn.addEventListener("click", () => addCoins(parseInt(btn.getAttribute("data-amount"))));
  });

  // Done button completes trip loop
  elements.btnCloseComplete.addEventListener("click", resetRiderBackToSearch);

  // Rating Stars
  elements.ratingStars.forEach(star => {
    star.addEventListener("click", () => {
      const val = parseInt(star.getAttribute("data-rating"));
      state.selectedRating = val;
      elements.ratingStars.forEach((s, idx) => {
        s.className = idx < val ? "fa-solid fa-star active" : "fa-regular fa-star";
      });
    });
  });

  // Chat panel
  elements.btnChatRider.addEventListener("click", () => toggleChat(true));
  elements.closeChatRiderBtn.addEventListener("click", () => toggleChat(false));
  elements.btnSendRiderChat.addEventListener("click", sendRiderChat);
  elements.riderChatInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendRiderChat();
  });

  // Quick replies
  elements.riderQuickReplies.querySelectorAll(".quick-reply-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      sendChatMessage(btn.textContent);
    });
  });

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
      const newPhone = document.getElementById("edit-phone").value.trim();
      const newUpi = document.getElementById("edit-upi").value.trim();

      if (!newName || !newRoll || !newPhone || !newUpi) {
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
          users[userIndex].phone = newPhone;
          users[userIndex].upiId = newUpi;

          await saveUsersToCloud(users);

          state.currentUser.fullName = newName;
          state.currentUser.rollNo = newRoll;
          state.currentUser.phone = newPhone;
          state.currentUser.upiId = newUpi;
          localStorage.setItem("logged_in_user", JSON.stringify(state.currentUser));

          document.getElementById("user-full-name-display").textContent = newName;
          document.getElementById("user-rollno-display").textContent = "Roll No: " + newRoll;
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

// ==================== BOOKING ACTIONS ====================
function startRideBooking() {
  const pickupKey = state.activePickup;
  const dropoffKey = elements.riderDropoff.value;

  if (!pickupKey || !dropoffKey) {
    alert("Please select both pickup and dropoff points!");
    return;
  }

  // Online UPI Pay is active. Balance checks bypassed.

  state.status = "searching";
  document.querySelector(".booking-card").classList.add("hidden");
  elements.riderSearchingCard.classList.remove("hidden");

  document.getElementById("mini-route-from").textContent = CAMPUS_HOTSPOTS[pickupKey].name;
  document.getElementById("mini-route-to").textContent = CAMPUS_HOTSPOTS[dropoffKey].name;
  document.getElementById("mini-price").textContent = state.activeRideCost;

  // Generate random 4-digit boarding OTP
  state.rideOtp = Math.floor(1000 + Math.random() * 9000);
  elements.riderOtpDisplay.textContent = state.rideOtp;

  // Broadcast ride request to Online Captains!
  const dist = (L.latLng(CAMPUS_HOTSPOTS[pickupKey].coords).distanceTo(L.latLng(CAMPUS_HOTSPOTS[dropoffKey].coords)) / 1000).toFixed(2);
  
  sendRealtimeMessage("RIDE_REQUEST", {
    riderName: state.currentUser.fullName,
    riderPhone: state.currentUser.phone || "",
    pickupName: CAMPUS_HOTSPOTS[pickupKey].name,
    pickupCoords: CAMPUS_HOTSPOTS[pickupKey].coords,
    dropoffName: CAMPUS_HOTSPOTS[dropoffKey].name,
    dropoffCoords: CAMPUS_HOTSPOTS[dropoffKey].coords,
    payout: state.activeRideCost,
    distance: dist,
    otp: state.rideOtp
  });

  showToast("Searching", "Broadcasted ride request to captains in area.", "info");
}

function cancelRideBooking() {
  state.status = "idle";
  document.querySelector(".booking-card").classList.remove("hidden");
  elements.riderSearchingCard.classList.add("hidden");
  clearTripMarkers();

  // Broadcast cancellation
  sendRealtimeMessage("CANCEL_REQUEST");
}

function cancelActiveTrip() {
  alert("Commute has been cancelled.");
  state.status = "idle";
  state.activeTrip = null;
  
  elements.riderTripCard.classList.add("hidden");
  elements.riderSearchingCard.classList.add("hidden");
  document.querySelector(".booking-card").classList.remove("hidden");
  
  clearTripMarkers();
  
  // Broadcast cancel
  sendRealtimeMessage("CANCEL_TRIP");
}

function clearTripMarkers() {
  if (markers.pickup) { map.removeLayer(markers.pickup); markers.pickup = null; }
  if (markers.dropoff) { map.removeLayer(markers.dropoff); markers.dropoff = null; }
  if (markers.captain) { map.removeLayer(markers.captain); markers.captain = null; }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
}

function resetRiderBackToSearch() {
  state.status = "idle";
  elements.riderPickupText.value = "";
  elements.riderPickupText.placeholder = "Click map to set Pickup...";
  elements.riderDropoff.value = "";
  elements.riderCompleteCard.classList.add("hidden");
  document.querySelector(".booking-card").classList.remove("hidden");

  const dMapOpt = elements.riderDropoff.querySelector('option[value^="custom_"]');
  if (dMapOpt) elements.riderDropoff.removeChild(dMapOpt);
  state.customPickupCoords = null;
  state.customDropoffCoords = null;

  state.selectedRating = 0;
  elements.ratingStars.forEach(s => s.className = "fa-regular fa-star");
  elements.feedbackText.value = "";

  clearTripMarkers();
  map.setView(COLLEGES[activeCollegeKey].center, COLLEGES[activeCollegeKey].zoom);
}

// ==================== CHAT SYSTEM ====================
function toggleChat(isOpen) {
  if (isOpen) {
    elements.riderChatPanel.classList.remove("hidden");
    elements.riderChatMessages.scrollTop = elements.riderChatMessages.scrollHeight;
  } else {
    elements.riderChatPanel.classList.add("hidden");
  }
}

function sendRiderChat() {
  const text = elements.riderChatInput.value.trim();
  if (!text) return;
  sendChatMessage(text);
  elements.riderChatInput.value = "";
}

function sendChatMessage(text) {
  addChatMessageElement("sent", text);
  
  // Broadcast chat message
  sendRealtimeMessage("CHAT_MESSAGE", { sender: "rider", text: text });
}

function addChatMessageElement(type, text) {
  const box = elements.riderChatMessages;
  const msgEl = document.createElement("div");
  msgEl.className = `chat-msg ${type}`;
  msgEl.textContent = text;
  box.appendChild(msgEl);
  box.scrollTop = box.scrollHeight;

  if (type === "received") {
    elements.btnChatRider.style.boxShadow = "0 0 15px rgba(209, 161, 21, 0.4)";
    setTimeout(() => { elements.btnChatRider.style.boxShadow = ""; }, 1500);
  }
}

// ==================== WALLET MODAL ====================
function toggleModal(isOpen) {
  if (isOpen) {
    elements.walletModal.classList.remove("hidden");
    if (elements.modalWalletBalance) {
      elements.modalWalletBalance.textContent = state.balance;
    }
    elements.totalCo2Saved.textContent = `${state.co2Saved.toFixed(1)} kg`;

    if (state.currentUser) {
      const nameDisp = document.getElementById("user-full-name-display");
      const rollDisp = document.getElementById("user-rollno-display");
      const phoneDisp = document.getElementById("user-phone-display");
      const upiDisp = document.getElementById("user-upi-display");
      const imgDisp = document.getElementById("modal-profile-img");

      if (nameDisp) nameDisp.textContent = state.currentUser.fullName;
      if (rollDisp) rollDisp.textContent = "Roll No: " + state.currentUser.rollNo;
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

function addCoins(amt) {
  state.balance += amt;
  updateBalancesText();
  if (elements.modalWalletBalance) {
    elements.modalWalletBalance.textContent = state.balance;
  }
}

async function updateBalancesText() {
  if (elements.userBalance) {
    elements.userBalance.textContent = state.balance;
  }
  elements.co2Stats.textContent = `${state.co2Saved.toFixed(1)} kg`;
  localStorage.setItem("rider_balance", state.balance);
  localStorage.setItem("rider_co2", state.co2Saved);
  
  if (state.currentUser) {
    state.currentUser.balance = state.balance;
    localStorage.setItem("logged_in_user", JSON.stringify(state.currentUser));
    
    // Sync balance in Cloudinary backend
    try {
      const users = await loadUsersFromCloud();
      const userIndex = users.findIndex(u => u.username === state.currentUser.username);
      if (userIndex !== -1) {
        users[userIndex].balance = state.balance;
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
  if (msg.type === "ACCEPT_REQUEST") {
    // Trip accepted by captain!
    const cap = msg.data.captain;
    state.status = "active";
    state.arrivalNotified = false;
    state.activeTrip = { captain: cap, coords: msg.data.startCoords, stage: "accepted" };

    elements.riderSearchingCard.classList.add("hidden");
    elements.riderTripCard.classList.remove("hidden");

    elements.riderTripStatus.textContent = "Captain is arriving";
    elements.riderTripEta.textContent = "ETA resolving...";
    
    elements.tripCaptainImg.src = cap.img;
    elements.tripCaptainName.textContent = cap.name;
    elements.tripCaptainPlate.textContent = cap.plate;
    elements.tripCaptainVehicle.textContent = cap.vehicle;

    const btnCall = document.getElementById("btn-call-captain");
    if (btnCall) {
      btnCall.onclick = () => {
        const ph = cap.phone;
        if (ph) {
          window.location.href = `tel:${ph}`;
        } else {
          alert("Pilot's mobile number is not available.");
        }
      };
    }

    elements.riderChatMessages.innerHTML = "";
    
    // Draw captain marker
    const bikeIcon = L.divIcon({
      className: 'custom-bike-marker',
      html: `<i class="fa-solid fa-motorcycle"></i>`,
      iconSize: [32, 32]
    });
    if (markers.captain) map.removeLayer(markers.captain);
    markers.captain = L.marker(msg.data.startCoords, { icon: bikeIcon }).addTo(map);

    showToast("Pilot Matched!", `${cap.name} is on the way to pick you up.`, "success");
  }
  
  else if (msg.type === "GPS_UPDATE") {
    // Captain is driving, update location
    const coords = msg.data.coords;
    const stage = msg.data.stage;
    const etaText = msg.data.etaText;

    if (markers.captain) {
      markers.captain.setLatLng(coords);
    }

    // Update real-time meter values if sent by captain
    if (msg.data.meterDistanceM !== undefined && msg.data.meterFare !== undefined) {
      elements.riderMeterDistance.textContent = Math.round(msg.data.meterDistanceM) + " m";
      elements.riderMeterFare.textContent = msg.data.meterFare + " RS";
      
      state.activeRideCost = msg.data.meterFare;
      state.activeRideDistanceM = msg.data.meterDistanceM;
    }

    if (stage === "arrived") {
      elements.riderTripStatus.textContent = "Pilot has arrived!";
      elements.riderTripEta.textContent = "Waiting";
      if (!state.arrivalNotified) {
        state.arrivalNotified = true;
        showToast("Pilot Arrived", "Your pilot has arrived at the pickup location!", "success");
        alert("🚗 Your Campus Pilot has arrived at your pickup location! Please share the OTP to start your commute.");
      }
    } else if (stage === "driving") {
      elements.riderTripStatus.textContent = "On the way";
      elements.riderTripEta.innerHTML = etaText;
    } else {
      elements.riderTripEta.innerHTML = etaText;
    }
  }

  else if (msg.type === "TRIP_STARTED") {
    elements.riderTripStatus.textContent = "Trip started";
    showToast("Trip Started", "Have a safe shared commute!", "info");
  }

  else if (msg.type === "TRIP_COMPLETED") {
    // Hide active trip card
    elements.riderTripCard.classList.add("hidden");

    const captainUsername = state.activeTrip?.captain?.username || "captain1";
    const captainName = state.activeTrip?.captain?.name || "Captain";
    const captainUpi = state.activeTrip?.captain?.upiId || "captain@upi";
    const distanceM = state.activeRideDistanceM || 1000;

    // Calculate split payout and commission
    const commission = parseFloat(Math.min(state.activeRideCost, (distanceM / 8) * 8).toFixed(2));
    const payout = parseFloat((state.activeRideCost - commission).toFixed(2));

    // Populate UPI payment modal elements
    document.getElementById("upi-total-amount").textContent = state.activeRideCost;
    document.getElementById("upi-pilot-details").textContent = `${captainName} (${captainUpi})`;
    document.getElementById("upi-pilot-amount").textContent = `${payout} RS`;
    document.getElementById("upi-commission-amount").textContent = `${commission} RS`;

    // Open UPI Payment simulation modal
    const upiPayModal = document.getElementById("upi-payment-modal");
    if (upiPayModal) {
      upiPayModal.classList.remove("hidden");
    }

    const btnConfirmUpi = document.getElementById("btn-confirm-upi-pay");
    const upiLoading = document.getElementById("upi-loading-state");

    if (btnConfirmUpi && upiLoading) {
      btnConfirmUpi.onclick = async () => {
        btnConfirmUpi.disabled = true;
        upiLoading.classList.remove("hidden");

        // Simulate secure UPI transfer (2.5 seconds)
        setTimeout(async () => {
          try {
            const users = await loadUsersFromCloud();

            // 1. Update Captain balance (credit net payout)
            const captainIndex = users.findIndex(u => u.username === captainUsername);
            if (captainIndex !== -1) {
              users[captainIndex].balance = parseFloat((users[captainIndex].balance + payout).toFixed(2));
            }

            // 2. Update Admin balance (credit commission)
            let adminIndex = users.findIndex(u => u.username === "8608672282" || u.rollNo === "8608672282");
            if (adminIndex === -1) {
              const adminAccount = {
                username: "8608672282",
                password: "adminpassword",
                role: "admin",
                fullName: "Platform Commission Account",
                rollNo: "8608672282",
                balance: 0
              };
              users.push(adminAccount);
              adminIndex = users.length - 1;
            }
            users[adminIndex].balance = parseFloat((users[adminIndex].balance + commission).toFixed(2));

            // Save updated database list to Cloudinary
            await saveUsersToCloud(users);
            console.log("[UPI Payment] Database splits updated on Cloud.");

            // 3. Broadcast PAYMENT_COMPLETED back to Captain
            sendRealtimeMessage("PAYMENT_COMPLETED", {
              payout: payout,
              commission: commission,
              captainUsername: captainUsername
            });

            // 4. Update local CO2 Saved stats
            const co2Add = parseFloat((state.activeRideCost * 0.05).toFixed(1));
            state.co2Saved += co2Add;
            localStorage.setItem("rider_co2", state.co2Saved);
            elements.co2Stats.textContent = `${state.co2Saved.toFixed(1)} kg`;
            
            const totalCo2SavedEl = document.getElementById("total-co2-saved");
            if (totalCo2SavedEl) {
              totalCo2SavedEl.textContent = `${state.co2Saved.toFixed(1)} kg`;
            }

            elements.completePaid.textContent = `${state.activeRideCost} RS`;
            elements.completeCo2.textContent = `${co2Add} kg`;

            showToast("UPI Payment Successful", `Transferred ${state.activeRideCost} RS directly via UPI.`, "success");
            
            // Transition to complete summary card
            upiPayModal.classList.add("hidden");
            elements.riderCompleteCard.classList.remove("hidden");
          } catch (err) {
            console.error("UPI Payment processing failed:", err);
            showToast("Payment Error", "Failed to sync payment with Cloud Database.", "error");
          } finally {
            upiLoading.classList.add("hidden");
            btnConfirmUpi.disabled = false;
          }
        }, 2500);
      };
    }

    clearTripMarkers();
  }

  else if (msg.type === "CHAT_MESSAGE") {
    if (msg.data.sender === "captain") {
      addChatMessageElement("received", msg.data.text);
    }
  }

  else if (msg.type === "CANCEL_TRIP") {
    alert("Captain has cancelled this trip.");
    state.status = "idle";
    state.activeTrip = null;
    elements.riderTripCard.classList.add("hidden");
    document.querySelector(".booking-card").classList.remove("hidden");
    clearTripMarkers();
    recenterMapOnCampus();
  }
});

// ==================== INITIALIZATION ====================
window.addEventListener("DOMContentLoaded", () => {
  initRiderMap();
  setupRiderUI();
});

// ==================== USER REGISTRATION & LOGIN FLOW ====================
function setupAuthFlow() {
  const overlay = document.getElementById("login-overlay");
  if (!overlay) return;
  
  if (state.currentUser) {
    overlay.classList.add("hidden");
    state.balance = state.currentUser.balance;
    updateBalancesText();
    // Update profile displays
    const userFullName = document.getElementById("user-full-name");
    const avatarImg = document.getElementById("user-avatar-img");
    if (userFullName) userFullName.textContent = state.currentUser.fullName;
    if (avatarImg) {
      avatarImg.title = `Logged in as ${state.currentUser.username}`;
      if (state.currentUser.img) avatarImg.src = state.currentUser.img;
    }
    
    // Fill tabs modal
    const modalBal = document.getElementById("modal-wallet-balance");
    if (modalBal) modalBal.textContent = state.balance;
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
          if (user.role !== "rider") {
            alert("This is the Rider Portal. Please login with a Rider account, or register a Rider account here.");
            return;
          }
          state.currentUser = user;
          state.balance = user.balance;
          localStorage.setItem("logged_in_user", JSON.stringify(user));
          
          overlay.classList.add("hidden");
          updateBalancesText();
          const userFullName = document.getElementById("user-full-name");
          if (userFullName) userFullName.textContent = user.fullName;
          const avatarImg = document.getElementById("user-avatar-img");
          if (avatarImg && user.img) {
            avatarImg.src = user.img;
            avatarImg.title = `Logged in as ${user.username}`;
          }
          showToast("Success", `Welcome back, ${user.fullName}!`, "success");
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
        const phoneEl = document.getElementById("reg-phone");
        const upiEl = document.getElementById("reg-upi");
        
        if (!usernameEl || !passwordEl || !fullnameEl || !rollnoEl || !phoneEl || !upiEl) {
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

        // 3. Add new user
        const newUser = {
          username: usernameInput,
          password: passwordInput,
          role: "rider",
          fullName: fullnameInput,
          rollNo: rollnoInput,
          phone: phoneInput,
          upiId: upiInput,
          img: capturedFaceDataUrl || "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&q=80&w=100",
          balance: 500
        };
        users.push(newUser);

        // 4. Save updated list to Cloudinary
        await saveUsersToCloud(users);

        alert("Account created successfully! Please login with your new account.");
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
