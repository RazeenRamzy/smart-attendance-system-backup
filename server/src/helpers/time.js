// Sri Lanka time helpers. We don't rely on the server timezone.
const TZ = 'Asia/Colombo';

export function todayLK() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); // YYYY-MM-DD
}

export function nowTimeLK() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date()); // HH:MM:SS
}

export function minutesBetween(fromTime, toTime) {
  const toMin = (t) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  return toMin(toTime) - toMin(fromTime);
}
