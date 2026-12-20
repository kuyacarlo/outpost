// Package web serves the built Astro site and React console from one origin.
package web

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

var mimeByExt = map[string]string{
	".html":  "text/html; charset=utf-8",
	".js":    "text/javascript; charset=utf-8",
	".mjs":   "text/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".json":  "application/json; charset=utf-8",
	".png":   "image/png",
	".jpg":   "image/jpeg",
	".jpeg":  "image/jpeg",
	".svg":   "image/svg+xml",
	".ico":   "image/x-icon",
	".woff":  "font/woff",
	".woff2": "font/woff2",
	".ttf":   "font/ttf",
	".otf":   "font/otf",
	".txt":   "text/plain; charset=utf-8",
	".map":   "application/json",
}

var consolePrefixes = []string{
	"/overview", "/pipelines", "/tables", "/notebooks", "/sync", "/settings",
	"/login", "/welcome", "/500", "/404",
}

// Handler serves site files, console SPA routes and static assets.
type Handler struct {
	SiteDist    string
	ConsoleDist string
}

// New creates a static handler for the given dist directories.
func New(siteDist, consoleDist string) *Handler {
	return &Handler{SiteDist: siteDist, ConsoleDist: consoleDist}
}

func isConsoleRoute(pathname string) bool {
	for _, p := range consolePrefixes {
		if pathname == p || strings.HasPrefix(pathname, p+"/") {
			return true
		}
	}
	return false
}

func tryFile(baseDir, pathname string) string {
	if baseDir == "" {
		return ""
	}
	base, err := filepath.Abs(baseDir)
	if err != nil {
		return ""
	}
	rel := pathname
	if rel == "/" || rel == "" {
		rel = "/index.html"
	}
	if strings.HasSuffix(rel, "/") {
		rel += "index.html"
	}
	target := filepath.Join(base, filepath.FromSlash(strings.TrimPrefix(rel, "/")))
	if target != base && !strings.HasPrefix(target, base+string(filepath.Separator)) {
		return ""
	}
	info, err := os.Stat(target)
	if err != nil {
		return ""
	}
	if info.Mode().IsRegular() {
		return target
	}
	if info.IsDir() {
		index := filepath.Join(target, "index.html")
		if st, err := os.Stat(index); err == nil && st.Mode().IsRegular() {
			return index
		}
	}
	return ""
}

func serveFile(w http.ResponseWriter, r *http.Request, file string, status int) {
	body, err := os.ReadFile(file)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Internal server error")
		return
	}
	ext := strings.ToLower(filepath.Ext(file))
	ct := mimeByExt[ext]
	if ct == "" {
		ct = "application/octet-stream"
	}
	cache := "public, max-age=3600"
	if ext == ".html" {
		cache = "no-store"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Content-Length", itoa(len(body)))
	w.Header().Set("Cache-Control", cache)
	w.WriteHeader(status)
	if r.Method == http.MethodHead {
		return
	}
	_, _ = w.Write(body)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var buf [20]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"message": message})
}

// ServeHTTP serves static assets and SPA fallbacks.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	method := r.Method
	if method != http.MethodGet && method != http.MethodHead {
		writeError(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	pathname := r.URL.Path
	preferConsole := strings.HasPrefix(pathname, "/assets/") ||
		pathname == "/mockServiceWorker.js" ||
		isConsoleRoute(pathname)

	roots := []string{h.SiteDist, h.ConsoleDist}
	if preferConsole {
		roots = []string{h.ConsoleDist, h.SiteDist}
	}
	for _, root := range roots {
		if file := tryFile(root, pathname); file != "" {
			serveFile(w, r, file, http.StatusOK)
			return
		}
	}
	if isConsoleRoute(pathname) {
		if index := tryFile(h.ConsoleDist, "/index.html"); index != "" {
			serveFile(w, r, index, http.StatusOK)
			return
		}
	}
	if notFound := tryFile(h.SiteDist, "/404.html"); notFound != "" {
		serveFile(w, r, notFound, http.StatusNotFound)
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}
