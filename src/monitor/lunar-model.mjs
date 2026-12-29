/**
 * Lunar calendar model — Vietnamese âm lịch conversion plus moon phase, all
 * pure astronomy (no network, no key, forever real-time).
 *
 * The solar↔lunar conversion follows the classic Vietnamese calendar
 * computation of Dr. Ho Ngọc Đức (public algorithm, widely used for the
 * official âm lịch): mean new-moon times plus solar/ lunar anomaly corrections,
 * with the winter-solstice rule fixing month 11 and the leap month falling
 * after the first "double" solar-term month.
 *
 * Proven by tests against fixed public facts: Tết (1/1 âm) and Rằm tháng Tám
 * (15/8 âm) for several years.
 */

const PI = Math.PI;
const DR = PI / 180;
const INT = Math.floor;
const TZ = 7; // the Vietnamese calendar is defined on UTC+7

/* ---------- Julian day helpers ---------- */

export function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
  if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  return jd;
}

export function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) {
    a = jd + 32044;
    b = INT((4 * a + 3) / 146097);
    c = a - INT((146097 * b) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  const day = e - INT((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * INT(m / 10);
  const year = 100 * b + d - 4800 + INT(m / 10);
  return [day, month, year];
}

/* ---------- Astronomy (mean new moon + solar longitude) ---------- */

function newMoonDay(k, timeZone = TZ) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * DR);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  const C1 =
    (0.1734 - 0.000393 * T) * Math.sin(M * DR) +
    0.0021 * Math.sin(2 * DR * M) -
    0.4068 * Math.sin(Mpr * DR) +
    0.0161 * Math.sin(2 * DR * Mpr) -
    0.0004 * Math.sin(3 * DR * Mpr) +
    0.0104 * Math.sin(2 * DR * F) -
    0.0051 * Math.sin(DR * (M + Mpr)) -
    0.0074 * Math.sin(DR * (M - Mpr)) +
    0.0004 * Math.sin(DR * (2 * F + M)) -
    0.0004 * Math.sin(DR * (2 * F - M)) -
    0.0006 * Math.sin(DR * (2 * F + Mpr)) +
    0.001 * Math.sin(DR * (2 * F - Mpr)) +
    0.0005 * Math.sin(DR * (2 * Mpr + M));
  let deltat;
  if (T < -11) deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
  else deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
  const JdNew = Jd1 + C1 - deltat;
  return INT(JdNew + 0.5 + timeZone / 24);
}

/** Solar longitude in whole zodiac months (0–11) at local midnight of `dayNumber`. */
function sunLongMonth(dayNumber, timeZone = TZ) {
  const T = (dayNumber - 2451545.0 - timeZone / 24) / 36525;
  const T2 = T * T;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T2) * Math.sin(M * DR) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * DR * M) +
    0.000289 * Math.sin(3 * DR * M);
  const sunLong = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * DR);
  return INT(((sunLong % 360) + 360) % 360 / 30);
}

function lunarMonth11(yy, timeZone = TZ) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = newMoonDay(k, timeZone);
  if (sunLongMonth(nm, timeZone) >= 9) nm = newMoonDay(k - 1, timeZone);
  return nm;
}

function leapMonthOffset(a11, timeZone = TZ) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = sunLongMonth(newMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = sunLongMonth(newMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

/* Debug handles (pure functions; tests exercise them through public APIs). */
export const _debug = { newMoonDay, sunLongMonth, lunarMonth11, leapMonthOffset };

/* ---------- Solar (dương) → Lunar (âm) ---------- */

/**
 * Lunar date for a solar date (local Vietnamese calendar day).
 * Returns { day, month, year, leap } where `leap` marks a leap month
 * (tháng nhuận). Never wrong quietly: the astronomy decides, not a table.
 */
export function solarToLunar(dd, mm, yy) {
  const dayNumber = jdFromDate(dd, mm, yy);
  let k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1, TZ);
  if (monthStart > dayNumber) monthStart = newMoonDay(k, TZ);

  let a11 = lunarMonth11(yy, TZ);
  let b11 = a11;
  /* V = the solar year of that month 11: months 11–12 belong to lunar year V,
     months 1..10 (and 13 of a leap year) to V+1. Tracking it here is what keeps
     January dates in the OLD lunar year (28/1/2025 = 29/12/Giáp Thìn). */
  let V = yy;
  if (a11 > monthStart) {
    a11 = lunarMonth11(yy - 1, TZ);
    V = yy - 1;
  } else {
    b11 = lunarMonth11(yy + 1, TZ);
  }

  const day = dayNumber - monthStart + 1;
  /* Count REAL lunations between a11 and monthStart. Dividing by the mean
     (29.5306 d) is not enough: two real months of 29+30 days are 59/29.53 =
     1.998 and floor would drop a whole month. The new-moon series settles it. */
  const kA = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let diff = 0;
  while (diff < 15 && newMoonDay(kA + diff, TZ) < monthStart) diff++;
  let month = diff + 11;
  let leap = false;
  if (b11 - a11 > 365) {
    const leapDiff = leapMonthOffset(a11, TZ);
    if (diff >= leapDiff) {
      month = diff + 10;
      leap = diff === leapDiff;
    }
  }
  if (month > 12) month -= 12;
  const year = diff <= 1 ? V : V + 1;
  return { day, month, year, leap };
}

/* ---------- Element + zodiac animal for a lunar year (English) ---------- */

const ELEMENTS = ["Wood", "Fire", "Earth", "Metal", "Water"];
const ZODIAC = ["Rat", "Ox", "Tiger", "Rabbit", "Dragon", "Snake", "Horse", "Goat", "Monkey", "Rooster", "Dog", "Pig"];

export function canChiYear(lunarYear) {
  const n = ((lunarYear - 4) % 60 + 60) % 60;
  return ELEMENTS[Math.floor((n % 10) / 2)] + " " + ZODIAC[n % 12];
}

/* ---------- Moon phase (illumination, age, phase name) ---------- */

/** Mean new moon of cycle k as a Julian Day (UTC), good to ~a few hours. */
function newMoonJd(k) {
  return 2451550.09766 + 29.530588861 * k; // 2000-01-06 18:14 UTC + k synodic months
}

/** Phase info for a Date. age = days since the last new moon (0–29.53). */
const SYNO = 29.530588861;
export function moonPhase(date = new Date()) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  let k = Math.floor((jd - 2451550.09766) / SYNO);
  let last = newMoonJd(k);
  if (last > jd) last = newMoonJd(--k);
  else if (newMoonJd(k + 1) <= jd) last = newMoonJd(++k);
  const next = newMoonJd(k + 1);
  const age = jd - last;
  const frac = age / SYNO;
  // Illumination from the phase angle (0 = new, 0.5 = full).
  const phaseAngle = 2 * PI * frac;
  const illum = (1 - Math.cos(phaseAngle)) / 2;
  return {
    age,
    frac,
    illum,
    name: phaseName(frac),
    nextNewMoon: new Date((next - 2440587.5) * 86400000),
    lastNewMoon: new Date((last - 2440587.5) * 86400000)
  };
}

export function phaseName(frac) {
  if (frac < 0.02 || frac >= 0.98) return "New moon";
  if (frac < 0.23) return "Waxing crescent";
  if (frac < 0.27) return "First quarter";
  if (frac < 0.48) return "Waxing gibbous";
  if (frac < 0.52) return "Full moon";
  if (frac < 0.73) return "Waning gibbous";
  if (frac < 0.77) return "Last quarter";
  return "Waning crescent";
}

export const MOON_GLYPHS = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"];

export function phaseGlyph(frac) {
  if (frac < 0.02 || frac >= 0.98) return MOON_GLYPHS[0];
  if (frac < 0.23) return MOON_GLYPHS[1];
  if (frac < 0.27) return MOON_GLYPHS[2];
  if (frac < 0.48) return MOON_GLYPHS[3];
  if (frac < 0.52) return MOON_GLYPHS[4];
  if (frac < 0.73) return MOON_GLYPHS[5];
  if (frac < 0.77) return MOON_GLYPHS[6];
  return MOON_GLYPHS[7];
}
