export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/app") {
      url.pathname = "/app/";
      return Response.redirect(url, 308);
    }
    if (
      url.pathname.startsWith("/app/") &&
      url.pathname !== "/app/" &&
      !/^\/app\/(?:assets\/|mockServiceWorker\.js$)/.test(url.pathname)
    ) {
      url.pathname = "/app/";
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
