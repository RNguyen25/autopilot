package generator

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

const testKey = "sk-test-secret"

// fakeOpenAI serves one canned Responses API reply and hands each request to inspect.
func fakeOpenAI(t *testing.T, status int, reply string, inspect func(*http.Request, []byte)) OpenAI {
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
	return OpenAI{APIKey: testKey, BaseURL: server.URL, Client: server.Client()}
}

func completed(activities ...Activity) string {
	plan, _ := json.Marshal(map[string]any{"activities": activities})
	reply, _ := json.Marshal(map[string]any{
		"status": "completed",
		"output": []any{
			map[string]any{"type": "reasoning", "summary": []any{}},
			map[string]any{"type": "message", "content": []any{map[string]any{"type": "output_text", "text": string(plan)}}},
		},
	})
	return string(reply)
}

func TestOpenAISendsStructuredRequest(t *testing.T) {
	want := []Activity{
		{"Ease into it", "Settle in.", 15},
		{"Read a few pages", "Pick up a novel.", 60},
		{"Watch something comforting", "One familiar episode.", 90},
		{"Wind down", "Breathe slowly.", 15},
	}
	g := fakeOpenAI(t, http.StatusOK, completed(want...), func(r *http.Request, raw []byte) {
		if r.Method != http.MethodPost || r.URL.Path != "/responses" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		if got := r.Header.Get("Authorization"); got != "Bearer "+testKey {
			t.Errorf("unexpected Authorization header %q", got)
		}
		var body struct {
			Model        string
			Store        *bool
			Instructions string
			Input        string
			Text         struct {
				Format struct {
					Type   string
					Name   string
					Strict bool
					Schema map[string]any
				}
			}
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Fatalf("request body: %v", err)
		}
		format := body.Text.Format
		if body.Model != defaultModel || body.Store == nil || *body.Store {
			t.Errorf("unexpected model/store: %s", raw)
		}
		if format.Type != "json_schema" || format.Name != "autopilot_schedule" || !format.Strict || format.Schema["additionalProperties"] != false {
			t.Errorf("request does not use strict structured output: %s", raw)
		}
		properties := format.Schema["properties"].(map[string]any)
		activities := properties["activities"].(map[string]any)
		items := activities["items"].(map[string]any)
		fields := items["properties"].(map[string]any)
		if activities["maxItems"] != float64(maxActivities) || fields["title"].(map[string]any)["maxLength"] != float64(MaxTitleCharacters) || fields["description"].(map[string]any)["maxLength"] != float64(MaxDescriptionCharacters) {
			t.Errorf("structured output schema omits saved-plan bounds: %#v", format.Schema)
		}
		if body.Instructions != instructions || !strings.Contains(body.Input, "exactly 180 minutes") || !strings.Contains(body.Input, `"Step outside"`) {
			t.Errorf("unexpected prompt: %s", raw)
		}
	})
	got, err := g.Generate(context.Background(), 180, []string{"Step outside"})
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("Generate = %v, %v; want %v", got, err, want)
	}
}

func TestOpenAIFitsDurationsToTheBlock(t *testing.T) {
	g := fakeOpenAI(t, http.StatusOK, completed(
		Activity{"Ease into it", "Settle in.", 10},
		Activity{"Read a few pages", "Pick up a novel.", 40},
		Activity{"Step outside", "A slow loop.", 0},
		Activity{"Wind down", "Breathe slowly.", 10},
	), nil)
	got, err := g.Generate(context.Background(), 180, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := Validate(got, 180); err != nil {
		t.Fatal(err)
	}
	var durations []int
	for _, item := range got {
		durations = append(durations, item.DurationMinutes)
	}
	if want := []int{30, 115, 5, 30}; !slices.Equal(durations, want) {
		t.Errorf("durations = %v, want %v", durations, want)
	}
}

func TestOpenAIDeduplicatesTitlesBeforeFitting(t *testing.T) {
	g := fakeOpenAI(t, http.StatusOK, completed(
		Activity{"Read a chapter", "Read a few pages.", 10},
		Activity{"Read a chapter!", "Continue with the same book.", 20},
		Activity{"Take a walk", "Walk around the block.", 30},
	), nil)
	got, err := g.Generate(context.Background(), 60, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("deduplicated plan = %+v", got)
	}
	if err := Validate(got, 60); err != nil {
		t.Fatalf("deduplicated plan failed validation: %v (%+v)", err, got)
	}
	if SameTitle(got[0].Title, got[1].Title) {
		t.Fatalf("plan repeats a normalized title: %+v", got)
	}
}

func TestOpenAIErrorsAreReadable(t *testing.T) {
	cases := []struct {
		name   string
		status int
		reply  string
		want   string
	}{
		{"bad key", 401, `{"error":{"message":"Incorrect API key provided: sk-test-***cret.","code":"invalid_api_key"}}`, "rejected the API key"},
		{"forbidden", 403, `{"error":{"message":"Project does not have access"}}`, "denied access"},
		{"unknown model", 404, `{"error":{"message":"The model does not exist","code":"model_not_found"}}`, "model is not available"},
		{"quota", 429, `{"error":{"message":"You exceeded your current quota","code":"insufficient_quota"}}`, "quota is used up"},
		{"rate limit", 429, `{"error":{"message":"Rate limit reached","code":"rate_limit_exceeded"}}`, "rate limiting"},
		{"bad request", 400, `{"error":{"message":"Invalid schema for response_format","code":null}}`, "rejected the request (400)"},
		{"outage", 503, `upstream down`, "unavailable (503 Service Unavailable)"},
		{"failed", 200, `{"status":"failed","error":{"message":"The server had an error"}}`, "AI generation failed; try again"},
		{"incomplete", 200, `{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"}}`, "cut off"},
		{"refusal", 200, `{"status":"completed","output":[{"type":"message","content":[{"type":"refusal","refusal":"No."}]}]}`, "declined"},
		{"not json", 200, `<html>`, "could not read the OpenAI response"},
		{"bad plan", 200, `{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"{\"activities\":"}]}]}`, "unexpected format"},
		{"no output", 200, `{"status":"completed","output":[]}`, "no plan"},
		{"only vetoed", 200, completed(Activity{"Step outside", "A walk.", 180}), "no usable activities"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := fakeOpenAI(t, c.status, c.reply, nil).Generate(context.Background(), 180, []string{"Step outside"})
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("error %v, want it to contain %q", err, c.want)
			}
			if strings.Contains(err.Error(), "sk-") {
				t.Fatalf("error leaks key material: %v", err)
			}
		})
	}
}

func TestOpenAIRequiresKey(t *testing.T) {
	_, err := OpenAI{BaseURL: "http://127.0.0.1:1"}.Generate(context.Background(), 60, nil)
	if err == nil || !strings.Contains(err.Error(), "OPENAI_API_KEY") {
		t.Fatalf("unexpected error %v", err)
	}
}

func TestOpenAIHonorsContext(t *testing.T) {
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-release:
		}
	}))
	defer server.Close()
	defer close(release)
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	_, err := OpenAI{APIKey: testKey, BaseURL: server.URL}.Generate(ctx, 60, nil)
	if !errors.Is(err, context.DeadlineExceeded) || !strings.Contains(err.Error(), "timed out") {
		t.Fatalf("unexpected error %v", err)
	}
}

// TestOpenAILive calls the real API. Run it with OPENAI_API_KEY set and
// OPENAI_LIVE_TEST=1: go test ./internal/generator -run TestOpenAILive -count=1 -v
func TestOpenAILive(t *testing.T) {
	key := os.Getenv("OPENAI_API_KEY")
	if key == "" || os.Getenv("OPENAI_LIVE_TEST") != "1" {
		t.Skip("set OPENAI_API_KEY and OPENAI_LIVE_TEST=1 to call OpenAI")
	}
	plan, err := OpenAI{APIKey: key, Model: os.Getenv("OPENAI_MODEL")}.Generate(context.Background(), 180, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := Validate(plan, 180); err != nil {
		t.Fatal(err)
	}
	for _, item := range plan {
		t.Logf("%3d min  %s: %s", item.DurationMinutes, item.Title, item.Description)
	}
}
