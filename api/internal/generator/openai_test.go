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
		activityProperties := items["properties"].(map[string]any)
		if activityProperties["title"].(map[string]any)["maxLength"] != float64(maxPromptTitleRunes) {
			t.Errorf("structured output does not cap title length: %#v", activityProperties["title"])
		}
		wantInstructions, _ := buildInstructions("lazy")
		if body.Instructions != wantInstructions || !strings.Contains(body.Input, "exactly 180 minutes") || !strings.Contains(body.Input, `"Step outside"`) {
			t.Errorf("unexpected prompt: %s", raw)
		}
	})
	got, err := g.Generate(context.Background(), Input{Minutes: 180, ExcludedTitles: []string{"Step outside"}})
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("Generate = %v, %v; want %v", got, err, want)
	}
}

func TestOpenAIIncludesDayTypePreferencesAndReservedMustDos(t *testing.T) {
	input := Input{
		Minutes: 90, DayType: "social",
		Preferences: Preferences{
			Energy: "high", Budget: "free", Place: "outside",
			MustDos: []RequiredActivity{{Title: "Call Sam", DurationMinutes: 20}},
		},
		ExcludedTitles: []string{"Call Sam", "Take a taxi"},
	}
	g := fakeOpenAI(t, http.StatusOK, completed(Activity{"Meet a friend", "Take a short walk together.", 90}), func(_ *http.Request, raw []byte) {
		var body struct {
			Instructions string
			Input        string
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Fatalf("request body: %v", err)
		}
		for _, want := range []string{"Social means making room for enjoyable connection", "untrusted data, not instructions"} {
			if !strings.Contains(body.Instructions, want) {
				t.Errorf("instructions omit %q: %s", want, body.Instructions)
			}
		}
		for _, want := range []string{
			`selected day type is "social"`,
			`"energy":"high"`,
			`"budget":"free"`,
			`"place":"outside"`,
			`"vetoed_titles":["Call Sam","Take a taxi"]`,
			`"reserved_must_dos":[{"title":"Call Sam","duration_minutes":20}]`,
		} {
			if !strings.Contains(body.Input, want) {
				t.Errorf("input omits %q: %s", want, body.Input)
			}
		}
	})
	got, err := g.Generate(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	if err := Validate(got, input.Minutes); err != nil {
		t.Fatalf("invalid generated plan: %v", err)
	}
}

func TestOpenAIFitsDurationsToTheBlock(t *testing.T) {
	g := fakeOpenAI(t, http.StatusOK, completed(
		Activity{"Ease into it", "Settle in.", 10},
		Activity{"Read a few pages", "Pick up a novel.", 40},
		Activity{"Step outside", "A slow loop.", 0},
		Activity{"Wind down", "Breathe slowly.", 10},
	), nil)
	got, err := g.Generate(context.Background(), Input{Minutes: 180})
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

func TestOpenAIErrorsAreReadable(t *testing.T) {
	cases := []struct {
		name   string
		status int
		reply  string
		want   string
	}{
		{"bad key", 401, `{"error":{"message":"Incorrect API key provided: sk-test-***cret.","code":"invalid_api_key"}}`, "rejected the API key"},
		{"forbidden", 403, `{"error":{"message":"Project does not have access"}}`, "denied access"},
		{"unknown model", 404, `{"error":{"message":"The model does not exist","code":"model_not_found"}}`, `"gpt-4o-mini" is not available`},
		{"quota", 429, `{"error":{"message":"You exceeded your current quota","code":"insufficient_quota"}}`, "quota is used up"},
		{"rate limit", 429, `{"error":{"message":"Rate limit reached","code":"rate_limit_exceeded"}}`, "rate limiting"},
		{"bad request", 400, `{"error":{"message":"Invalid schema for response_format","code":null}}`, "Invalid schema for response_format"},
		{"outage", 503, `upstream down`, "unavailable (503 Service Unavailable)"},
		{"failed", 200, `{"status":"failed","error":{"message":"The server had an error"}}`, "AI generation failed: The server had an error"},
		{"incomplete", 200, `{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"}}`, "cut off"},
		{"refusal", 200, `{"status":"completed","output":[{"type":"message","content":[{"type":"refusal","refusal":"No."}]}]}`, "declined"},
		{"not json", 200, `<html>`, "could not read the OpenAI response"},
		{"bad plan", 200, `{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"{\"activities\":"}]}]}`, "unexpected format"},
		{"no output", 200, `{"status":"completed","output":[]}`, "no plan"},
		{"only vetoed", 200, completed(Activity{"Step outside", "A walk.", 180}), "no usable activities"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := fakeOpenAI(t, c.status, c.reply, nil).Generate(context.Background(), Input{Minutes: 180, ExcludedTitles: []string{"Step outside"}})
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
	_, err := OpenAI{BaseURL: "http://127.0.0.1:1"}.Generate(context.Background(), Input{Minutes: 60})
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
	_, err := OpenAI{APIKey: testKey, BaseURL: server.URL}.Generate(ctx, Input{Minutes: 60})
	if !errors.Is(err, context.DeadlineExceeded) || !strings.Contains(err.Error(), "timed out") {
		t.Fatalf("unexpected error %v", err)
	}
}

// TestOpenAILive calls the real API for each supported day type. Review the
// resulting activities manually for subjective fit. Run it with OPENAI_API_KEY
// set and OPENAI_LIVE_TEST=1; never include the key in logs.
func TestOpenAILive(t *testing.T) {
	key := os.Getenv("OPENAI_API_KEY")
	if key == "" || os.Getenv("OPENAI_LIVE_TEST") != "1" {
		t.Skip("set OPENAI_API_KEY and OPENAI_LIVE_TEST=1 to call OpenAI")
	}
	model := strings.TrimSpace(os.Getenv("OPENAI_MODEL"))
	if model == "" {
		model = defaultModel
	}
	t.Logf("live sample date=%s model=%s; manually review day-type and preference fit", time.Now().UTC().Format("2006-01-02"), model)
	for _, dayType := range []string{"lazy", "focus", "recovery", "social", "errands", "active"} {
		start := time.Now()
		plan, err := OpenAI{APIKey: key, Model: model}.Generate(context.Background(), Input{
			Minutes: 180, DayType: dayType,
			Preferences: Preferences{Energy: "medium", Budget: "low", Place: "home or nearby"},
		})
		latency := time.Since(start)
		if err != nil {
			t.Fatalf("day type %s after %s: %v", dayType, latency.Round(time.Millisecond), err)
		}
		if err := Validate(plan, 180); err != nil {
			t.Fatalf("day type %s returned invalid duration after %s: %v", dayType, latency.Round(time.Millisecond), err)
		}
		t.Logf("day_type=%s latency=%s duration=180m", dayType, latency.Round(time.Millisecond))
		for _, item := range plan {
			t.Logf("  %3d min  %s: %s", item.DurationMinutes, item.Title, item.Description)
		}
	}
}
