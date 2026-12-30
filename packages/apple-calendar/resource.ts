export function isCalendarResource(block: string): boolean {
  const resourceType = /<(?:[\w.-]+:)?resourcetype(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?resourcetype\s*>/.exec(block);
  // Match the exact local name on the start tag, including paired and self-closing forms.
  return /<(?:[\w.-]+:)?calendar(?=[\s/>])/.test(resourceType?.[1] ?? "");
}
