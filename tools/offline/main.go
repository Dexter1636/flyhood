package main

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const address = "127.0.0.1:34821"
const gameURL = "http://" + address + "/"
const identityPath = "/__flyhood_offline"

var buildID = "development" // Set by build.py to identify the exact package.

func main() {
	serveOnly := flag.Bool("serve-only", false, "start without opening the browser")
	flag.Parse()
	if err := launch(*serveOnly); err != nil {
		fmt.Fprintln(os.Stderr, err)
		if !*serveOnly {
			fmt.Fprintln(os.Stderr, "按 Enter 退出。")
			_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
		}
		os.Exit(1)
	}
}

func launch(serveOnly bool) error {
	executable, err := os.Executable()
	if err != nil {
		return fmt.Errorf("无法定位启动器：%w", err)
	}
	game, err := os.OpenRoot(filepath.Join(filepath.Dir(executable), "game"))
	if err != nil {
		return errors.New("找不到 game 文件夹，请完整解压后再启动 Flyhood。")
	}
	defer game.Close()
	for _, name := range []string{"index.html", "maps/shanghai-city-v2/download.json"} {
		if info, err := game.Stat(name); err != nil || !info.Mode().IsRegular() {
			return fmt.Errorf("缺少游戏文件 %s，请重新完整解压。", name)
		}
	}

	listener, err := net.Listen("tcp4", address)
	if err != nil {
		if !serveOnly && samePackageRunning() {
			showGame()
			return nil
		}
		return fmt.Errorf("无法使用本机地址 %s。若旧版 Flyhood 仍在运行，请先关闭旧版启动窗口再试：%w", address, err)
	}
	server := &http.Server{
		Handler:           gameHandler(game),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	fmt.Printf("Flyhood 离线版 · %s\n关闭此窗口或按 Ctrl+C 可退出。\n", gameURL)
	if !serveOnly {
		go showGame()
	}
	return server.Serve(listener)
}

func showGame() {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		command = exec.Command("/usr/bin/open", gameURL)
	case "windows":
		command = exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", gameURL)
	}
	if command == nil || command.Run() != nil {
		fmt.Printf("请在浏览器中打开 %s\n", gameURL)
	}
}

func samePackageRunning() bool {
	client := http.Client{
		Timeout:       time.Second,
		Transport:     &http.Transport{DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	response, err := client.Get("http://" + address + identityPath)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, int64(len(buildID)+1)))
	return err == nil && response.StatusCode == http.StatusOK && string(body) == buildID
}

func gameHandler(game *os.Root) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Host != address {
			http.Error(w, "Invalid loopback host", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == identityPath {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Content-Length", fmt.Sprint(len(buildID)))
			if r.Method == http.MethodGet {
				_, _ = io.WriteString(w, buildID)
			}
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		if r.URL.Path == "/" {
			name = "index.html"
		}
		if !validGamePath(name) {
			http.NotFound(w, r)
			return
		}
		file, err := game.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer file.Close()
		info, err := file.Stat()
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		switch path.Ext(name) {
		case ".js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".tile":
			// MapStream decompresses the tile itself. Deliver its bytes unchanged.
			w.Header().Set("Content-Type", "application/octet-stream")
		}
		http.ServeContent(w, r, name, info.ModTime(), file)
	}
}

func validGamePath(name string) bool {
	if strings.ContainsAny(name, `\:`) || name != path.Clean(name) {
		return false
	}
	if name == "index.html" || name == "credits.html" {
		return true
	}
	first, _, _ := strings.Cut(name, "/")
	return first == "assets" || first == "maps" || first == "licenses"
}
