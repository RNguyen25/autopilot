package plans

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"autopilot/api/internal/generator"
)

// providerWithDrafts returns only canned structured responses over loopback.
func providerWithDrafts(t *testing.T, drafts []generator.Activity) (generator.OpenAI, *int) {
	t.Helper()
	calls := new(int)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*calls++
		responseDrafts := append([]generator.Activity(nil), drafts...)
		// Each free gap gets its own batch of titles, like a provider following
		// the growing exclusion list. Reusing the same canned names would now
		// correctly trigger the cross-gap duplicate guard.
		if *calls > 1 {
			for i := range responseDrafts {
				responseDrafts[i].Title = fmt.Sprintf("%s gap %d", responseDrafts[i].Title, *calls)
			}
		}
		plan, _ := json.Marshal(map[string]any{"activities": responseDrafts})
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "completed",
			"output": []any{map[string]any{"content": []any{map[string]any{"type": "output_text", "text": string(plan)}}}},
		})
	}))
	t.Cleanup(server.Close)
	return generator.OpenAI{APIKey: "fake-local-test-key", BaseURL: server.URL, Client: server.Client()}, calls
}

func fragmentedRequest(locks int) generateRequest {
	start := 10 * 60
	input := generateRequest{StartTime: formatMinutes(start), EndTime: formatMinutes(start + locks*9 + 8), Mode: "ai", DayType: "focus",
		Preferences: generator.Preferences{MustDos: []generator.MustDo{{Title: "Required activity", DurationMinutes: 1}}},
	}
	for i := 0; i < locks; i++ {
		a := start + i*9 + 8
		input.LockedActivities = append(input.LockedActivities, activity{
			Title: fmt.Sprintf("Locked activity %d", i), Description: "Keep this exact text.", StartTime: formatMinutes(a), EndTime: formatMinutes(a + 1),
		})
	}
	return input
}

func TestFragmentedProviderPlanCannotExceedSavedSessionActivityLimit(t *testing.T) {
	drafts := make([]generator.Activity, 8)
	for i := range drafts {
		drafts[i] = generator.Activity{Title: fmt.Sprintf("Draft %d", i), Description: "A focused activity.", DurationMinutes: 1}
	}
	ai, calls := providerWithDrafts(t, drafts)
	input := fragmentedRequest(20)
	raw, _ := json.Marshal(input)
	rr := post(t, NewHandler(Options{AI: ai}), string(raw))
	message := assertJSONError(t, rr, http.StatusBadGateway)
	if !strings.Contains(message, "64-activity limit") {
		t.Fatalf("unclear overflow error: %q", message)
	}
	// All remaining fixed items count against the budget before more provider
	// work is requested. The endpoint never returns a truncated partial plan.
	if *calls >= 21 || strings.Contains(rr.Body.String(), `"activities"`) {
		t.Fatalf("overflow produced a partial plan or excessive provider calls: %d %s", *calls, rr.Body.String())
	}
}

func TestFragmentedProviderPlanAtSavedSessionLimitPreservesFixedItems(t *testing.T) {
	drafts := make([]generator.Activity, 7)
	for i := range drafts {
		drafts[i] = generator.Activity{Title: fmt.Sprintf("Draft %d", i), Description: "A focused activity.", DurationMinutes: 1}
	}
	ai, _ := providerWithDrafts(t, drafts)
	input := fragmentedRequest(7)
	raw, _ := json.Marshal(input)
	rr := post(t, NewHandler(Options{AI: ai}), string(raw))
	if rr.Code != http.StatusOK {
		t.Fatal(rr.Code, rr.Body.String())
	}
	result := decodePlan(t, rr.Body.Bytes())
	if len(result.Activities) != 64 {
		t.Fatalf("response has %d activities, want64", len(result.Activities))
	}
	assertCoverage(t, result.Activities, input.StartTime, input.EndTime)
	fixed := map[string]activity{}
	for _, item := range input.LockedActivities {
		fixed[item.Title] = item
	}
	required := 0
	for _, item := range result.Activities {
		if original, exists := fixed[item.Title]; exists {
			if original != item {
				t.Fatalf("locked content changed: %+v want %+v", item, original)
			}
			delete(fixed, item.Title)
		}
		if item.Title == "Required activity" {
			required++
			a, _ := parseMinutes(item.StartTime)
			b, _ := parseMinutes(item.EndTime)
			if b-a != 1 {
				t.Fatalf("required duration changed: %+v", item)
			}
		}
	}
	if len(fixed) != 0 || required != 1 {
		t.Fatalf("missing fixed items: %+v required %d", fixed, required)
	}
}

func TestProviderOutputTextBoundsMatchSavedSessionLimits(t *testing.T) {
	for _, tt := range []struct {
		name, title, description string
		status                   int
		message                  string
	}{
		{"maximum unicode title", strings.Repeat("界", 120), "Description.", http.StatusOK, ""},
		{"overlong unicode title", strings.Repeat("界", 121), "Description.", http.StatusBadGateway, "title longer than120"},
		{"maximum unicode description", "Title", strings.Repeat("界", 2000), http.StatusOK, ""},
		{"overlong unicode description", "Title", strings.Repeat("界", 2001), http.StatusBadGateway, "description longer than2000"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			ai, _ := providerWithDrafts(t, []generator.Activity{{Title: tt.title, Description: tt.description, DurationMinutes: 30}})
			h := NewHandler(Options{AI: ai})
			rr := post(t, h, `{"start_time":"10:00","end_time":"10:30","mode":"ai"}`)
			if tt.status != http.StatusOK {
				message := assertJSONError(t, rr, tt.status)
				if !strings.Contains(strings.ReplaceAll(message, " ", ""), strings.ReplaceAll(tt.message, " ", "")) {
					t.Fatalf("unclear bounds error: %q", message)
				}
				return
			}
			if rr.Code != http.StatusOK {
				t.Fatal(rr.Code, rr.Body.String())
			}
			result := decodePlan(t, rr.Body.Bytes())
			if result.Activities[0].Title != tt.title || result.Activities[0].Description != tt.description {
				t.Fatal("valid content was truncated")
			}
			// A valid generated item can be sent back unchanged as a locked item.
			raw, _ := json.Marshal(generateRequest{StartTime: "10:00", EndTime: "10:30", Mode: "demo", LockedActivities: result.Activities})
			locked := post(t, h, string(raw))
			if locked.Code != http.StatusOK {
				t.Fatalf("valid output cannot be locked unchanged: %d %s", locked.Code, locked.Body.String())
			}
		})
	}
}
