import { parseXml } from './parseXml';

const localCountAttribute = 'data-local-count';

export function getLocalFormatCount(root: Element): number | undefined {
  const count = root.getAttribute(localCountAttribute);
  return count === null ? undefined : Number(count);
}

// A new resource must not turn inherited formats into permanent overrides.
export function getFieldFormatterTemplate(xml: string): string {
  const root = parseXml(xml);
  if (typeof root === 'string') return xml;
  const localCount = getLocalFormatCount(root);
  if (localCount === undefined) return xml;

  root.removeAttribute(localCountAttribute);
  Array.from(root.children)
    .filter((child) => child.tagName === 'format')
    .slice(localCount)
    .forEach((format) => format.remove());
  return root.outerHTML;
}

export const escapeXml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// Replace the viewset name attribute in XML content
export const replaceViewsetNameInXml = (
  data: string | null | undefined,
  resourceName: string
): string => {
  const xml = data ?? '';
  if (typeof resourceName !== 'string' || resourceName.length === 0) return xml;
  return xml.replace(
    /(<viewset\b[^>]*\bname=)(")(.*?)\2/,
    (_match, prefix, quote) =>
      `${prefix}${quote}${escapeXml(resourceName)}${quote}`
  );
};
