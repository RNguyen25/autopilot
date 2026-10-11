package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/RNguyen25/autopilot/api/internal/generator"
	"github.com/RNguyen25/autopilot/api/internal/plans"
)

func main() {
	addr := os.Getenv("API_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	origins := []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	if origin := os.Getenv("WEB_ORIGIN"); origin != "" {
		origins = []string{origin}
	}

	server := &http.Server{
		Addr:              addr,
		Handler:           plans.NewHandler(generator.Fake{}, origins),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       time.Minute,
	}
	log.Printf("Schedule API listening on %s (fake generator)", addr)
	log.Fatal(server.ListenAndServe())
}
