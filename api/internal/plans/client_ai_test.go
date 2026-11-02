package plans

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"autopilot/api/internal/generator"
)

const devKey = "sk-ant-dev-panel-key-0001"

func clientHandler(policy ClientKeyPolicy, origins []string, configs *[]ClientAIConfig, local generator.Generator) http.Handler {
	return NewHandler(Options{
		Local:          local,
		AllowedOrigins: origins,
		ClientKeys:     policy,
		ClientAI: func(config ClientAIConfig) generator.Generator {
			*configs = append(*configs, config)
			return &testGenerator{}
		},
	})
}

func postWithKey(h http.Handler, origin, body string, headers map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	for key, value := range headers {
		r.Header.Set(key, value)
	}
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	return rr
}

const aiBody = `{"start_time":"14:00","end_time":"15:00","mode":"ai"}`

func TestDevClaudeKeyFromLocalOriginDefaultsToHaikuOnHigh(t *testing.T) {
	var configs []ClientAIConfig
	h := clientHandler(ClientKeysLocal, []string{"http://localhost:3000"}, &configs, nil)
	rr := postWithKey(h, "http://localhost:3000", aiBody, map[string]string{HeaderClaudeKey: devKey})
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil || got.Source != "ai" {
		t.Fatalf("response = %+v, %v", got, err)
	}
	want := ClientAIConfig{APIKey: devKey, Model: "claude-haiku-5-5", Effort: "high"}
	if len(configs) != 1 || configs[0] != want {
		t.Fatalf("configs = %+v, want %+v", configs, want)
	}
	if strings.Contains(rr.Body.String(), devKey) {
		t.Fatal("response echoes the key")
	}
}

func TestDevClaudeKeyHonorsModelEffortAndPolicy(t *testing.T) {
	var configs []ClientAIConfig
	headers := map[string]string{HeaderClaudeKey: devKey, HeaderClaudeModel: "claude-sonnet-5-5", HeaderClaudeEffort: "max"}

	h := clientHandler(ClientKeysLocal, []string{"http://127.0.0.1:3000", "https://app.example"}, &configs, nil)
	if rr := postWithKey(h, "http://127.0.0.1:3000", aiBody, headers); rr.Code != http.StatusOK {
		t.Fatalf("loopback status = %d; body: %s", rr.Code, rr.Body.String())
	}
	if configs[0].Model != "claude-sonnet-5-5" || configs[0].Effort != "max" {
		t.Fatalf("config = %+v", configs[0])
	}
	if msg := assertJSONError(t, postWithKey(h, "https://app.example", aiBody, headers), http.StatusForbidden); !strings.Contains(msg, "ALLOW_CLIENT_AI_KEYS") {
		t.Fatalf("forbidden message = %q", msg)
	}
	assertJSONError(t, postWithKey(h, "", aiBody, headers), http.StatusForbidden)

	always := clientHandler(ClientKeysAlways, []string{"https://app.example"}, &configs, nil)
	if rr := postWithKey(always, "https://app.example", aiBody, headers); rr.Code != http.StatusOK {
		t.Fatalf("always status = %d; body: %s", rr.Code, rr.Body.String())
	}
	off := clientHandler(ClientKeysOff, []string{"http://localhost:3000"}, &configs, nil)
	assertJSONError(t, postWithKey(off, "http://localhost:3000", aiBody, headers), http.StatusForbidden)
	if len(configs) != 2 {
		t.Fatalf("client generator built %d times, want 2", len(configs))
	}
}

func TestDevClaudeKeyValidationAndDemoMode(t *testing.T) {
	var configs []ClientAIConfig
	local := &testGenerator{}
	h := clientHandler(ClientKeysLocal, []string{"http://localhost:3000"}, &configs, local)
	for name, headers := range map[string]map[string]string{
		"short key":  {HeaderClaudeKey: "sk-short"},
		"spaced key": {HeaderClaudeKey: "sk-ant-dev panel key 000001"},
		"bad effort": {HeaderClaudeKey: devKey, HeaderClaudeEffort: "turbo"},
		"bad model":  {HeaderClaudeKey: devKey, HeaderClaudeModel: "Claude Haiku!"},
	} {
		t.Run(name, func(t *testing.T) {
			assertJSONError(t, postWithKey(h, "http://localhost:3000", aiBody, headers), http.StatusBadRequest)
		})
	}
	rr := postWithKey(h, "http://localhost:3000", `{"start_time":"14:00","end_time":"15:00","mode":"demo"}`, map[string]string{HeaderClaudeKey: devKey})
	if rr.Code != http.StatusOK || len(local.calls) != 1 || len(configs) != 0 {
		t.Fatalf("demo mode should ignore the dev key: %d, %d local calls, %d client configs", rr.Code, len(local.calls), len(configs))
	}
}

func TestHealthAndPreflightAdvertiseDevClaudeKeys(t *testing.T) {
	h := NewHandler(Options{AllowedOrigins: []string{"http://localhost:3000", "https://app.example"}})
	for origin, want := range map[string]bool{"http://localhost:3000": true, "https://app.example": false} {
		r := httptest.NewRequest(http.MethodGet, "/health", nil)
		r.Header.Set("Origin", origin)
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, r)
		var health healthResponse
		if err := json.Unmarshal(rr.Body.Bytes(), &health); err != nil || health.ClientAIKeys != want {
			t.Fatalf("%s health = %+v, %v; want client_ai_keys %v", origin, health, err, want)
		}
	}
	r := httptest.NewRequest(http.MethodOptions, "/plans/generate", nil)
	r.Header.Set("Origin", "http://localhost:3000")
	r.Header.Set("Access-Control-Request-Method", http.MethodPost)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	allowed := strings.ToLower(rr.Header().Get("Access-Control-Allow-Headers"))
	for _, header := range []string{HeaderClaudeKey, HeaderClaudeModel, HeaderClaudeEffort} {
		if !strings.Contains(allowed, strings.ToLower(header)) {
			t.Fatalf("preflight does not allow %s: %q", header, allowed)
		}
	}
}
