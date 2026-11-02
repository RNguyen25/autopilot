package main

import (
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"autopilot/api/internal/accounts"
	"autopilot/api/internal/generator"
	"autopilot/api/internal/plans"
)

func main() {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	addr := strings.TrimSpace(os.Getenv("API_ADDR"))
	if addr == "" {
		addr = ":" + port
	}

	origins := []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	if configured := strings.TrimSpace(os.Getenv("WEB_ORIGIN")); configured != "" {
		origins = splitOrigins(configured)
	}

	options := plans.Options{Local: generator.Local{}, AllowedOrigins: origins}
	if apiKey := os.Getenv("OPENAI_API_KEY"); strings.TrimSpace(apiKey) != "" {
		options.AI = generator.OpenAI{APIKey: apiKey, Model: os.Getenv("OPENAI_MODEL")}
	}

	defaultSource := "demo"
	if options.AI != nil {
		defaultSource = "ai"
	}
	accountHandler := accounts.NewHandler(accounts.Options{
		SupabaseURL: os.Getenv("SUPABASE_URL"), PublishableKey: os.Getenv("SUPABASE_PUBLISHABLE_KEY"), AllowedOrigins: origins,
	})
	planHandler := plans.NewHandler(options)
	routes := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/me" || strings.HasPrefix(r.URL.Path, "/me/") || r.URL.Path == "/saved-plans" || strings.HasPrefix(r.URL.Path, "/saved-plans/") {
			accountHandler.ServeHTTP(w, r)
			return
		}
		planHandler.ServeHTTP(w, r)
	})
	server := &http.Server{
		Addr:              addr,
		Handler:           routes,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      35 * time.Second,
		IdleTimeout:       time.Minute,
	}
	log.Printf("Autopilot API listening on %s (default %s generator)", addr, defaultSource)
	log.Fatal(server.ListenAndServe())
}

func splitOrigins(configured string) []string {
	parts := strings.Split(configured, ",")
	origins := make([]string, 0, len(parts))
	for _, origin := range parts {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}
