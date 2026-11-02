package plans

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"autopilot/api/internal/generator"
)

type generatorCall struct {
	minutes  int
	excluded []string
}

type testGenerator struct {
	calls []generatorCall
	fn    func(context.Context, int, []string) ([]generator.Activity, error)
}

func (g *testGenerator) Generate(ctx context.Context, minutes int, excluded []string) ([]generator.Activity, error) {
	g.calls = append(g.calls, generatorCall{minutes: minutes, excluded: append([]string(nil), excluded...)})
	if g.fn != nil {
		return g.fn(ctx, minutes, excluded)
	}
	for _, title := range []string{"Read", "Stretch", "Breathe", "Reflect", "Reset"} {
		blocked := false
		for _, veto := range excluded {
			if generator.SameTitle(title, veto) {
				blocked = true
				break
			}
		}
		if !blocked {
			return []generator.Activity{{Title: title, Description: "Choose a book", DurationMinutes: minutes}}, nil
		}
	}
	return nil, generator.ErrNoActivities
}

func post(t *testing.T, h http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	return rr
}

func assertJSONError(t *testing.T, rr *httptest.ResponseRecorder, wantStatus int) string {
	t.Helper()
	if rr.Code != wantStatus {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, wantStatus, rr.Body.String())
	}
	mediaType, _, err := mime.ParseMediaType(rr.Header().Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", rr.Header().Get("Content-Type"))
	}
	var body struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("error response is not JSON: %v", err)
	}
	if strings.TrimSpace(body.Error) == "" {
		t.Fatal("error response has an empty error message")
	}
	return body.Error
}

func TestGenerateFillsGapsAndPreservesLockedContentAndExclusions(t *testing.T) {
	local := &testGenerator{}
	h := NewHandler(Options{Local: local})
	body := `{"start_time":"14:00","end_time":"17:00","locked_activities":[{"title":"  Dentist  ","description":" Keep this text. ","start_time":"16:00","end_time":"16:15"},{"title":"My walk","description":"Go outside","start_time":"15:00","end_time":"15:30"}],"excluded_titles":["No screens","Run"]}`
	rr := post(t, h, body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	want := []activity{
		{Title: "Read", Description: "Choose a book", StartTime: "14:00", EndTime: "15:00"},
		{Title: "My walk", Description: "Go outside", StartTime: "15:00", EndTime: "15:30"},
		{Title: "Stretch", Description: "Choose a book", StartTime: "15:30", EndTime: "16:00"},
		{Title: "  Dentist  ", Description: " Keep this text. ", StartTime: "16:00", EndTime: "16:15"},
		{Title: "Breathe", Description: "Choose a book", StartTime: "16:15", EndTime: "17:00"},
	}
	if !reflect.DeepEqual(got.Activities, want) {
		t.Fatalf("activities = %#v, want %#v", got.Activities, want)
	}
	if got.Source != "demo" {
		t.Fatalf("source = %q, want demo", got.Source)
	}
	wantCalls := []generatorCall{
		{minutes: 60, excluded: []string{"No screens", "Run", "My walk", "  Dentist  "}},
		{minutes: 30, excluded: []string{"No screens", "Run", "My walk", "  Dentist  ", "Read"}},
		{minutes: 45, excluded: []string{"No screens", "Run", "My walk", "  Dentist  ", "Read", "Stretch"}},
	}
	if !reflect.DeepEqual(local.calls, wantCalls) {
		t.Fatalf("generator calls = %#v, want %#v", local.calls, wantCalls)
	}
}

func TestRegenerationHistoryAppliesToUnlockedGapsAndPreservesLocks(t *testing.T) {
	local := &testGenerator{fn: func(_ context.Context, minutes int, excluded []string) ([]generator.Activity, error) {
		for _, title := range []string{"Fresh option", "Another fresh option"} {
			if !slices.Contains(excluded, title) {
				return []generator.Activity{{Title: title, Description: "Try this activity.", DurationMinutes: minutes}}, nil
			}
		}
		return nil, generator.ErrNoActivities
	}}
	h := NewHandler(Options{Local: local})
	body := `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"Saved locked activity","description":"Keep this exact text.","start_time":"10:10","end_time":"10:20"}],"excluded_titles":["Hard veto"],"previous_titles":["Old unlocked activity"]}`
	rr := post(t, h, body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Activities) != 3 || got.Activities[1] != (activity{
		Title: "Saved locked activity", Description: "Keep this exact text.", StartTime: "10:10", EndTime: "10:20",
	}) {
		t.Fatalf("locked content was changed or moved: %#v", got.Activities)
	}
	if len(local.calls) != 2 {
		t.Fatalf("generator calls = %d, want two unlocked gaps", len(local.calls))
	}
	wantFirst := []string{"Hard veto", "Saved locked activity", "Old unlocked activity"}
	wantSecond := []string{"Hard veto", "Saved locked activity", "Fresh option", "Old unlocked activity"}
	if !reflect.DeepEqual(local.calls[0].excluded, wantFirst) || !reflect.DeepEqual(local.calls[1].excluded, wantSecond) {
		t.Fatalf("dynamic exclusions = %v, want %v then %v", local.calls, wantFirst, wantSecond)
	}
}

func TestOmittedPreferencesReachGeneratorAsDocumentedDefaults(t *testing.T) {
	g := &contextualGenerator{}
	rr := post(t, NewHandler(Options{AI: g}), `{"start_time":"10:00","end_time":"11:00","mode":"ai"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	if len(g.options) != 1 {
		t.Fatalf("received options = %+v", g.options)
	}
	got := g.options[0]
	if got.DayType != "lazy" || got.Preferences.Energy != "low" || got.Preferences.Budget != "free" || got.Preferences.Place != "anywhere" {
		t.Fatalf("omitted choices were not normalized: %+v", got)
	}
}

func TestGeneratorCannotRepeatTitlesWithinOrAcrossGaps(t *testing.T) {
	provider := &testGenerator{fn: func(_ context.Context, minutes int, excluded []string) ([]generator.Activity, error) {
		if !slices.Contains(excluded, "Unique first") {
			return []generator.Activity{{Title: "Unique first", Description: "First activity.", DurationMinutes: minutes}}, nil
		}
		return []generator.Activity{{Title: "Unique second", Description: "Second activity.", DurationMinutes: minutes}}, nil
	}}
	body := `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"Fixed","description":"Keep fixed.","start_time":"10:10","end_time":"10:20"}]}`
	rr := post(t, NewHandler(Options{AI: provider}), body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body: %s", rr.Code, rr.Body.String())
	}
	if len(provider.calls) != 2 || !slices.Contains(provider.calls[1].excluded, "Unique first") {
		t.Fatalf("earlier generated title not excluded in later gap: %+v", provider.calls)
	}
	bad := &testGenerator{fn: func(_ context.Context, minutes int, _ []string) ([]generator.Activity, error) {
		return []generator.Activity{{Title: "Same title", Description: "First.", DurationMinutes: minutes - 1}, {Title: "Same title!", Description: "Second.", DurationMinutes: 1}}, nil
	}}
	assertJSONError(t, post(t, NewHandler(Options{AI: bad}), `{"start_time":"10:00","end_time":"10:30","mode":"ai"}`), http.StatusBadGateway)
}

func TestThirtyMinuteMinimumStillAllowsOneMinuteGaps(t *testing.T) {
	g := &testGenerator{}
	body := `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"Appointment","description":"Keep the time","start_time":"10:01","end_time":"10:29"}]}`
	rr := post(t, NewHandler(Options{Local: g}), body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
	}
	if len(g.calls) != 2 || g.calls[0].minutes != 1 || g.calls[1].minutes != 1 {
		t.Fatalf("calls = %#v, want two one-minute gap generations", g.calls)
	}
	if rr = post(t, NewHandler(Options{Local: &testGenerator{}}), `{"start_time":"10:00","end_time":"10:01"}`); rr.Code != http.StatusBadRequest {
		t.Fatalf("one-minute overall block status = %d, want 400", rr.Code)
	}
}

func TestDefaultAndExplicitGeneratorModes(t *testing.T) {
	local := &testGenerator{fn: func(_ context.Context, minutes int, _ []string) ([]generator.Activity, error) {
		return []generator.Activity{{Title: "Demo plan", Description: "Local", DurationMinutes: minutes}}, nil
	}}
	ai := &testGenerator{fn: func(_ context.Context, minutes int, _ []string) ([]generator.Activity, error) {
		return []generator.Activity{{Title: "AI plan", Description: "Remote", DurationMinutes: minutes}}, nil
	}}
	h := NewHandler(Options{Local: local, AI: ai})

	for _, tt := range []struct {
		name       string
		body       string
		wantSource string
		wantTitle  string
	}{
		{name: "omitted mode defaults to AI", body: `{"start_time":"10:00","end_time":"10:30"}`, wantSource: "ai", wantTitle: "AI plan"},
		{name: "demo mode always uses local", body: `{"start_time":"10:00","end_time":"10:30","mode":"demo"}`, wantSource: "demo", wantTitle: "Demo plan"},
		{name: "AI mode selects AI", body: `{"start_time":"10:00","end_time":"10:30","mode":"ai"}`, wantSource: "ai", wantTitle: "AI plan"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			rr := post(t, h, tt.body)
			if rr.Code != http.StatusOK {
				t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
			}
			var got generateResponse
			if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if got.Source != tt.wantSource || got.Activities[0].Title != tt.wantTitle {
				t.Fatalf("response = %#v, want source %q/title %q", got, tt.wantSource, tt.wantTitle)
			}
		})
	}
	if len(local.calls) != 1 || len(ai.calls) != 2 {
		t.Fatalf("local/AI calls = %d/%d, want 1/2", len(local.calls), len(ai.calls))
	}
}

func TestExplicitAIModeWithoutConfigurationFailsWithoutFallback(t *testing.T) {
	local := &testGenerator{}
	rr := post(t, NewHandler(Options{Local: local}), `{"start_time":"10:00","end_time":"10:30","mode":"ai"}`)
	message := assertJSONError(t, rr, http.StatusServiceUnavailable)
	if !strings.Contains(message, "AI generation is not configured") {
		t.Fatalf("error = %q, want clear configuration message", message)
	}
	if len(local.calls) != 0 {
		t.Fatalf("local generator called %d times after explicit AI request", len(local.calls))
	}
}

func TestInvalidModeAndRequestLimitsAreRejected(t *testing.T) {
	g := &testGenerator{}
	tooManyLocks := make([]activity, maxLockedItems+1)
	for i := range tooManyLocks {
		tooManyLocks[i] = activity{
			Title:       "Appointment",
			Description: "Fixed",
			StartTime:   formatMinutes(10*60 + i),
			EndTime:     formatMinutes(10*60 + i + 1),
		}
	}
	lockBody, err := json.Marshal(generateRequest{StartTime: "10:00", EndTime: "10:30", LockedActivities: tooManyLocks})
	if err != nil {
		t.Fatal(err)
	}
	tooManyExclusions := make([]string, maxExcluded+1)
	for i := range tooManyExclusions {
		tooManyExclusions[i] = "Excluded"
	}
	exclusionBody, err := json.Marshal(generateRequest{StartTime: "10:00", EndTime: "10:30", ExcludedTitles: tooManyExclusions})
	if err != nil {
		t.Fatal(err)
	}
	tooManyPrevious := make([]string, maxExcluded+1)
	for i := range tooManyPrevious {
		tooManyPrevious[i] = "Previous"
	}
	previousBody, err := json.Marshal(generateRequest{StartTime: "10:00", EndTime: "10:30", PreviousTitles: tooManyPrevious})
	if err != nil {
		t.Fatal(err)
	}
	tests := []struct {
		name string
		body string
	}{
		{name: "unknown mode", body: `{"start_time":"10:00","end_time":"10:30","mode":"fast"}`},
		{name: "too many locks", body: string(lockBody)},
		{name: "too many exclusions", body: string(exclusionBody)},
		{name: "too many previous titles", body: string(previousBody)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assertJSONError(t, post(t, NewHandler(Options{Local: g}), tt.body), http.StatusBadRequest)
		})
	}
	if len(g.calls) != 0 {
		t.Fatalf("generator called %d times for rejected input", len(g.calls))
	}
}

func TestInvalidTimesAndLockedActivitiesAreRejected(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{name: "malformed JSON", body: `{"start_time":`},
		{name: "multiple JSON values", body: `{"start_time":"10:00","end_time":"10:30"} {}`},
		{name: "unknown field", body: `{"start_time":"10:00","end_time":"10:30","extra":true}`},
		{name: "not zero padded", body: `{"start_time":"2:00","end_time":"03:00"}`},
		{name: "invalid hour", body: `{"start_time":"24:00","end_time":"23:59"}`},
		{name: "invalid minute", body: `{"start_time":"10:60","end_time":"11:00"}`},
		{name: "one minute total block", body: `{"start_time":"10:00","end_time":"10:01"}`},
		{name: "short block", body: `{"start_time":"10:00","end_time":"10:29"}`},
		{name: "overlong block", body: `{"start_time":"00:00","end_time":"08:01"}`},
		{name: "overlap", body: `{"start_time":"10:00","end_time":"12:00","locked_activities":[{"title":"A","description":"a","start_time":"10:30","end_time":"11:30"},{"title":"B","description":"b","start_time":"11:00","end_time":"11:45"}]}`},
		{name: "lock outside block", body: `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"A","description":"a","start_time":"09:00","end_time":"09:30"}]}`},
		{name: "blank locked title", body: `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":" ","description":"a","start_time":"10:00","end_time":"10:01"}]}`},
		{name: "blank locked description", body: `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"A","description":" ","start_time":"10:00","end_time":"10:01"}]}`},
	}
	g := &testGenerator{}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assertJSONError(t, post(t, NewHandler(Options{Local: g}), tt.body), http.StatusBadRequest)
		})
	}
	if len(g.calls) != 0 {
		t.Fatalf("generator called %d times for invalid input", len(g.calls))
	}
}

func TestContentTypeBodySizeAndRoutes(t *testing.T) {
	g := &testGenerator{}
	h := NewHandler(Options{Local: g})

	t.Run("wrong content type", func(t *testing.T) {
		r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(`{"start_time":"10:00","end_time":"10:30"}`))
		r.Header.Set("Content-Type", "text/plain")
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, r)
		assertJSONError(t, rr, http.StatusUnsupportedMediaType)
	})
	t.Run("body over 16 KiB", func(t *testing.T) {
		body := strings.Repeat(" ", maxRequestBytes+1) + `{"start_time":"10:00","end_time":"10:30"}`
		assertJSONError(t, post(t, h, body), http.StatusRequestEntityTooLarge)
	})
	t.Run("wrong method", func(t *testing.T) {
		r := httptest.NewRequest(http.MethodGet, "/plans/generate", nil)
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, r)
		assertJSONError(t, rr, http.StatusMethodNotAllowed)
		if got := rr.Header().Get("Allow"); got != "POST, OPTIONS" {
			t.Fatalf("Allow = %q, want POST, OPTIONS", got)
		}
	})
	t.Run("unknown route", func(t *testing.T) {
		r := httptest.NewRequest(http.MethodGet, "/missing", nil)
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, r)
		assertJSONError(t, rr, http.StatusNotFound)
	})
	if len(g.calls) != 0 {
		t.Fatalf("generator called %d times for malformed HTTP requests", len(g.calls))
	}
}

func TestHealthAndCORS(t *testing.T) {
	h := NewHandler(Options{AllowedOrigins: []string{"https://app.example", "https://second.example"}})
	r := httptest.NewRequest(http.MethodGet, "/health", nil)
	r.Header.Set("Origin", "https://app.example")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	if rr.Code != http.StatusOK {
		t.Fatalf("health status = %d, want 200", rr.Code)
	}
	if got := rr.Header().Get("Access-Control-Allow-Origin"); got != "https://app.example" {
		t.Fatalf("health CORS origin = %q", got)
	}
	var health healthResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &health); err != nil {
		t.Fatal(err)
	}
	if health != (healthResponse{Status: "ok", Source: "demo", AIAvailable: false}) {
		t.Fatalf("health = %#v", health)
	}

	aiHandler := NewHandler(Options{AI: &testGenerator{}})
	r = httptest.NewRequest(http.MethodGet, "/health", nil)
	rr = httptest.NewRecorder()
	aiHandler.ServeHTTP(rr, r)
	if err := json.Unmarshal(rr.Body.Bytes(), &health); err != nil {
		t.Fatal(err)
	}
	if health != (healthResponse{Status: "ok", Source: "ai", AIAvailable: true}) {
		t.Fatalf("AI health = %#v", health)
	}

	r = httptest.NewRequest(http.MethodGet, "/health", nil)
	r.Header.Set("Origin", "https://untrusted.example")
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	assertJSONError(t, rr, http.StatusForbidden)
}

func TestCORSPreflightChecksRequestedMethod(t *testing.T) {
	h := NewHandler(Options{AllowedOrigins: []string{"https://app.example"}})
	r := httptest.NewRequest(http.MethodOptions, "/plans/generate", nil)
	r.Header.Set("Origin", "https://app.example")
	r.Header.Set("Access-Control-Request-Method", http.MethodPost)
	r.Header.Set("Access-Control-Request-Headers", "Content-Type")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204; body: %s", rr.Code, rr.Body.String())
	}
	if rr.Header().Get("Access-Control-Allow-Origin") != "https://app.example" || rr.Header().Get("Access-Control-Allow-Methods") != "POST, OPTIONS" || !strings.Contains(strings.ToLower(rr.Header().Get("Access-Control-Allow-Headers")), "content-type") {
		t.Fatalf("unexpected preflight headers: %#v", rr.Header())
	}

	r = httptest.NewRequest(http.MethodOptions, "/plans/generate", nil)
	r.Header.Set("Access-Control-Request-Method", http.MethodGet)
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	assertJSONError(t, rr, http.StatusMethodNotAllowed)
}

func TestProviderErrorsAndGeneratedPlansAreValidated(t *testing.T) {
	t.Run("provider message is preserved", func(t *testing.T) {
		provider := &testGenerator{fn: func(context.Context, int, []string) ([]generator.Activity, error) {
			return nil, errors.New("provider unavailable: billing issue")
		}}
		message := assertJSONError(t, post(t, NewHandler(Options{AI: provider}), `{"start_time":"10:00","end_time":"10:30"}`), http.StatusBadGateway)
		if !strings.Contains(message, "provider unavailable: billing issue") {
			t.Fatalf("provider message = %q", message)
		}
	})
	t.Run("incomplete generated plan is rejected", func(t *testing.T) {
		bad := &testGenerator{fn: func(context.Context, int, []string) ([]generator.Activity, error) {
			return []generator.Activity{{Title: "Short", Description: "Not enough", DurationMinutes: 29}}, nil
		}}
		assertJSONError(t, post(t, NewHandler(Options{Local: bad}), `{"start_time":"10:00","end_time":"10:30"}`), http.StatusBadGateway)
	})
	t.Run("deadline maps to gateway timeout", func(t *testing.T) {
		timedOut := &testGenerator{fn: func(ctx context.Context, _ int, _ []string) ([]generator.Activity, error) {
			<-ctx.Done()
			return nil, ctx.Err()
		}}
		h := newHandler(Options{Local: timedOut}, 10*time.Millisecond)
		assertJSONError(t, post(t, h, `{"start_time":"10:00","end_time":"10:30"}`), http.StatusGatewayTimeout)
	})
	t.Run("provider returns a valid plan after deadline", func(t *testing.T) {
		late := &testGenerator{fn: func(_ context.Context, minutes int, _ []string) ([]generator.Activity, error) {
			time.Sleep(20 * time.Millisecond)
			return []generator.Activity{{Title: "Late result", Description: "Arrived too late", DurationMinutes: minutes}}, nil
		}}
		h := newHandler(Options{Local: late}, 5*time.Millisecond)
		assertJSONError(t, post(t, h, `{"start_time":"10:00","end_time":"10:30"}`), http.StatusGatewayTimeout)
	})
}

func TestGenerationTimeoutCoversAllGaps(t *testing.T) {
	calls := 0
	g := &testGenerator{fn: func(ctx context.Context, minutes int, _ []string) ([]generator.Activity, error) {
		calls++
		if calls == 1 {
			time.Sleep(20 * time.Millisecond)
			return []generator.Activity{{Title: "Gap", Description: "First gap", DurationMinutes: minutes}}, nil
		}
		<-ctx.Done()
		return nil, ctx.Err()
	}}
	h := newHandler(Options{Local: g}, 30*time.Millisecond)
	body := `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"Appointment","description":"Fixed","start_time":"10:10","end_time":"10:20"}]}`
	assertJSONError(t, post(t, h, body), http.StatusGatewayTimeout)
	if len(g.calls) != 2 {
		t.Fatalf("generator calls = %d, want two gaps under one shared deadline", len(g.calls))
	}
}

func TestHandlerUsesOpenAIForAIModeAndKeepsDemoLocal(t *testing.T) {
	var requests int
	var prompt string
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.Method != http.MethodPost || r.URL.Path != "/responses" {
			t.Errorf("OpenAI request = %s %s, want POST /responses", r.Method, r.URL.Path)
		}
		if got := r.Header.Get("Authorization"); got != "Bearer integration-test-key" {
			t.Errorf("Authorization = %q", got)
		}
		payload, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read OpenAI request: %v", err)
			return
		}
		var request struct {
			Input string `json:"input"`
			Text  struct {
				Format struct {
					Type   string `json:"type"`
					Strict bool   `json:"strict"`
				} `json:"format"`
			} `json:"text"`
		}
		if err := json.Unmarshal(payload, &request); err != nil {
			t.Errorf("decode OpenAI request: %v", err)
			return
		}
		prompt = request.Input
		if request.Text.Format.Type != "json_schema" || !request.Text.Format.Strict {
			t.Errorf("request does not ask for strict structured output: %s", payload)
		}

		plan, _ := json.Marshal(map[string]any{"activities": []generator.Activity{
			{Title: "  Read a little  ", Description: " Choose something calming. ", DurationMinutes: 10},
			{Title: "Step outside", Description: "Take a walk.", DurationMinutes: 30},
			{Title: "Warm shower", Description: "Let the day slow down.", DurationMinutes: 20},
		}})
		response, _ := json.Marshal(map[string]any{
			"status": "completed",
			"output": []any{map[string]any{"type": "message", "content": []any{
				map[string]any{"type": "output_text", "text": string(plan)},
			}}},
		})
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(response)
	}))
	defer mock.Close()

	local := &testGenerator{}
	ai := generator.OpenAI{APIKey: "integration-test-key", BaseURL: mock.URL, Client: mock.Client()}
	h := NewHandler(Options{Local: local, AI: ai})
	rr := post(t, h, `{"start_time":"10:00","end_time":"11:00","excluded_titles":["Step outside"],"previous_titles":["A prior activity"],"mode":"ai"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("AI request status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode AI response: %v", err)
	}
	want := []activity{
		{Title: "Read a little", Description: "Choose something calming.", StartTime: "10:00", EndTime: "10:20"},
		{Title: "Warm shower", Description: "Let the day slow down.", StartTime: "10:20", EndTime: "11:00"},
	}
	if got.Source != "ai" || !reflect.DeepEqual(got.Activities, want) {
		t.Fatalf("AI response = %#v, want source ai and activities %#v", got, want)
	}
	if !strings.Contains(prompt, "exactly 60 minutes") || !strings.Contains(prompt, `"Step outside"`) || !strings.Contains(prompt, `"A prior activity"`) {
		t.Fatalf("OpenAI prompt omitted block or temporary exclusions: %q", prompt)
	}

	rr = post(t, h, `{"start_time":"10:00","end_time":"11:00","mode":"demo"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("demo request status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode demo response: %v", err)
	}
	if got.Source != "demo" || len(local.calls) != 1 || requests != 1 {
		t.Fatalf("demo response/source or provider calls = %q/%d/%d, want demo/1/1", got.Source, len(local.calls), requests)
	}
}
