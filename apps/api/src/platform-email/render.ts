import { parseUserAgent, type EmailMessage } from '@commerce/auth';
import { formatDate, Translator } from '@commerce/messages/runtime';
import bs from '@commerce/messages/translations/bs.json' with { type: 'json' };
import hr from '@commerce/messages/translations/hr.json' with { type: 'json' };
import sr from '@commerce/messages/translations/sr.json' with { type: 'json' };
import { EMAIL_TEMPLATES, unknownDetail } from './templates.js';

// A platform email in the recipient's language (F01 §12.13): subject, plain text and HTML without
// pictures or tracking. The translations ship with the release, so an email never waits for F26.

const TEXTS: Readonly<Record<string, Readonly<Record<string, string>>>> = { bs, hr, sr };
/** Serbian texts are in Latin script; the plain tag would write the months in Cyrillic. */
const FORMATTING: Readonly<Record<string, string>> = { en: 'en-GB', sr: 'sr-Latn-BA' };

const translators = new Map<string, Translator>();
function translatorFor(locale: string): Translator {
  const base = locale.split('-')[0] ?? '';
  const language = Object.hasOwn(TEXTS, base) ? base : 'en';
  let translator = translators.get(language);
  if (translator === undefined) {
    translator = new Translator({
      locale: language,
      formattingLocale: FORMATTING[language] ?? language,
      lookup: (key) => TEXTS[language]?.[key],
    });
    translators.set(language, translator);
  }
  return translator;
}

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;
/** Details of a request that can be missing; the text around them stays the same. */
const DETAILS: ReadonlySet<string> = new Set([
  'browser',
  'os',
  'location',
  'user_agent',
  'requested_user_agent',
]);

function shown(name: string, value: string, translator: Translator): string {
  if (name.endsWith('user_agent')) {
    const agent = parseUserAgent(value);
    value = [agent.browser, agent.os].filter((part) => part !== null).join(', ');
  }
  if (value === '' && DETAILS.has(name)) return translator.t(unknownDetail);
  if (!DATE.test(value)) return value;
  return value.includes('T')
    ? `${formatDate(value, translator.formatting, 'datetime')} UTC`
    : formatDate(value, translator.formatting);
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? '',
  );

export type RenderedEmail = { subject: string; text: string; html: string };

export function renderPlatformEmail(message: EmailMessage, brand: string): RenderedEmail {
  const template = EMAIL_TEMPLATES[message.template];
  const translator = translatorFor(message.locale);
  const params = Object.fromEntries(
    Object.entries(message.params).map(([name, value]) => [name, shown(name, value, translator)]),
  );
  const subject = translator.t(template.subject, params).replace(/\s+/g, ' ').trim();
  const lines = translator
    .t(template.body, params)
    // "6. jan 2027." at the end of a sentence already has its full stop.
    .replace(/(\d{4})\.\./g, '$1.')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const actions = (template.actions ?? []).flatMap(([label, param]) => {
    const url = message.params[param];
    return url === undefined ? [] : [{ label: translator.t(label), url }];
  });
  return {
    subject,
    text: `${[...lines, ...actions.map(({ label, url }) => `${label}: ${url}`)].join('\n\n')}\n`,
    html: page(translator.locale, brand, subject, lines, actions),
  };
}

const BUTTON =
  'display:inline-block;padding:12px 20px;border-radius:8px;font-weight:600;text-decoration:none';

function page(
  language: string,
  brand: string,
  subject: string,
  lines: readonly string[],
  actions: readonly { label: string; url: string }[],
): string {
  const paragraphs = lines
    .map((line) => `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`)
    .join('\n');
  const buttons = actions
    .map(({ label, url }, index) => {
      const color = index === 0 ? 'background:#18181b;color:#ffffff' : 'color:#18181b';
      return `<p style="margin:16px 0 0"><a href="${escapeHtml(url)}" style="${BUTTON};${color}">${escapeHtml(label)}</a></p>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:1.5;color:#18181b">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border-radius:12px">
<p style="margin:0 0 20px;font-weight:700">${escapeHtml(brand)}</p>
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(subject)}</h1>
${paragraphs}
${buttons}
</div>
</body>
</html>
`;
}
