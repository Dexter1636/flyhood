package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestGameHandler(t *testing.T) {
	directory := t.TempDir()
	gamePath := filepath.Join(directory, "game")
	tile := []byte{0x1f, 0x8b, 0x08, 0x00}
	for name, contents := range map[string][]byte{
		"maps/map.tile": tile,
		"index.html":    []byte("<!doctype html>"),
		"assets/app.js": []byte("export {};"),
		"../secret.txt": []byte("outside of the game"),
	} {
		file := filepath.Join(gamePath, name)
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, contents, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	game, err := os.OpenRoot(gamePath)
	if err != nil {
		t.Fatal(err)
	}
	defer game.Close()

	for _, test := range []struct {
		method, route string
		code          int
		contentType   string
	}{
		{http.MethodGet, "/", 200, "text/html; charset=utf-8"},
		{http.MethodGet, "/assets/app.js", 200, "text/javascript; charset=utf-8"},
		{http.MethodGet, "/maps/map.tile", 200, "application/octet-stream"},
		{http.MethodHead, "/maps/map.tile", 200, "application/octet-stream"},
		{http.MethodGet, identityPath, 200, "text/plain; charset=utf-8"},
		{http.MethodGet, "/maps/", 404, ""},
		{http.MethodGet, "/maps/%2e%2e/%2e%2e/secret.txt", 404, ""},
		{http.MethodGet, "/maps/missing.tile", 404, ""},
		{http.MethodPost, "/", 405, ""},
	} {
		t.Run(test.method+" "+test.route, func(t *testing.T) {
			request := httptest.NewRequest(test.method, "http://"+address+test.route, nil)
			request.Header.Set("Accept-Encoding", "gzip")
			response := httptest.NewRecorder()
			gameHandler(game).ServeHTTP(response, request)
			if response.Code != test.code {
				t.Fatalf("status %d, want %d", response.Code, test.code)
			}
			if test.contentType != "" && response.Header().Get("Content-Type") != test.contentType {
				t.Fatalf("content type = %s", response.Header().Get("Content-Type"))
			}
			if test.method == http.MethodHead && response.Body.Len() != 0 {
				t.Fatal("HEAD returned a body")
			}
			if test.method == http.MethodGet && test.route == "/maps/map.tile" &&
				(response.Header().Get("Content-Encoding") != "" || !bytes.Equal(response.Body.Bytes(), tile)) {
				t.Fatal("tile bytes or encoding changed in transit")
			}
		})
	}
	response := httptest.NewRecorder()
	gameHandler(game).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "http://example.com/", nil))
	if response.Code != http.StatusForbidden {
		t.Fatalf("foreign Host accepted with status %d", response.Code)
	}
}
