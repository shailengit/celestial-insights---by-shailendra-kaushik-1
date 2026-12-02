import html2canvas from 'html2canvas';
import {
  HoroscopeData,
  CompatibilityData,
  ChatMessage,
  PlanetaryPosition,
  SystemComparison,
  CombinedReading,
} from '../types';

/**
 * Saves a reading as a pair of files from one click:
 *
 *   1. a self-contained HTML report that renders like the app - reading,
 *      charts, and the consultation transcript;
 *   2. a plain-text transcript of that consultation, for reading anywhere.
 *
 * The HTML carries inline CSS, embedded chart images and no external fonts or
 * scripts, so it still works after it is emailed and opened offline. Everything
 * that came from the model or the user is HTML-escaped before it is written.
 */
export class ReportExport {
  static async horoscope(data: HoroscopeData, chat: ChatMessage[] = []): Promise<void> {
    const isVedic = data.astrologySystem === 'Vedic';
    const accent = isVedic ? '#9a3412' : '#3730a3';
    const baseName = `${safeName(data.name)}_${data.astrologySystem}`;

    const chart = await captureElement('chart-main-visual');
    const d9Chart = isVedic ? await captureElement('chart-d9-visual') : null;

    const sections = horoscopeSections(data, { main: chart, d9: d9Chart });

    const consultation = consultationSection(chat);
    if (consultation) sections.push(consultation);

    if (data.disclaimer) {
      sections.push(section('Disclaimer', `<p class="disclaimer">${escapeHtml(data.disclaimer)}</p>`));
    }

    saveBoth({
      html: page({
        title: `Natal Chart for ${data.name}`,
        subtitle: `${data.location} · ${data.astrologySystem} astrology`,
        accent,
        sections,
      }),
      htmlFilename: `${baseName}_Celestial_Report.html`,
      text: transcript({
        title: `Natal Chart for ${data.name}`,
        subtitle: `${data.location} · ${data.astrologySystem} astrology`,
        chat,
      }),
      textFilename: `${baseName}_Consultation.txt`,
    });
  }

  static async compatibility(data: CompatibilityData, chat: ChatMessage[] = []): Promise<void> {
    const name1 = data.person1?.name || 'Person A';
    const name2 = data.person2?.name || 'Person B';
    const scoreRing = await captureElement('compatibility-score-ring');
    const sections: string[] = [];

    sections.push(section('The Match', `
      ${kvList([
        [name1, `${data.person1?.sunSign || '—'} Sun · ${data.person1?.moonSign || '—'} Moon`],
        [name2, `${data.person2?.sunSign || '—'} Sun · ${data.person2?.moonSign || '—'} Moon`],
        ['Overall Score', `${data.overallScore}%`],
        ...(data.vedicSpecifics?.gunMilanScore
          ? [['Gun Milan', String(data.vedicSpecifics.gunMilanScore)] as [string, string]]
          : []),
      ])}
      ${scoreRing ? figure(scoreRing, `Compatibility score: ${data.overallScore}%`) : ''}
      ${data.verdict ? `<blockquote>${escapeHtml(data.verdict)}</blockquote>` : ''}
    `));

    const areas = Object.entries(data.compatibilityAreas || {});
    if (areas.length) {
      sections.push(section('Detailed Analysis', areas.map(([key, area]) => `
        <div class="area">
          <h3>${escapeHtml(humanize(key))} <span class="score">${escapeHtml(area.score)}%</span></h3>
          ${richText(area.analysis)}
        </div>`).join('')));
    }

    if (data.strengths?.length || data.challenges?.length) {
      sections.push(section('Dynamics', `
        ${bulletBlock('Strengths', data.strengths)}
        ${bulletBlock('Challenges', data.challenges)}
      `));
    }

    if (data.vedicSpecifics?.keyDoshas?.length) {
      sections.push(section('Vedic Considerations', bulletBlock('Key Doshas', data.vedicSpecifics.keyDoshas)));
    }
    if (data.westernSpecifics?.keyAspects?.length) {
      sections.push(section('Western Considerations', bulletBlock('Key Aspects', data.westernSpecifics.keyAspects)));
    }

    const consultation = consultationSection(chat);
    if (consultation) sections.push(consultation);

    if (data.disclaimer) {
      sections.push(section('Disclaimer', `<p class="disclaimer">${escapeHtml(data.disclaimer)}</p>`));
    }

    const baseName = `Compatibility_${safeName(name1)}_${safeName(name2)}`;
    saveBoth({
      html: page({
        title: 'Compatibility Match',
        subtitle: `${name1} & ${name2}`,
        accent: '#3730a3',
        sections,
      }),
      htmlFilename: `${baseName}_Celestial_Report.html`,
      text: transcript({
        title: `Compatibility Match — ${name1} & ${name2}`,
        subtitle: 'Compatibility analysis',
        chat,
      }),
      textFilename: `${baseName}_Consultation.txt`,
    });
  }

  /**
   * Combined mode: both readings, the comparison meter and the consultation in
   * one self-contained HTML, plus the Q&A text file.
   */
  static async combined(reading: CombinedReading, chat: ChatMessage[] = []): Promise<void> {
    const { western, vedic, comparison } = reading;

    const westernChart = await captureElement('western-chart-main-visual');
    const vedicChart = await captureElement('vedic-chart-main-visual');
    const vedicD9 = await captureElement('vedic-chart-d9-visual');

    const sections: string[] = [
      readingHeading('Western Reading', 'Tropical astrology'),
      ...horoscopeSections(western, { main: westernChart, d9: null }),
      readingHeading('Vedic Reading', 'Sidereal astrology'),
      ...horoscopeSections(vedic, { main: vedicChart, d9: vedicD9 }),
      buildComparisonSection(comparison),
    ];

    const consultation = consultationSection(chat);
    if (consultation) sections.push(consultation);

    if (western.disclaimer) {
      sections.push(section('Disclaimer', `<p class="disclaimer">${escapeHtml(western.disclaimer)}</p>`));
    }

    const name = western.name;
    const baseName = `${safeName(name)}_Western_Vedic_Comparison`;
    saveBoth({
      html: page({
        title: `Western & Vedic — ${name}`,
        subtitle: 'Two readings of the same birth chart',
        accent: '#5b21b6',
        sections,
      }),
      htmlFilename: `${baseName}_Celestial_Report.html`,
      text: transcript({
        title: `Western & Vedic Comparison — ${name}`,
        subtitle: 'Two readings of the same birth chart',
        chat,
      }),
      textFilename: `${baseName}_Consultation.txt`,
    });
  }
}

/** Both readings share this section builder; only the captured charts differ. */
function horoscopeSections(
  data: HoroscopeData,
  charts: { main: string | null; d9: string | null }
): string[] {
  const isVedic = data.astrologySystem === 'Vedic';
  const sections: string[] = [];

  sections.push(section('Your Cosmic Identity', kvList([
    ['Name', data.name],
    ['Birth Place', data.location],
    ['System', data.astrologySystem],
    ['Sun Sign', data.sunSign],
    ['Moon Sign', data.moonSign],
    ['Ascendant', data.ascendantSign],
    ...(data.moonNakshatra
      ? [[isVedic ? 'Nakshatra' : 'Moon Nakshatra', `${data.moonNakshatra.name} (Pada ${data.moonNakshatra.pada})`] as [string, string]]
      : []),
  ])));

  if (charts.main) sections.push(section('Birth Chart', figure(charts.main, `Natal chart for ${data.name}`)));
  if (charts.d9) sections.push(section('Navamsa (D-9) Chart', figure(charts.d9, `D-9 chart for ${data.name}`)));

  sections.push(section('Planetary Positions', planetaryTable(data.planetaryPositions, isVedic)));

  sections.push(section('Character Analysis', `
    ${block('Core Traits', data.characterAnalysis?.coreTraits)}
    ${block('Strengths', data.characterAnalysis?.strengths)}
    ${block('Challenges', data.characterAnalysis?.challenges)}
  `));

  if (data.generalOutlook) sections.push(section('General Outlook', richText(data.generalOutlook)));

  if (data.yearlyForecasts?.length) {
    sections.push(section('Yearly Forecast', data.yearlyForecasts.map((forecast) => `
      <div class="year">
        <h3>${escapeHtml(forecast.year)}</h3>
        ${block('Health', forecast.health)}
        ${block('Finance', forecast.finance)}
        ${block('Family Life', forecast.familyLife)}
        ${block('Career & Relationships', forecast.careerAndRelationships)}
      </div>`).join('')));
  }

  if (data.tenYearOutlook) sections.push(section('Ten-Year Outlook', richText(data.tenYearOutlook)));

  if (data.transits?.length) {
    sections.push(section('Current Transits', `
      <table class="data">
        <thead><tr><th>Planet</th><th>Current Sign</th><th>Impact</th></tr></thead>
        <tbody>${data.transits.map((transit) => `
          <tr>
            <td>${escapeHtml(transit.planet)}</td>
            <td>${escapeHtml(transit.currentSign)}</td>
            <td>${richText(transit.impact)}</td>
          </tr>`).join('')}</tbody>
      </table>
    `));
  }

  if (data.lifeManeuverGuidance) {
    sections.push(section('Strategic Life Guidance', `
      ${block('Critical Focus', data.lifeManeuverGuidance.focusArea)}
      ${block('Actionable Strategy', data.lifeManeuverGuidance.actionableAdvice)}
    `));
  }

  return sections;
}

const readingHeading = (title: string, kicker: string): string => `
  <section class="section reading-head">
    <p class="reading-kicker">${escapeHtml(kicker)}</p>
    <h2>${escapeHtml(title)}</h2>
  </section>`;

// ---------------------------------------------------------------- helpers ---

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const safeName = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'Report';

const humanize = (key: string): string =>
  key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

/** Minimal, escape-first Markdown for model prose. */
function richText(raw: string): string {
  const text = escapeHtml(raw).replace(/\r\n/g, '\n').trim();
  if (!text) return '';

  const inline = (line: string): string =>
    line
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      closeList();
      continue;
    }

    const heading = trimmed.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      flushParagraph();
      closeList();
      out.push(`<h4>${inline(heading[1])}</h4>`);
      continue;
    }

    const unordered = trimmed.match(/^[-*•]\s+(.*)$/);
    if (unordered) {
      flushParagraph();
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li>${inline(unordered[1])}</li>`);
      continue;
    }

    const ordered = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (ordered) {
      flushParagraph();
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inline(ordered[1])}</li>`);
      continue;
    }

    closeList();
    paragraph.push(trimmed);
  }

  flushParagraph();
  closeList();
  return out.join('\n');
}

const section = (title: string, body: string): string =>
  `<section class="section">
    <h2>${escapeHtml(title)}</h2>
    ${body}
  </section>`;

/**
 * The comparison section for the combined HTML report: meter, score, summary
 * and the two evidence lists. Exported so its markup is unit-tested.
 */
export function buildComparisonSection(comparison: SystemComparison): string {
  const percentage = comparison.matchPercentage;

  return section('How Closely the Readings Match', `
    <div class="match">
      <div class="meter" role="img" aria-label="${percentage}% match">
        <div class="meter-fill" style="width:${percentage}%"></div>
      </div>
      <p class="match-value">${percentage}%</p>
    </div>
    ${comparison.summary ? `<p class="match-summary">${escapeHtml(comparison.summary)}</p>` : ''}
    <div class="compare-lists">
      <div class="compare-col">
        <h3>Shared conclusions</h3>
        <ul>${comparison.similarities.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      </div>
      <div class="compare-col">
        <h3>Where they differ</h3>
        <ul>${comparison.differences.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      </div>
    </div>
  `);
}

const kvList = (rows: Array<[string, unknown]>): string => `
  <dl class="kv">
    ${rows.map(([key, value]) => `
      <div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}
  </dl>`;

const block = (title: string, body?: string): string =>
  body ? `<div class="block"><h3>${escapeHtml(title)}</h3>${richText(body)}</div>` : '';

const bulletBlock = (title: string, items?: string[]): string =>
  items?.length
    ? `<div class="block"><h3>${escapeHtml(title)}</h3><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`
    : '';

const figure = (dataUri: string, caption: string): string => `
  <figure>
    <img class="chart" src="${dataUri}" alt="${escapeHtml(caption)}">
    <figcaption>${escapeHtml(caption)}</figcaption>
  </figure>`;

function planetaryTable(planets: PlanetaryPosition[], isVedic: boolean): string {
  if (!planets?.length) return '<p>No planetary data was recorded.</p>';
  return `
    <table class="data">
      <thead>
        <tr>
          <th>Planet</th><th>Sign</th><th>Degrees</th>${isVedic ? '<th>Nakshatra / Pada</th>' : ''}
        </tr>
      </thead>
      <tbody>${planets.map((planet) => `
        <tr>
          <td>${escapeHtml(planet.planet)}</td>
          <td>${escapeHtml(planet.sign)}</td>
          <td>${escapeHtml(planet.degrees)}</td>
          ${isVedic ? `<td>${escapeHtml(planet.nakshatra || '—')}${planet.pada ? ` / ${escapeHtml(planet.pada)}` : ''}</td>` : ''}
        </tr>`).join('')}</tbody>
    </table>`;
}

/**
 * The chat transcript for the HTML report. Emitted only when the user asked
 * something - the canned greeting alone is boilerplate, not Q&A.
 */
function consultationSection(chat: ChatMessage[]): string | null {
  const turns = chat.filter((message) => message.author !== 'error');
  if (!turns.some((message) => message.author === 'user')) return null;

  return section('Consultation', `
    <p class="qa-intro">Questions asked during this session, with the astrologer's answers.</p>
    ${turns.map((message) => {
      const role = message.author === 'user' ? 'You' : 'Astrologer';
      const className = message.author === 'user' ? 'qa-user' : 'qa-ai';
      const time = clock(message.timestamp);
      return `
        <div class="qa ${className}">
          <p class="qa-role">${role}${time ? ` · ${escapeHtml(time)}` : ''}</p>
          ${message.author === 'ai' ? richText(message.text) : `<p>${escapeHtml(message.text)}</p>`}
        </div>`;
    }).join('')}
  `);
}

/** Plain-text consultation file. Always produced, even when nothing was asked. */
function transcript({ title, subtitle, chat }: { title: string; subtitle: string; chat: ChatMessage[] }): string {
  const turns = chat.filter((message) => message.author !== 'error');
  const asked = turns.some((message) => message.author === 'user');

  const header = [
    'CELESTIAL INSIGHTS',
    title,
    subtitle,
    `Exported: ${new Date().toLocaleString()}`,
    '',
    '='.repeat(60),
    '',
  ];

  if (!asked) {
    return [...header, 'No questions were asked in this session.', ''].join('\n');
  }

  const body = turns.flatMap((message) => {
    const role = message.author === 'user' ? 'You' : 'Astrologer';
    const time = clock(message.timestamp);
    return [
      `[${time || '—'}] ${role}`,
      plainText(message.text),
      '',
      '-'.repeat(60),
      '',
    ];
  });

  return [...header, ...body].join('\n');
}

function clock(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  const year = date.getFullYear();
  if (year < 2000 || year > 2100) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Strip model Markdown so the transcript reads cleanly in a .txt file. */
function plainText(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

interface ExportFiles {
  html: string;
  htmlFilename: string;
  text: string;
  textFilename: string;
}

/**
 * One click, two files. Both downloads are started from the same gesture; a
 * browser that disallows the second one still delivers the HTML report, and
 * the transcript can be saved from the same button again.
 */
function saveBoth({ html, htmlFilename, text, textFilename }: ExportFiles): void {
  download(htmlFilename, html, 'text/html;charset=utf-8');
  setTimeout(() => download(textFilename, text, 'text/plain;charset=utf-8'), 400);
}

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function captureElement(elementId: string): Promise<string | null> {
  const element = document.getElementById(elementId);
  if (!element) return null;
  try {
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    });
    return canvas.toDataURL('image/png');
  } catch (error) {
    console.error(`Could not capture ${elementId} for the HTML report`, error);
    return null;
  }
}

interface PageOptions {
  title: string;
  subtitle?: string;
  accent: string;
  sections: string[];
}

function page({ title, subtitle, accent, sections }: PageOptions): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root {
    --ink: #1f2430;
    --muted: #5b6472;
    --line: #dcdfe6;
    --card: #faf9f7;
    --accent: ${accent};
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    padding: 40px 20px 64px;
    background: #ffffff;
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 16px;
    line-height: 1.65;
  }
  .report { max-width: 820px; margin: 0 auto; }
  .masthead { text-align: center; border-bottom: 2px solid var(--accent); padding-bottom: 24px; margin-bottom: 8px; }
  .eyebrow { margin: 0; letter-spacing: .28em; text-transform: uppercase; font-size: 11px; font-weight: 700; color: var(--accent); }
  h1 { font-family: Georgia, "Times New Roman", serif; font-size: 34px; line-height: 1.2; margin: 12px 0 6px; font-weight: 600; }
  .subtitle { margin: 0; color: var(--muted); font-size: 15px; }
  .generated { margin: 14px 0 0; color: var(--muted); font-size: 12px; }
  .section { padding: 26px 0; border-bottom: 1px solid var(--line); break-inside: avoid-page; }
  .section:last-of-type { border-bottom: 0; }
  .section > h2 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 22px; margin: 0 0 16px; padding-bottom: 8px;
    border-bottom: 1px solid var(--line); color: var(--accent); font-weight: 600;
  }
  .section h3 { font-size: 15px; margin: 20px 0 6px; color: var(--ink); }
  .section h4 { font-size: 15px; margin: 16px 0 6px; }
  p { margin: 0 0 12px; }
  strong { font-weight: 600; }
  code { background: #f1f2f5; border-radius: 3px; padding: 1px 4px; font-size: 90%; }
  .kv { margin: 0; }
  .kv > div { display: flex; gap: 16px; padding: 7px 0; border-bottom: 1px dotted var(--line); }
  .kv > div:last-child { border-bottom: 0; }
  .kv dt { flex: 0 0 170px; color: var(--muted); font-size: 14px; text-transform: uppercase; letter-spacing: .04em; }
  .kv dd { margin: 0; font-weight: 600; }
  .block { margin: 0 0 16px; }
  .block h3 { margin: 0 0 6px; }
  ul, ol { margin: 0 0 12px; padding-left: 22px; }
  li { margin-bottom: 4px; }
  figure { margin: 18px 0; text-align: center; }
  img.chart { max-width: 100%; height: auto; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
  figcaption { margin-top: 8px; color: var(--muted); font-size: 13px; }
  table.data { width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 14px; }
  table.data th, table.data td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
  table.data th { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); border-bottom: 2px solid var(--line); }
  table.data tr:last-child td { border-bottom: 0; }
  .year, .area { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 16px 18px; margin-bottom: 14px; }
  .year h3, .area h3 { margin-top: 0; }
  .score { float: right; color: var(--accent); }
  blockquote { margin: 18px 0; padding: 12px 18px; border-left: 4px solid var(--accent); background: var(--card); font-style: italic; }
  .disclaimer { color: var(--muted); font-size: 13px; }
  .qa-intro { color: var(--muted); font-size: 14px; }
  .qa { margin-bottom: 16px; padding: 12px 16px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); }
  .qa-user { border-left: 4px solid var(--accent); }
  .qa-ai { border-left: 4px solid #7c8798; }
  .qa-role { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; font-weight: 700; color: var(--muted); }
  .qa p:last-child, .qa ul:last-child, .qa ol:last-child { margin-bottom: 0; }
  .qa-user p { white-space: pre-wrap; }
  .reading-head { border-bottom: 2px solid var(--accent); }
  .reading-kicker { margin: 0 0 4px; text-transform: uppercase; letter-spacing: .16em; font-size: 11px; font-weight: 700; color: var(--muted); }
  .match { display: flex; align-items: center; gap: 16px; margin: 8px 0 12px; }
  .meter { flex: 1; height: 14px; border-radius: 999px; background: #eceef2; overflow: hidden; }
  .meter-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #4f46e5, #8b5cf6, #d946ef); }
  .match-value { margin: 0; font-size: 26px; font-weight: 700; color: var(--accent); white-space: nowrap; }
  .match-summary { color: var(--ink); }
  .compare-lists { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 14px; }
  .compare-col { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
  .compare-col h3 { margin-top: 0; }
  @media (max-width: 640px) { .compare-lists { grid-template-columns: 1fr; } }
  footer { margin-top: 32px; padding-top: 18px; border-top: 1px solid var(--line); text-align: center; color: var(--muted); font-size: 12px; }
  @media print {
    @page { size: A4; margin: 16mm; }
    body { padding: 0; font-size: 10.5pt; line-height: 1.5; }
    .section { padding: 16px 0; }
    .year, .area, .qa, .compare-col { break-inside: avoid; }
    a { color: inherit; text-decoration: none; }
  }
</style>
</head>
<body>
  <div class="report">
    <header class="masthead">
      <p class="eyebrow">Celestial Insights</p>
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : ''}
      <p class="generated">Generated ${escapeHtml(new Date().toLocaleString())}</p>
    </header>
    ${sections.join('\n')}
    <footer>
      Prepared by Celestial Insights. Astrological insight is for reflection, not a substitute for
      professional medical, legal or financial advice.
    </footer>
  </div>
</body>
</html>`;
}
