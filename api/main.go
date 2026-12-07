package main

import (
	"log"
	"net/http"
	"os"
	"slices"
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
	// Developer Claude keys from the web dev panel: local origins by default,
	// ALLOW_CLIENT_AI_KEYS=1 accepts them everywhere, =0 turns them off.
	switch strings.ToLower(strings.TrimSpace(os.Getenv("ALLOW_CLIENT_AI_KEYS"))) {
	case "1", "true", "yes":
		options.ClientKeys = plans.ClientKeysAlways
	case "0", "false", "no":
		options.ClientKeys = plans.ClientKeysOff
	}
	// Server AI: Claude when ANTHROPIC_API_KEY is set (CLAUDE_MODEL and
	// CLAUDE_EFFORT default to claude-haiku-5-5 on high), else OpenAI.
	if apiKey := strings.TrimSpace(os.Getenv("ANTHROPIC_API_KEY")); apiKey != "" {
		claude := generator.Claude{
			APIKey: apiKey,
			Model:  strings.TrimSpace(os.Getenv("CLAUDE_MODEL")),
			Effort: strings.ToLower(strings.TrimSpace(os.Getenv("CLAUDE_EFFORT"))),
		}
		if claude.Effort != "" && !slices.Contains(generator.ClaudeEfforts, claude.Effort) {
			log.Fatalf("CLAUDE_EFFORT must be one of %s", strings.Join(generator.ClaudeEfforts, ", "))
		}
		options.AI = claude
	} else if apiKey := os.Getenv("OPENAI_API_KEY"); strings.TrimSpace(apiKey) != "" {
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
		if r.URL.Path == "/me" || strings.HasPrefix(r.URL.Path, "/me/") || r.URL.Path == "/saved-plans" || strings.HasPrefix(r.URL.Path, "/saved-plans/") || r.URL.Path == "/groups" || strings.HasPrefix(r.URL.Path, "/groups/") || strings.HasPrefix(r.URL.Path, "/social/") || r.URL.Path == "/posts" || strings.HasPrefix(r.URL.Path, "/posts/") || strings.HasPrefix(r.URL.Path, "/comments/") || strings.HasPrefix(r.URL.Path, "/follows/") {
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
