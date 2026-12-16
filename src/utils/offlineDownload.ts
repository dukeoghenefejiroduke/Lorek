import { LanguageCode, ProverbItem, VocabItem } from '../types/lorek';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadOfflinePhrasebook(
  lang: LanguageCode,
  vocab: VocabItem[],
  proverbs: ProverbItem[]
): void {
  const langLabel = lang === 'OGBIA' ? 'Ogbia (Agholo & Oloibiri)' : 'Izon (Kolokuma)';
  const rows = vocab
    .slice(0, 60)
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;font-weight:600;color:#112219;">${escapeHtml(item.word)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;color:#1b5e3a;font-weight:500;">${escapeHtml(item.english)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #dce5df;color:#52635a;">${escapeHtml(item.howItSounds)}</td>
      </tr>`
    )
    .join('');

  const proverbCards = proverbs
    .map(
      (p) => `
      <div style="padding:14px;border:1px solid #dce5df;border-radius:10px;margin-bottom:10px;background:#ffffff;">
        <div style="font-size:18px;font-weight:600;color:#112219;">"${escapeHtml(p.native)}"</div>
        <div style="font-size:13px;color:#52635a;margin-top:4px;">How it sounds: ${escapeHtml(p.howItSounds)}</div>
        <div style="font-size:14px;color:#112219;margin-top:8px;"><strong>Meaning:</strong> ${escapeHtml(p.meaning)}</div>
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Lorek Offline Phrasebook — ${escapeHtml(langLabel)}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f7f9f7;color:#112219;margin:0;padding:24px;line-height:1.5;">
  <main style="max-width:820px;margin:0 auto;">
    <header style="border-bottom:2px solid #1b5e3a;padding-bottom:16px;margin-bottom:24px;">
      <p style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#b45309;font-weight:700;">Lorek Heritage Companion · Offline File</p>
      <h1 style="margin:6px 0 4px;font-size:28px;color:#112219;">${escapeHtml(langLabel)} Pocket Phrasebook</h1>
      <p style="margin:0;font-size:14px;color:#52635a;">Saved for offline reading on Android, iPhone, iPad, Windows, Mac, and Linux.</p>
    </header>

    <section style="margin-bottom:28px;">
      <h2 style="font-size:18px;margin-bottom:12px;">Everyday Words &amp; How They Sound</h2>
      <div style="overflow-x:auto;background:#ffffff;border:1px solid #dce5df;border-radius:12px;">
        <table style="width:100%;border-collapse:collapse;text-align:left;font-size:14px;">
          <thead>
            <tr style="background:#eef4f0;">
              <th style="padding:10px 12px;">Word / Phrase</th>
              <th style="padding:10px 12px;">English</th>
              <th style="padding:10px 12px;">How It Sounds</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>

    <section>
      <h2 style="font-size:18px;margin-bottom:12px;">Elder Sayings &amp; Proverbs</h2>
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
