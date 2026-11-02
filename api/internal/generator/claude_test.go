package generator

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

const claudeTestKey = "sk-ant-test-secret-key-0001"

// fakeClaude serves one canned Messages API reply and hands each request to inspect.
func fakeClaude(t *testing.T, status int, reply string, inspect func(*http.Request, []byte)) Claude {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if inspect != nil {
			inspect(r, body)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = io.WriteString(w, reply)
	}))
	t.Cleanup(server.Close)
	return Claude{APIKey: claudeTestKey, BaseURL: server.URL, Client: server.Client()}
}

func claudeReply(stopReason string, activities ...Activity) string {
	plan, _ := json.Marshal(map[string]any{"activities": activities})
	reply, _ := json.Marshal(map[string]any{
		"type":        "message",
		"role":        "assistant",
		"stop_reason": stopReason,
		"content": []any{
			map[string]any{"type": "thinking", "thinking": "Planning a calm block.", "signature": "sig"},
			map[string]any{"type": "text", "text": string(plan)},
		},
	})
	return string(reply)
}

func hasBoundKeyword(value any) bool {
	switch typed := value.(type) {
	case map[string]any:
		for key, item := range typed {
			if key == "maxItems" || key == "maxLength" || key == "minimum" || hasBoundKeyword(item) {
				return true
			}
		}
	case []any:
		for _, item := range typed {
			if hasBoundKeyword(item) {
				return true
			}
		}
	}
	return false
}

func TestClaudeSendsStructuredRequestWithHaikuOnHigh(t *testing.T) {
	want := []Activity{
		{"Ease into it", "Settle in.", 15},
		{"Read a few pages", "Pick up a novel.", 60},
		{"Watch something comforting", "One familiar episode.", 90},
		{"Wind down", "Breathe slowly.", 15},
	}
	g := fakeClaude(t, http.StatusOK, claudeReply("end_turn", want...), func(r *http.Request, raw []byte) {
		if r.Method != http.MethodPost || r.URL.Path != "/messages" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("x-api-key") != claudeTestKey || r.Header.Get("anthropic-version") != anthropicVersion || r.Header.Get("Authorization") != "" {
			t.Errorf("unexpected auth headers: %v", r.Header)
		}
		var body struct {
			Model     string `json:"model"`
			MaxTokens int    `json:"max_tokens"`
			System    string `json:"system"`
			Messages  []struct {
				Role    string `json:"role"`
				Content string `json:"content"`
			} `json:"messages"`
			OutputConfig struct {
				Effort string `json:"effort"`
				Format struct {
					Type   string         `json:"type"`
					Schema map[string]any `json:"schema"`
				} `json:"format"`
			} `json:"output_config"`
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Fatalf("request body: %v", err)
		}
		if body.Model != "claude-haiku-5-5" || body.OutputConfig.Effort != "high" || body.MaxTokens < 4096 {
			t.Errorf("unexpected model/effort/max_tokens: %s", raw)
		}
		format := body.OutputConfig.Format
		if format.Type != "json_schema" || format.Schema["additionalProperties"] != false || hasBoundKeyword(format.Schema) {
			t.Errorf("schema is not a supported strict JSON schema: %s", raw)
		}
		if body.System != instructions || len(body.Messages) != 1 || body.Messages[0].Role != "user" ||
			!strings.Contains(body.Messages[0].Content, "exactly 180 minutes") || !strings.Contains(body.Messages[0].Content, `"Step outside"`) {
			t.Errorf("unexpected prompt: %s", raw)
		}
	})
	got, err := g.Generate(context.Background(), 180, []string{"Step outside"})
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("Generate = %v, %v; want %v", got, err, want)
	}
	if hasBoundKeyword(claudePlanSchema) || !hasBoundKeyword(planSchema) {
		t.Fatal("the Claude schema copy must drop bounds without changing the OpenAI schema")
	}
}

func TestClaudeUsesChosenModelAndEffortAndFitsDurations(t *testing.T) {
	g := fakeClaude(t, http.StatusOK, claudeReply("end_turn",
		Activity{"Ease into it", "Settle in.", 10},
		Activity{"Read a few pages", "Pick up a novel.", 40},
		Activity{strings.Repeat("T", MaxTitleCharacters+30), "A slow loop.", 0},
		Activity{"Wind down", "Breathe slowly.", 10},
	), func(r *http.Request, raw []byte) {
		if !strings.Contains(string(raw), `"model":"claude-sonnet-5-5"`) || !strings.Contains(string(raw), `"effort":"low"`) {
			t.Errorf("model/effort not forwarded: %s", raw)
		}
	})
	g.Model, g.Effort = "claude-sonnet-5-5", "low"
	got, err := g.Generate(context.Background(), 180, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := Validate(got, 180); err != nil {
		t.Fatal(err)
	}
	if len([]rune(got[2].Title)) != MaxTitleCharacters {
		t.Errorf("long title was not truncated: %d runes", len([]rune(got[2].Title)))
	}
}

func TestClaudeErrorsAreReadableAndNeverEchoTheKey(t *testing.T) {
	cases := []struct {
		name   string
		status int
		reply  string
		want   string
	}{
		{"bad key", http.StatusUnauthorized, `{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}`, "rejected the API key"},
		{"no access", http.StatusForbidden, `{}`, "denied access"},
		{"unknown model", http.StatusNotFound, `{"type":"error","error":{"type":"not_found_error","message":"model: nope"}}`, "model is not available"},
		{"rate limit", http.StatusTooManyRequests, `{}`, "rate limiting"},
		{"overloaded", 529, `{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}`, "unavailable (529)"},
		{"invalid request", http.StatusBadRequest, `{"type":"error","error":{"type":"invalid_request_error","message":"output_config.effort: xhigh is not supported"}}`, "xhigh is not supported"},
		{"refusal", http.StatusOK, claudeReply("refusal"), "declined"},
		{"cut off", http.StatusOK, claudeReply("max_tokens"), "cut off"},
		{"no text", http.StatusOK, `{"stop_reason":"end_turn","content":[{"type":"thinking","thinking":"hm"}]}`, "no plan"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := fakeClaude(t, tc.status, tc.reply, nil).Generate(context.Background(), 60, nil)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("error = %v, want it to mention %q", err, tc.want)
			}
			if strings.Contains(err.Error(), claudeTestKey) {
				t.Fatalf("error leaks the key: %v", err)
			}
		})
	}
}

func TestClaudeRequiresKeyAndKnownEffort(t *testing.T) {
	if _, err := (Claude{}).Generate(context.Background(), 60, nil); err == nil || !strings.Contains(err.Error(), "key is required") {
		t.Fatalf("missing key error = %v", err)
	}
	if _, err := (Claude{APIKey: claudeTestKey, Effort: "turbo"}).Generate(context.Background(), 60, nil); err == nil || !strings.Contains(err.Error(), "effort") {
		t.Fatalf("unknown effort error = %v", err)
	}
}
