/** Text as it was sent or received: JSON, headers, a response body. */
export function CodeBlock({ label, text }: { label: string; text: string }) {
  return (
    <pre
      role="region"
      aria-label={label}
      className="bg-subtle num max-h-80 overflow-auto rounded-md p-3 text-xs break-words whitespace-pre-wrap"
    >
      {text}
    </pre>
  );
}

export const headerText = (headers: Readonly<Record<string, string>>): string =>
  Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n');

export const jsonText = (value: unknown): string => JSON.stringify(value, null, 2);

/** A response body in its JSON layout when it is JSON. */
export function bodyText(body: string): string {
  try {
    return jsonText(JSON.parse(body));
  } catch {
    return body;
  }
}
