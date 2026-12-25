// Pocket SNES for Windows — a tiny native launcher.
//
// It embeds the web app, serves it on a loopback port and opens it in an
// Edge app window (or the default browser). When the window is closed the
// page stops pinging and the launcher quits on its own.
package main

import (
	"embed"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed web
var embedded embed.FS

var lastSeen atomic.Int64

const keepAlive = `<script>
(function () {
  var ping = function () { fetch("/__ping", { cache: "no-store" }).catch(function () {}); };
  ping();
  setInterval(ping, 8000);
})();
</script>`

// The port is fixed so the browser keeps the same origin (and with it the
// game library in IndexedDB) between runs; nearby ports are a fallback.
var preferredPorts = []int{17830, 17831, 17832, 17833, 17834}

func main() {
	web, err := fs.Sub(embedded, "web")
	if err != nil {
		fail(err)
	}

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastSeen.Store(time.Now().Unix())
		path := r.URL.Path
		if path == "/" {
			path = "/index.html"
		}
		if strings.HasSuffix(path, ".html") {
			if body, err := fs.ReadFile(web, strings.TrimPrefix(path, "/")); err == nil {
				page := strings.Replace(string(body), "</body>", keepAlive+"</body>", 1)
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store")
				w.Write([]byte(page))
				return
			}
		}
		http.FileServer(http.FS(web)).ServeHTTP(w, r)
	})

	ln, port := listen()
	url := fmt.Sprintf("http://127.0.0.1:%d/", port)
	go http.Serve(ln, handler)
	go quitWhenIdle()

	openBrowser(url)
	select {}
}

func listen() (net.Listener, int) {
	for _, port := range preferredPorts {
		if ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port)); err == nil {
			return ln, port
		}
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fail(err)
	}
	return ln, ln.Addr().(*net.TCPAddr).Port
}

// Once a page has been served, a minute without a ping means the window is
// gone. The page pings every 8 seconds while it is open.
func quitWhenIdle() {
	for {
		time.Sleep(5 * time.Second)
		seen := lastSeen.Load()
		if seen > 0 && time.Now().Unix()-seen > 60 {
			os.Exit(0)
		}
	}
}

func openBrowser(url string) {
	if runtime.GOOS != "windows" {
		exec.Command("xdg-open", url).Start()
		return
	}
	if edge := findEdge(); edge != "" {
		cmd := exec.Command(edge, "--app="+url, "--window-size=1180,820")
		if err := cmd.Start(); err == nil {
			return
		}
	}
	// No Edge: hand the URL to whatever the system uses for http links.
	exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func findEdge() string {
	candidates := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Microsoft", "Edge", "Application", "msedge.exe"),
	}
	for _, c := range candidates {
		if c == "" || strings.HasPrefix(c, "Microsoft") {
			continue
		}
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c
		}
	}
	if p, err := exec.LookPath("msedge"); err == nil {
		return p
	}
	return ""
}

func fail(err error) {
	exec.Command("rundll32", "user32.dll,MessageBox", "Pocket SNES", err.Error(), "0").Run()
	os.Exit(1)
}
