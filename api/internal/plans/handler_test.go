package plans

import (
	"context"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/RNguyen25/autopilot/api/internal/generator"
)

type fakeGenerator struct {
	activities []generator.Activity
	err        error
	calls      int
	duration   int
}

func (f *fakeGenerator) Generate(_ context.Context, durationMinutes int) ([]generator.Activity, error) {
	f.calls++
	f.duration = durationMinutes
	return f.activities, f.err
}

type responseActivity struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
}

func post(t *testing.T, handler http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	handler.ServeHTTP(rr, r)
	return rr
}

func assertJSONError(t *testing.T, rr *httptest.ResponseRecorder, wantStatus int) {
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
}

func TestGeneratePlanDerivesContiguousTimes(t *testing.T) {
	g := &fakeGenerator{activities: []generator.Activity{
		{Title: "Read", Description: "Choose a book", DurationMinutes: 60},
		{Title: "Walk", Description: "Take a short walk", DurationMinutes: 120},
	}}
	h := NewHandler(g, nil)

	rr := post(t, h, `{"start_time":"14:00","end_time":"17:00"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
	}
	if g.calls != 1 || g.duration != 180 {
		t.Fatalf("generator calls/duration = %d/%d, want 1/180", g.calls, g.duration)
	}
	mediaType, _, err := mime.ParseMediaType(rr.Header().Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", rr.Header().Get("Content-Type"))
	}
	var got struct {
		Activities []responseActivity `json:"activities"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	want := []responseActivity{
		{Title: "Read", Description: "Choose a book", StartTime: "14:00", EndTime: "15:00"},
		{Title: "Walk", Description: "Take a short walk", StartTime: "15:00", EndTime: "17:00"},
	}
	if !reflect.DeepEqual(got.Activities, want) {
		t.Fatalf("activities = %#v, want %#v", got.Activities, want)
	}
}

func TestGeneratePlanAcceptsOneMinuteBlock(t *testing.T) {
	g := &fakeGenerator{activities: []generator.Activity{
		{Title: "Pause", Description: "Take a breath", DurationMinutes: 1},
	}}
	rr := post(t, NewHandler(g, nil), `{"start_time":"23:58","end_time":"23:59"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
	}
	if g.duration != 1 {
		t.Fatalf("generator duration = %d, want 1", g.duration)
	}
	var got struct {
		Activities []responseActivity `json:"activities"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	want := []responseActivity{{Title: "Pause", Description: "Take a breath", StartTime: "23:58", EndTime: "23:59"}}
	if !reflect.DeepEqual(got.Activities, want) {
		t.Fatalf("activities = %#v, want %#v", got.Activities, want)
	}
}

func TestGeneratePlanRejectsInvalidRequestsBeforeCallingGenerator(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{name: "malformed JSON", body: `{"start_time":`},
		{name: "multiple JSON values", body: `{"start_time":"14:00","end_time":"15:00"} {}`},
		{name: "unknown field", body: `{"start_time":"14:00","end_time":"15:00","mode":"Lazy"}`},
		{name: "missing time", body: `{"start_time":"14:00"}`},
		{name: "not zero padded", body: `{"start_time":"2:00","end_time":"03:00"}`},
		{name: "invalid hour", body: `{"start_time":"24:00","end_time":"23:59"}`},
		{name: "invalid minute", body: `{"start_time":"14:60","end_time":"15:00"}`},
		{name: "seconds are not accepted", body: `{"start_time":"14:00:00","end_time":"15:00"}`},
		{name: "equal times", body: `{"start_time":"14:00","end_time":"14:00"}`},
		{name: "reversed times", body: `{"start_time":"15:00","end_time":"14:00"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			g := &fakeGenerator{activities: []generator.Activity{{Title: "Unused", DurationMinutes: 60}}}
			rr := post(t, NewHandler(g, nil), tt.body)
			assertJSONError(t, rr, http.StatusBadRequest)
			if g.calls != 0 {
				t.Fatalf("generator called %d times for invalid input", g.calls)
			}
		})
	}
}

func TestGeneratePlanRejectsWrongMediaTypeAndOversizedBody(t *testing.T) {
	t.Run("wrong media type", func(t *testing.T) {
		g := &fakeGenerator{}
		r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(`{"start_time":"14:00","end_time":"15:00"}`))
		r.Header.Set("Content-Type", "text/plain")
		rr := httptest.NewRecorder()
		NewHandler(g, nil).ServeHTTP(rr, r)
		assertJSONError(t, rr, http.StatusUnsupportedMediaType)
		if g.calls != 0 {
			t.Fatalf("generator called %d times for wrong media type", g.calls)
		}
	})

	t.Run("body over 4096 bytes", func(t *testing.T) {
		g := &fakeGenerator{}
		body := strings.Repeat(" ", 4097) + `{"start_time":"14:00","end_time":"15:00"}`
		rr := post(t, NewHandler(g, nil), body)
		assertJSONError(t, rr, http.StatusRequestEntityTooLarge)
		if g.calls != 0 {
			t.Fatalf("generator called %d times for oversized body", g.calls)
		}
	})
}

func TestGeneratePlanRejectsUnsupportedMethod(t *testing.T) {
	g := &fakeGenerator{}
	r := httptest.NewRequest(http.MethodGet, "/plans/generate", nil)
	rr := httptest.NewRecorder()
	NewHandler(g, nil).ServeHTTP(rr, r)
	assertJSONError(t, rr, http.StatusMethodNotAllowed)
	if g.calls != 0 {
		t.Fatalf("generator called %d times for unsupported method", g.calls)
	}
}

func TestGeneratePlanRejectsInvalidGeneratedSchedules(t *testing.T) {
	tests := []struct {
		name       string
		activities []generator.Activity
	}{
		{name: "gap from underfilled duration", activities: []generator.Activity{{Title: "Short", DurationMinutes: 59}}},
		{name: "overfilled duration", activities: []generator.Activity{{Title: "Long", DurationMinutes: 61}}},
		{name: "negative duration", activities: []generator.Activity{{Title: "Invalid", DurationMinutes: -1}}},
		{name: "zero duration", activities: []generator.Activity{{Title: "Invalid", DurationMinutes: 0}}},
		{name: "empty schedule", activities: []generator.Activity{}},
		{name: "blank title", activities: []generator.Activity{{Title: "  ", Description: "No title", DurationMinutes: 60}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			g := &fakeGenerator{activities: tt.activities}
			rr := post(t, NewHandler(g, nil), `{"start_time":"14:00","end_time":"15:00"}`)
			assertJSONError(t, rr, http.StatusBadGateway)
			if g.calls != 1 || g.duration != 60 {
				t.Fatalf("generator calls/duration = %d/%d, want 1/60", g.calls, g.duration)
			}
		})
	}
}

func TestGeneratePlanMapsGeneratorErrors(t *testing.T) {
	tests := []struct {
		name         string
		generatorErr error
		wantStatus   int
	}{
		{name: "provider failure", generatorErr: errors.New("provider unavailable"), wantStatus: http.StatusBadGateway},
		{name: "generation timeout", generatorErr: context.DeadlineExceeded, wantStatus: http.StatusGatewayTimeout},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			g := &fakeGenerator{err: tt.generatorErr}
			rr := post(t, NewHandler(g, nil), `{"start_time":"14:00","end_time":"15:00"}`)
			assertJSONError(t, rr, tt.wantStatus)
			if g.calls != 1 || g.duration != 60 {
				t.Fatalf("generator calls/duration = %d/%d, want 1/60", g.calls, g.duration)
			}
		})
	}
}

func TestCORSAllowsConfiguredOrigin(t *testing.T) {
	g := &fakeGenerator{activities: []generator.Activity{{Title: "Read", DurationMinutes: 60}}}
	r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(`{"start_time":"14:00","end_time":"15:00"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Origin", "https://demo.example")
	rr := httptest.NewRecorder()
	NewHandler(g, []string{"https://demo.example"}).ServeHTTP(rr, r)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusOK, rr.Body.String())
	}
	if got := rr.Header().Get("Access-Control-Allow-Origin"); got != "https://demo.example" {
		t.Fatalf("Access-Control-Allow-Origin = %q", got)
	}
}

func TestCORSRejectsUnconfiguredOrigin(t *testing.T) {
	g := &fakeGenerator{activities: []generator.Activity{{Title: "Unused", DurationMinutes: 60}}}
	r := httptest.NewRequest(http.MethodPost, "/plans/generate", strings.NewReader(`{"start_time":"14:00","end_time":"15:00"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Origin", "https://untrusted.example")
	rr := httptest.NewRecorder()
	NewHandler(g, []string{"https://demo.example"}).ServeHTTP(rr, r)
	assertJSONError(t, rr, http.StatusForbidden)
	if g.calls != 0 {
		t.Fatalf("generator called %d times for denied origin", g.calls)
	}
}

func TestCORSPreflightDoesNotCallGenerator(t *testing.T) {
	g := &fakeGenerator{}
	r := httptest.NewRequest(http.MethodOptions, "/plans/generate", nil)
	r.Header.Set("Origin", "https://demo.example")
	r.Header.Set("Access-Control-Request-Method", http.MethodPost)
	r.Header.Set("Access-Control-Request-Headers", "Content-Type")
	rr := httptest.NewRecorder()
	NewHandler(g, []string{"https://demo.example"}).ServeHTTP(rr, r)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want %d; body: %s", rr.Code, http.StatusNoContent, rr.Body.String())
	}
	if got := rr.Header().Get("Access-Control-Allow-Origin"); got != "https://demo.example" {
		t.Fatalf("Access-Control-Allow-Origin = %q", got)
	}
	if got := rr.Header().Get("Access-Control-Allow-Methods"); !strings.Contains(got, http.MethodPost) {
		t.Fatalf("Access-Control-Allow-Methods = %q, want POST", got)
	}
	if got := strings.ToLower(rr.Header().Get("Access-Control-Allow-Headers")); !strings.Contains(got, "content-type") {
		t.Fatalf("Access-Control-Allow-Headers = %q, want Content-Type", got)
	}
	if g.calls != 0 {
		t.Fatalf("generator called %d times for preflight", g.calls)
	}
}
