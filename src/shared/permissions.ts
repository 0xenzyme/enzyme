export function hostPatternFromBaseURL(baseURL: string): string {
  const url = new URL(baseURL);
  return `${url.protocol}//${url.host}/*`;
}

export async function requestProviderHostPermission(baseURL: string): Promise<boolean> {
  return chrome.permissions.request({
    origins: [hostPatternFromBaseURL(baseURL)]
  });
}
