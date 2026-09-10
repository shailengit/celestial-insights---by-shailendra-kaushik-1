import {
    Body,
    GeoVector,
    Ecliptic,
    SunPosition,
    AstroTime,
    SiderealTime,
} from 'astronomy-engine';

// ---------------------------------------------------------------------------
// Deterministic ephemeris computation (Western Tropical + Vedic Sidereal)
// ---------------------------------------------------------------------------

const SIGNS = ['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const NAKSHATRAS = ['Ashwini','Bharani','Krittika','Rohini','Mrigashira','Ardra','Punarvasu','Pushya','Ashlesha','Magha','Purva Phalguni','Uttara Phalguni','Hasta','Chitra','Swati','Vishakha','Anuradha','Jyeshtha','Mula','Purva Ashadha','Uttara Ashadha','Shravana','Dhanishta','Shatabhisha','Purva Bhadrapada','Uttara Bhadrapada','Revati'];

const BODIES = {
    Sun: Body.Sun,
    Moon: Body.Moon,
    Mercury: Body.Mercury,
    Venus: Body.Venus,
    Mars: Body.Mars,
    Jupiter: Body.Jupiter,
    Saturn: Body.Saturn,
    Uranus: Body.Uranus,
    Neptune: Body.Neptune,
    Pluto: Body.Pluto,
};

// For Vedic Western-only charts we include outer planets; for Vedic charts we
// use the classic seven + Rahu/Ketu.
const VEDIC_BODIES = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];

function normalize(deg) {
    return ((deg % 360) + 360) % 360;
}

// Mean obliquity of the ecliptic (degrees) — Meeus.
function meanObliquity(T) {
    return 23.4392911 - 0.0130041667 * T - 0.0000001639 * T * T + 0.0000005036 * T * T * T;
}

// Mean lunar ascending node (Rahu) longitude (degrees) — Meeus.
function lunarNode(T) {
    const omega = 125.0445479 - 1934.1362891 * T + 0.0020754 * T * T + (T * T * T) / 467441 - (T * T * T * T) / 60616000;
    return normalize(omega);
}

// True lunar ascending node = where the Moon's geocentric ecliptic latitude
// crosses zero going north, interpolated to the birth instant.
function trueLunarNode(time) {
    const t0 = time.tt;

    const moonPos = (tt) => {
        const vec = GeoVector(Body.Moon, new AstroTime(tt), false);
        const ecl = Ecliptic(vec);
        return { lat: ecl.elat, lon: normalize(ecl.elon) };
    };

    const step = 0.5; // days
    let prevT = t0 - 14;
    let prev = moonPos(prevT);
    let crossings = [];
    for (let t = t0 - 14 + step; t <= t0 + 14; t += step) {
        const cur = moonPos(t);
        if (prev.lat < 0 && cur.lat >= 0) {
            crossings.push({ t1: prevT, t2: t, lat1: prev.lat, lat2: cur.lat });
        }
        prevT = t;
        prev = cur;
    }

    const bisect = (c) => {
        let a = c.t1, b = c.t2;
        let la = moonPos(a).lat;
        for (let i = 0; i < 40; i++) {
            const m = (a + b) / 2;
            const lm = moonPos(m).lat;
            if ((la < 0 && lm >= 0) || (la >= 0 && lm < 0)) { b = m; }
            else { a = m; la = lm; }
        }
        const tm = (a + b) / 2;
        return { time: tm, lon: moonPos(tm).lon };
    };

    let before = null, after = null;
    for (const c of crossings) {
        if (c.t1 <= t0) before = c;
        if (c.t2 > t0 && !after) after = c;
    }

    if (before && after) {
        const nb = bisect(before);
        const na = bisect(after);
        const frac = (t0 - nb.time) / (na.time - nb.time);
        return normalize(nb.lon + (na.lon - nb.lon) * frac);
    }
    // fallback to mean node
    return lunarNode(time.tt / 36525.0);
}

// Lahiri (Chitrapaksha) ayanamsa approximation (degrees).
// `days` = time in days since the J2000 epoch.
function ayanamsa(days) {
    return 23.85319 + (days / 365.25) * (50.29 / 3600);
}

function formatLongitude(lon) {
    const d = Math.floor(lon);
    const m = Math.round((lon - d) * 60);
    return `${d}:${String(m).padStart(2, '0')}`;
}

function signIndex(lon) {
    return Math.floor(normalize(lon) / 30) % 12;
}

function degInSign(lon) {
    return normalize(lon) % 30;
}

function nakshatra(sidLon) {
    const span = 360 / 27;
    const l = normalize(sidLon);
    const idx = Math.floor(l / span) % 27;
    const within = (l % span) / span;
    const pada = Math.floor(within * 4) + 1;
    return { name: NAKSHATRAS[idx], pada };
}

// --- Divisional charts (Vargas) ---
// General rule for a D-N chart: each sign is divided into N equal parts of
// (30/N)°. The divisional sign = (signIndex * N + part) mod 12.
function vargaSign(sidLon, N) {
    const signIdx = Math.floor(sidLon / 30) % 12;
    const degInSign = sidLon % 30;
    const part = Math.floor((degInSign * N) / 30);
    return (signIdx * N + part) % 12;
}

// D-2 (Hora): two 15° halves. Odd signs start with Leo, even signs with Cancer.
function horaSign(sidLon) {
    const signIdx = Math.floor(sidLon / 30) % 12;
    const degInSign = sidLon % 30;
    const hora = degInSign < 15 ? 0 : 1;
    const oddSign = signIdx % 2 === 0; // Aries(0), Gemini(2), ...
    if (oddSign) return hora === 0 ? 4 : 3; // Leo, Cancer
    return hora === 0 ? 3 : 4;             // Cancer, Leo
}

// D-30 (Trimshamsha): five unequal parts with specific rulers.
function trimshamshaSign(sidLon) {
    const signIdx = Math.floor(sidLon / 30) % 12;
    const d = sidLon % 30;
    const odd = signIdx % 2 === 0;
    if (odd) {
        if (d < 5) return 0;   // Mars -> Aries
        if (d < 10) return 9;  // Saturn -> Capricorn
        if (d < 18) return 8;  // Jupiter -> Sagittarius
        if (d < 25) return 2;  // Mercury -> Gemini
        return 1;              // Venus -> Taurus
    }
    if (d < 5) return 6;       // Venus -> Libra
    if (d < 12) return 5;      // Mercury -> Virgo
    if (d < 20) return 11;     // Jupiter -> Pisces
    if (d < 25) return 10;     // Saturn -> Aquarius
    return 7;                  // Mars -> Scorpio
}

const VARGA_DEFS = [
    { name: 'D-2', N: 2, special: 'hora' },
    { name: 'D-3', N: 3 },
    { name: 'D-4', N: 4 },
    { name: 'D-7', N: 7 },
    { name: 'D-9', N: 9 },
    { name: 'D-10', N: 10 },
    { name: 'D-12', N: 12 },
    { name: 'D-16', N: 16 },
    { name: 'D-20', N: 20 },
    { name: 'D-24', N: 24 },
    { name: 'D-27', N: 27 },
    { name: 'D-30', N: 30, special: 'trimshamsha' },
    { name: 'D-40', N: 40 },
    { name: 'D-45', N: 45 },
    { name: 'D-60', N: 60 },
];

/**
 * Compute a birth chart for BOTH systems.
 * @param {{ birthUtc: string, lat: number, lon: number }} input
 *   birthUtc = ISO UTC instant of birth; lat/lon in degrees (east lon positive).
 */
export function computeChart({ birthUtc, lat, lon }) {
    const time = new AstroTime(new Date(birthUtc));
    // astronomy-engine measures time in days since the J2000 epoch.
    const days = time.tt;
    const T = days / 36525.0;

    // Vedic (sidereal)
    const aya = ayanamsa(days);

    // Sidereal time
    const gmstHours = SiderealTime(time);           // GMST in sidereal hours (0-24)
    let lstHours = gmstHours + lon / 15;            // east longitude positive
    const ramc = normalize(lstHours * 15);          // degrees

    // Obliquity
    const eps = meanObliquity(T);
    const sinEps = Math.sin((eps * Math.PI) / 180);
    const cosEps = Math.cos((eps * Math.PI) / 180);

    // Ascendant (tropical)
    const tanLat = Math.tan((lat * Math.PI) / 180);
    const sinRamc = Math.sin((ramc * Math.PI) / 180);
    const cosRamc = Math.cos((ramc * Math.PI) / 180);
    let asc = Math.atan2(cosRamc, -(sinEps * tanLat + cosEps * sinRamc)) * (180 / Math.PI);
    asc = normalize(asc);

    // Midheaven (tropical)
    let mc = Math.atan2(Math.tan((ramc * Math.PI) / 180), cosEps) * (180 / Math.PI);
    mc = normalize(mc);

    // Planetary longitudes (tropical, geocentric, apparent)
    const tropical = {};
    const sun = SunPosition(time);
    tropical.Sun = normalize(sun.elon);
    for (const [name, body] of Object.entries(BODIES)) {
        if (name === 'Sun') continue;
        const vec = GeoVector(body, time, true);
        const ecl = Ecliptic(vec);
        tropical[name] = normalize(ecl.elon);
    }

    // Lunar nodes (Vedic) — true node
    const rahu = trueLunarNode(time);
    tropical.Rahu = normalize(rahu);
    tropical.Ketu = normalize(rahu + 180);

    // Helper to build a position row
    const buildRow = (name, tropicalLon) => {
        const sidLon = normalize(tropicalLon - aya);
        const row = {
            planet: name,
            sign: SIGNS[signIndex(tropicalLon)],
            degrees: formatLongitude(degInSign(tropicalLon)),
            tropicalLongitude: tropicalLon,
            siderealLongitude: sidLon,
            siderealSign: SIGNS[signIndex(sidLon)],
            siderealDegrees: formatLongitude(degInSign(sidLon)),
        };
        if (VEDIC_BODIES.includes(name)) {
            const nk = nakshatra(sidLon);
            row.nakshatra = nk.name;
            row.pada = nk.pada;
        }
        return row;
    };

    const ascRow = buildRow('Ascendant', asc);
    const mcRow = buildRow('Midheaven', mc);

    const planets = ['Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn','Uranus','Neptune','Pluto','Rahu','Ketu']
        .map(n => tropical[n] !== undefined ? buildRow(n, tropical[n]) : null)
        .filter(Boolean);

    // --- D-9 (Navamsa) chart, computed deterministically from sidereal longitudes ---
    // Each sign is divided into 9 navamsas of 3°20'. The navamsa sign is
    // (signIndex * 9 + navamsaNumber) mod 12.
    const d9Bodies = ['Ascendant', 'Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    const d9Chart = [];
    for (const name of d9Bodies) {
        const sidLon = name === 'Ascendant'
            ? ascRow.siderealLongitude
            : (tropical[name] !== undefined ? normalize(tropical[name] - aya) : null);
        if (sidLon === null) continue;
        const signIdx = Math.floor(sidLon / 30) % 12;
        const degInSign = sidLon % 30;
        const navamsa = Math.floor(degInSign / (30 / 9));
        const d9SignIdx = (signIdx * 9 + navamsa) % 12;
        d9Chart.push({ planet: name, sign: SIGNS[d9SignIdx] });
    }

    // --- All 16 divisional charts (Vargas) ---
    const vargas = {};
    for (const def of VARGA_DEFS) {
        const chart = [];
        for (const name of d9Bodies) {
            const sidLon = name === 'Ascendant'
                ? ascRow.siderealLongitude
                : (tropical[name] !== undefined ? normalize(tropical[name] - aya) : null);
            if (sidLon === null) continue;
            let signIdx;
            if (def.special === 'hora') signIdx = horaSign(sidLon);
            else if (def.special === 'trimshamsha') signIdx = trimshamshaSign(sidLon);
            else signIdx = vargaSign(sidLon, def.N);
            chart.push({ planet: name, sign: SIGNS[signIdx] });
        }
        vargas[def.name] = chart;
    }

    return {
        ayanamsa: aya,
        ascendant: ascRow,
        midheaven: mcRow,
        planets,
        moonNakshatra: nakshatra(normalize(tropical.Moon - aya)),
        d9Chart,
        vargas,
    };
}
