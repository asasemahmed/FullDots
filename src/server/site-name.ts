/** The website of a link: its host, without "www.". Empty for a text that is no link. */
export function siteName(link: string): string {
  try {
    return new URL(
      /^https?:\/\//i.test(link) ? link : `https://${link}`,
    ).hostname
      .replace(/^www\./, '')
      .replace(/\.$/, '');
  } catch {
    return '';
  }
}
