export default {
  fetch(request) {
    const url = new URL(request.url);
    url.hostname = "outpost.kuyacarlo.dev";
    if (url.pathname === "/") {
      url.pathname = "/app/";
    } else if (url.pathname === "/app") {
      url.pathname = "/app/";
    } else if (!url.pathname.startsWith("/app/")) {
      url.pathname = `/app${url.pathname}`;
    }
    return Response.redirect(url, 308);
  },
};
