/**
 * Birth date + time + IANA timezone -> a UTC instant.
 *
 * This lives in its own module because it is needed in two places that must
 * agree exactly: the browser (services/ollamaService.ts) and the server
 * (server/forecast.js). It was previously private to the client service, which
 * meant a server-side forecast had no correct way to derive birth UTC.
 *
 * Why that matters: an error here does not throw and does not look wrong. It
 * silently shifts the ascendant and every house cusp, so the chart is
 * confidently wrong rather than visibly broken. One implementation, imported by
 * both sides, is the only version of this that stays honest.
 *
 * @param {string} date  'YYYY-MM-DD'
 * @param {string} time  'HH:MM'
 * @param {string} [timeZone]  IANA name, e.g. 'America/New_York'
 * @returns {string} ISO-8601 UTC instant
 */
export function computeBirthUtc(date, time, timeZone) {
  const [y, mo, d] = String(date).split('-').map(Number);
  const [hh, mm] = String(time || '').split(':').map(Number);
  const nominal = new Date(Date.UTC(y, mo - 1, d, hh || 0, mm || 0, 0));

  if (!timeZone) return nominal.toISOString(); // fallback: treat as UTC

  try {
    const offsetMs = (dt) => {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hour12: false,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
      const parts = {};
      for (const p of fmt.formatToParts(dt)) parts[p.type] = p.value;
      const asUtc = Date.UTC(
        Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour) % 24, Number(parts.minute), Number(parts.second)
      );
      return asUtc - dt.getTime();
    };

    // Two passes, so a birth time near a DST boundary resolves to the offset
    // actually in force at that instant rather than at the nominal one.
    let offset = offsetMs(nominal);
    offset = offsetMs(new Date(nominal.getTime() - offset));
    return new Date(nominal.getTime() - offset).toISOString();
  } catch (e) {
    console.warn(`Timezone conversion failed (${timeZone}), falling back to UTC:`, e);
    return nominal.toISOString();
  }
}
