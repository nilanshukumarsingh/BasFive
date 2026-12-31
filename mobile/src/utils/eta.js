/**
 * Haversine distance (km) + smart "Leave in X mins" estimator.
 * Assumes ~80 m/min average walking speed (4.8 km/h).
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getLeaveCue({ estimatedWaitMins, walkMins = 6 }) {
  const wait = Math.max(0, Number(estimatedWaitMins) || 0);
  const leaveIn = wait - walkMins;
  if (leaveIn <= 0) {
    return { text: `Leave now · ~${walkMins}m walk`, urgent: true };
  }
  return { text: `Leave in ${leaveIn}m · ~${walkMins}m walk`, urgent: false };
}
