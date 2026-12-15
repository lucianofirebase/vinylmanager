// Content script to act as a same-origin fetch proxy within a Discogs tab
console.log("[Discogs Matcher] Content script proxy ready on Discogs domain.");

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "fetchUrl") {
    // Sin valores de token/clave en el registro.
    console.log("[Discogs Matcher] Proxy fetching URL:", String(request.url).replace(/([?&](?:token|key|secret|signature)=)[^&#]*/gi, '$1***'));

    // Perform fetch with credentials inside discogs.com page context (inherits active cookies like __cf_bm & session)
    const headers = {
      'Accept': 'application/json, text/html, */*',
      'Accept-Language': 'es-ES,es;q=0.9,en-US;q=0.8,en;q=0.7'
    };

    if (request.headers && typeof request.headers === 'object') {
      Object.assign(headers, request.headers);
    }

    const isApiRequest = Boolean(request.url && request.url.includes('api.discogs.com'));

    // For api.discogs.com, credentials must be 'omit' to prevent browser CORS error when server returns Access-Control-Allow-Origin: *
    fetch(request.url, {
      method: 'GET',
      credentials: isApiRequest ? 'omit' : 'include',
      headers: headers
    })
    .then(async response => {
      // Check HTTP Status
      if (response.status === 429) {
        return sendResponse({
          success: false,
          error: "HTTP Error 429: Too Many Requests",
          status: 429,
          isRateLimited: true
        });
      }

      if (response.status === 401 || response.status === 403) {
        return sendResponse({
          success: false,
          error: `HTTP Error ${response.status}: Unauthorized / Session Expired`,
          status: response.status,
          isSessionExpired: true
        });
      }

      if (!response.ok) {
        return sendResponse({
          success: false,
          error: `HTTP Error ${response.status}: ${response.statusText}`,
          status: response.status
        });
      }

      // Check if redirected to login page
      const redirectedToLogin = response.url && (response.url.includes('/login') || response.url.includes('/users/login'));
      const html = await response.text();

      if (redirectedToLogin || (html.includes('id="login-form"') && !request.url.includes('/login'))) {
        return sendResponse({
          success: false,
          error: "Session expired or Discogs login required",
          status: 401,
          isSessionExpired: true
        });
      }

      sendResponse({ success: true, html, status: response.status });
    })
    .catch(error => {
      console.error("[Discogs Matcher] Same-origin fetch network error:", error);
      sendResponse({
        success: false,
        error: error.message || "Network error in proxy tab",
        isNetworkError: true
      });
    });

    return true; // Keep message channel open for async response
  }
});
