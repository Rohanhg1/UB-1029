import * as turf from '@turf/turf';

export const watchLocation = (callback, errorCallback) => {
    if (!navigator.geolocation) {
        errorCallback(new Error("Geolocation not supported"));
        return null;
    }

    // First, try a one-time high-accuracy fix to get a good initial position
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            callback({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        (err) => {
            console.warn("Initial GPS fix failed, relying on watchPosition:", err.message);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
    );

    // Then watch for updates
    return navigator.geolocation.watchPosition(
        (position) => {
            callback({
                lat: position.coords.latitude,
                lng: position.coords.longitude
            });
        },
        (error) => {
            errorCallback(error);
        },
        {
            enableHighAccuracy: true,
            maximumAge: 0,         // Never use a cached position
            timeout: 30000         // Allow 30s for GPS/Wi-Fi fix
        }
    );
};

export const checkGeofence = (currentLocation, center, safeRadiusMeters) => {
    if (!currentLocation || !center) return true; // Assume safe if data missing

    const from = turf.point([currentLocation.lng, currentLocation.lat]);
    const to = turf.point([center.lng, center.lat]);
    const distanceKm = turf.distance(from, to, { units: 'kilometers' });
    const distanceMeters = distanceKm * 1000;

    return distanceMeters <= safeRadiusMeters;
};
