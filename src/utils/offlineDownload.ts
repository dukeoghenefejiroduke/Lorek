import { LanguageCode, PronunciationRule, ProverbItem, VocabItem } from '../types/lorek';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadOfflinePhrasebook(
  lang: LanguageCode,
  vocab: VocabItem[],
  proverbs: ProverbItem[],
  pronunciationRules: PronunciationRule[] = []
): void {
  const langLabel = lang === 'OGBIA' ? 'Ogbia (Agholo & Oloibiri)' : 'Izon (Kolokuma)';
  const wordOrderNote =
    lang === 'OGBIA'
      ? 'Ogbia generally follows Subject–Verb–Object (SVO) word order, similar to English. Respectful tone matters when addressing elders.'
      : 'Izon (Kolokuma) generally places the verb near the end of the sentence (Subject–Object–Verb / SOV). Think “I water want” instead of “I want water.”';

  const rows = vocab
    .map((item) => {
      const dialectBadge = item.dialect
        ? `<div style="font-size:11px;color:#b45309;font-weight:600;margin-top:2px;">${escapeHtml(item.dialect)}</div>`
        : '';
      const exampleLine = item.example
        ? `<div style="font-size:12px;color:#52635a;font-style:italic;margin-top:3px;">“${escapeHtml(item.example)}”${item.exampleEnglish ? ` — ${escapeHtml(item.exampleEnglish)}` : ''}</div>`
        : '';
      return `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;vertical-align:top;">
          <div style="font-weight:600;color:#112219;">${escapeHtml(item.word)}</div>
          ${dialectBadge}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;vertical-align:top;">
          <div style="color:#1b5e3a;font-weight:600;">${escapeHtml(item.english)}</div>
          ${exampleLine}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;color:#52635a;vertical-align:top;">
          <div>${escapeHtml(item.howItSounds)}</div>
          ${item.category ? `<div style="font-size:11px;color:#7a8d82;text-transform:uppercase;margin-top:2px;">${escapeHtml(item.category)}</div>` : ''}
        </td>
      </tr>`;
    })
    .join('');

  const rulesHtml = pronunciationRules.length
    ? `
    <section style="margin-bottom:28px;">
      <h2 style="font-size:18px;margin-bottom:12px;">Plain-English Pronunciation Guide (gb, kp &amp; tones)</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
        ${pronunciationRules
          .map(
            (rule) => `
          <div style="padding:12px 14px;border:1px solid #dce5df;border-radius:10px;background:#ffffff;break-inside:avoid;">
            <div style="font-size:16px;font-weight:700;color:#1b5e3a;">${escapeHtml(rule.symbol)} · ${escapeHtml(rule.name)}</div>
            <div style="font-size:13px;font-weight:600;color:#112219;margin-top:4px;">${escapeHtml(rule.soundsLike)}</div>
            <div style="font-size:12px;color:#52635a;margin-top:4px;">${escapeHtml(rule.mouthTip)}</div>
            <div style="font-size:12px;color:#52635a;margin-top:6px;">Example: <strong>${escapeHtml(rule.exampleWord)}</strong> (${escapeHtml(rule.exampleSoundsLike)}) — ${escapeHtml(rule.exampleMeaning)}</div>
          </div>`
          )
          .join('')}
      </div>
    </section>`
    : '';

  const proverbCards = proverbs
    .map(
      (p) => `
      <div style="padding:14px;border:1px solid #dce5df;border-radius:10px;margin-bottom:10px;background:#ffffff;break-inside:avoid;">
        <div style="font-size:11px;text-transform:uppercase;color:#b45309;font-weight:700;">${escapeHtml(p.lang)} · ${escapeHtml(p.category)}</div>
        <div style="font-size:18px;font-weight:600;color:#112219;margin-top:2px;">“${escapeHtml(p.native)}”</div>
        <div style="font-size:13px;color:#52635a;margin-top:4px;">How it sounds: ${escapeHtml(p.howItSounds)}</div>
        <div style="font-size:13px;color:#112219;margin-top:6px;"><strong>Literal:</strong> ${escapeHtml(p.literal)}</div>
        <div style="font-size:14px;color:#112219;margin-top:4px;"><strong>Meaning:</strong> ${escapeHtml(p.meaning)}</div>
        ${p.whenToUse ? `<div style="font-size:12px;color:#1b5e3a;margin-top:4px;">When to use it: ${escapeHtml(p.whenToUse)}</div>` : ''}
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Lorek Offline Phrasebook — ${escapeHtml(langLabel)}</title>
  <style>
    @media print {
      body { background: #ffffff !important; padding: 0 !important; }
      section { page-break-inside: auto; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f7f9f7;color:#112219;margin:0;padding:24px;line-height:1.5;">
  <main style="max-width:860px;margin:0 auto;">
    <header style="border-bottom:2px solid #1b5e3a;padding-bottom:16px;margin-bottom:24px;">
      <p style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#b45309;font-weight:700;">Lorek Heritage Companion · Offline File (${vocab.length} phrases)</p>
      <h1 style="margin:6px 0 4px;font-size:28px;color:#112219;">${escapeHtml(langLabel)} Pocket Phrasebook</h1>
      <p style="margin:0;font-size:14px;color:#52635a;">Saved for offline reading and sharing on Android, iPhone, iPad, Windows, Mac, and Linux.</p>
    </header>

    <section style="margin-bottom:24px;padding:14px 16px;border:1px solid #d5e2d9;border-radius:10px;background:#eef4f0;">
      <h2 style="font-size:14px;text-transform:uppercase;letter-spacing:0.04em;margin:0 0 6px;color:#1b5e3a;">Word-Order Tip</h2>
      <p style="margin:0;font-size:14px;color:#112219;">${escapeHtml(wordOrderNote)}</p>
    </section>

    ${rulesHtml}

    <section style="margin-bottom:28px;">
      <h2 style="font-size:18px;margin-bottom:12px;">All Words &amp; Phrases (${vocab.length})</h2>
      <div style="overflow-x:auto;background:#ffffff;border:1px solid #dce5df;border-radius:12px;">
        <table style="width:100%;border-collapse:collapse;text-align:left;font-size:14px;">
          <thead>
            <tr style="background:#eef4f0;">
              <th style="padding:10px 12px;">Word / Phrase &amp; Dialect</th>
              <th style="padding:10px 12px;">English &amp; Example</th>
              <th style="padding:10px 12px;">How It Sounds</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>

    <section>
      <h2 style="font-size:18px;margin-bottom:12px;">Elder Sayings &amp; Proverbs (${proverbs.length})</h2>
      ${proverbCards}
    </section>
  </main>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Lorek-${lang.toLowerCase()}-offline-phrasebook.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
