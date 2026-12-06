package plans

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"

	"autopilot/api/internal/generator"
)

func decodePlan(t *testing.T, body []byte) generateResponse {
	t.Helper()
	var result generateResponse
	if err := json.Unmarshal(body, &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func assertCoverage(t *testing.T, plan []activity, start, end string) {
	t.Helper()
	cursor := start
	for _, item := range plan {
		a, errA := parseMinutes(item.StartTime)
		b, errB := parseMinutes(item.EndTime)
		if item.StartTime != cursor || errA != nil || errB != nil || b <= a {
			t.Fatalf("non-contiguous plan: %+v", plan)
		}
		cursor = item.EndTime
	}
	if cursor != end {
		t.Fatalf("plan ended at %s, want %s: %+v", cursor, end, plan)
	}
}

func TestMustDosReserveExactDurationsAndCountMatchingLocksOnce(t *testing.T) {
	g := &testGenerator{}
	h := NewHandler(Options{Local: g})
	input := generateRequest{
		StartTime: "09:00", EndTime: "11:00", Mode: "demo", DayType: "focus",
		LockedActivities: []activity{{"Call the office", "Keep this exact text.", "09:20", "09:35"}},
		Preferences:      generator.Preferences{Energy: "medium", Budget: "free", Place: "home", MustDos: []generator.MustDo{{Title: "  Finish the draft  ", DurationMinutes: 37}, {Title: "Call the office", DurationMinutes: 15}}},
		ExcludedTitles:   []string{"Hard veto"}, PreviousTitles: []string{"Old activity"},
	}
	raw, _ := json.Marshal(input)
	rr := post(t, h, string(raw))
	if rr.Code != http.StatusOK {
		t.Fatal(rr.Code, rr.Body.String())
	}
	result := decodePlan(t, rr.Body.Bytes())
	assertCoverage(t, result.Activities, "09:00", "11:00")
	counts := map[string]int{}
	for _, item := range result.Activities {
		counts[item.Title]++
		if item.Title == "  Finish the draft  " && (item.StartTime != "09:59" || item.EndTime != "10:36") {
			t.Fatalf("must-do duration or title changed: %+v", item)
		}
		if item.Title == "Call the office" && item != input.LockedActivities[0] {
			t.Fatalf("lock changed: %+v", item)
		}
	}
	if counts["  Finish the draft  "] != 1 || counts["Call the office"] != 1 {
		t.Fatalf("must-dos missing or duplicated: %+v", result)
	}
	if len(g.calls) != 3 || g.calls[0].minutes != 20 || g.calls[1].minutes != 24 || g.calls[2].minutes != 24 {
		t.Fatalf("must-dos were not reserved before filling: %+v", g.calls)
	}
	for _, call := range g.calls {
		for _, title := range []string{"Hard veto", "Old activity", "  Finish the draft  ", "Call the office"} {
			found := false
			for _, excluded := range call.excluded {
				if excluded == title {
					found = true
				}
			}
			if !found {
				t.Fatalf("free gap missing exclusion %q: %+v", title, call)
			}
		}
	}
}

func TestMustDoAssignmentBacktracksAcrossFragmentedGaps(t *testing.T) {
	// Greedily putting the 20-minute item in the first 30-minute gap prevents
	// the 30-minute item fitting, though swapping the assignments is feasible.
	g := &testGenerator{}
	input := generateRequest{StartTime: "10:00", EndTime: "11:00", Mode: "demo",
		LockedActivities: []activity{{"Appointment", "Fixed", "10:30", "10:40"}},
		Preferences:      generator.Preferences{MustDos: []generator.MustDo{{Title: "Small task", DurationMinutes: 20}, {Title: "Large task", DurationMinutes: 30}}},
	}
	raw, _ := json.Marshal(input)
	rr := post(t, NewHandler(Options{Local: g}), string(raw))
	if rr.Code != http.StatusOK {
		t.Fatal(rr.Code, rr.Body.String())
	}
	result := decodePlan(t, rr.Body.Bytes())
	assertCoverage(t, result.Activities, "10:00", "11:00")
	if result.Activities[0].Title != "Large task" || result.Activities[2].Title != "Small task" || len(g.calls) != 0 {
		t.Fatalf("bad reservation: %+v calls %+v", result, g.calls)
	}
}

func TestImpossibleOrConflictingMustDosFailBeforeProvider(t *testing.T) {
	for _, tt := range []struct{ name, body string }{
		{"too long", `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"Big task","duration_minutes":31}]}}`},
		{"fragmented", `{"start_time":"10:00","end_time":"11:00","locked_activities":[{"title":"Fixed","description":"Keep","start_time":"10:20","end_time":"10:40"}],"preferences":{"must_dos":[{"title":"Task","duration_minutes":30}]}}`},
		{"veto", `{"start_time":"10:00","end_time":"10:30","excluded_titles":["TASK!"],"preferences":{"must_dos":[{"title":"Task","duration_minutes":10}]}}`},
		{"locked duration mismatch", `{"start_time":"10:00","end_time":"11:00","locked_activities":[{"title":"Task","description":"Keep","start_time":"10:00","end_time":"10:20"}],"preferences":{"must_dos":[{"title":"Task","duration_minutes":15}]}}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			g := &testGenerator{}
			assertJSONError(t, post(t, NewHandler(Options{AI: g, Local: g}), tt.body), http.StatusUnprocessableEntity)
			if len(g.calls) != 0 {
				t.Fatal("provider called for impossible input")
			}
		})
	}
}

func TestNormalizedLockedMustDoMatchKeepsLockedTitleAndExactDuration(t *testing.T) {
	g := &testGenerator{}
	input := generateRequest{
		StartTime: "10:00", EndTime: "11:00", Mode: "demo",
		LockedActivities: []activity{{Title: "  Finish the draft!  ", Description: "Preserve the saved text.", StartTime: "10:00", EndTime: "10:15"}},
		Preferences:      generator.Preferences{MustDos: []generator.MustDo{{Title: "Finish the draft", DurationMinutes: 15}}},
	}
	raw, _ := json.Marshal(input)
	rr := post(t, NewHandler(Options{Local: g}), string(raw))
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body: %s", rr.Code, rr.Body.String())
	}
	result := decodePlan(t, rr.Body.Bytes())
	assertCoverage(t, result.Activities, "10:00", "11:00")
	count := 0
	for _, item := range result.Activities {
		if generator.SameTitle(item.Title, "Finish the draft") {
			count++
			if item.Title != "  Finish the draft!  " || item.Description != "Preserve the saved text." || item.StartTime != "10:00" || item.EndTime != "10:15" {
				t.Fatalf("matching lock did not win title/text/time: %+v", item)
			}
		}
	}
	if count != 1 || len(g.calls) != 1 || !slices.Contains(g.calls[0].excluded, "Finish the draft") {
		t.Fatalf("normalized must-do lock duplicated or was not vetoed for generation: count=%d calls=%+v", count, g.calls)
	}
}

type contextualGenerator struct {
	testGenerator
	options []generator.PlanOptions
}

func (g *contextualGenerator) GenerateWithOptions(ctx context.Context, minutes int, excluded []string, options generator.PlanOptions) ([]generator.Activity, error) {
	g.options = append(g.options, options)
	return g.Generate(ctx, minutes, excluded)
}

func TestRequestDayTypePreferencesAndPersonalizationReachGenerator(t *testing.T) {
	for _, day := range []string{"", "lazy", "focus", "recovery", "social", "errands", "active"} {
		t.Run(day, func(t *testing.T) {
			g := &contextualGenerator{}
			input := generateRequest{StartTime: "10:00", EndTime: "11:00", DayType: day, Mode: "ai",
				Preferences:     generator.Preferences{Energy: "low", Budget: "free", Place: "home", MustDos: []generator.MustDo{{Title: "Required", DurationMinutes: 13}}},
				Personalization: generator.Personalization{FavoriteTitles: []string{"Quiet reading"}, AvoidedTitles: []string{"Long walks"}},
			}
			raw, _ := json.Marshal(input)
			rr := post(t, NewHandler(Options{AI: g}), string(raw))
			if rr.Code != http.StatusOK {
				t.Fatal(rr.Code, rr.Body.String())
			}
			result := decodePlan(t, rr.Body.Bytes())
			assertCoverage(t, result.Activities, "10:00", "11:00")
			if day == "" {
				day = "lazy"
			}
			want := generator.PlanOptions{DayType: day, Preferences: input.Preferences, Personalization: input.Personalization}
			if !reflect.DeepEqual(g.options, []generator.PlanOptions{want, want}) || len(g.calls) != 2 || g.calls[0].minutes != 24 || g.calls[1].minutes != 23 || result.Source != "ai" {
				t.Fatalf("bad generator mapping: %+v %+v %+v", g.options, g.calls, result)
			}
		})
	}
}

func TestChoiceValidationRejectsInputBeforeProvider(t *testing.T) {
	base := generateRequest{StartTime: "10:00", EndTime: "11:00", Mode: "ai"}
	cases := []struct {
		name   string
		mutate func(*generateRequest)
	}{
		{"day type", func(r *generateRequest) { r.DayType = "vacation" }},
		{"energy", func(r *generateRequest) { r.Preferences.Energy = "unlimited" }},
		{"budget", func(r *generateRequest) { r.Preferences.Budget = "unlimited" }},
		{"place", func(r *generateRequest) { r.Preferences.Place = "mars" }},
		{"five mustdos", func(r *generateRequest) { r.Preferences.MustDos = make([]generator.MustDo, 5) }},
		{"empty mustdo", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: " ", DurationMinutes: 15}}
		}},
		{"zero duration", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: "Task", DurationMinutes: 0}}
		}},
		{"negative duration", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: "Task", DurationMinutes: -2}}
		}},
		{"overlong duration", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: "Task", DurationMinutes: 481}}
		}},
		{"overlong title", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: strings.Repeat("a", 121), DurationMinutes: 15}}
		}},
		{"duplicate title", func(r *generateRequest) {
			r.Preferences.MustDos = []generator.MustDo{{Title: "Task", DurationMinutes: 15}, {Title: "TASK!", DurationMinutes: 15}}
		}},
		{"too many favorites", func(r *generateRequest) { r.Personalization.FavoriteTitles = make([]string, 21) }},
		{"too many avoided titles", func(r *generateRequest) { r.Personalization.AvoidedTitles = make([]string, 21) }},
		{"long favorite", func(r *generateRequest) { r.Personalization.FavoriteTitles = []string{strings.Repeat("a", 121)} }},
		{"blank avoided", func(r *generateRequest) { r.Personalization.AvoidedTitles = []string{" "} }},
		{"too many notes", func(r *generateRequest) { r.Personalization.Notes = make([]string, 7) }},
		{"long note", func(r *generateRequest) { r.Personalization.Notes = []string{strings.Repeat("a", 241)} }},
		{"long veto", func(r *generateRequest) { r.ExcludedTitles = []string{strings.Repeat("a", 121)} }},
		{"long history", func(r *generateRequest) { r.PreviousTitles = []string{strings.Repeat("a", 121)} }},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			input := base
			tt.mutate(&input)
			raw, _ := json.Marshal(input)
			g := &testGenerator{}
			assertJSONError(t, post(t, NewHandler(Options{AI: g}), string(raw)), http.StatusBadRequest)
			if len(g.calls) != 0 {
				t.Fatal("provider called for invalid preferences")
			}
		})
	}
}

func TestGenerationPreflightAllowsAuthorizationForOptionalGuestTokens(t *testing.T) {
	r := httptestRequestForPreflight()
	rr := httptest.NewRecorder()
	NewHandler(Options{AllowedOrigins: []string{"http://localhost:3000"}}).ServeHTTP(rr, r)
	if rr.Code != http.StatusNoContent || !strings.Contains(rr.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
		t.Fatalf("%d %+v", rr.Code, rr.Header())
	}
}
func httptestRequestForPreflight() *http.Request {
	r := httptest.NewRequest(http.MethodOptions, "/plans/generate", nil)
	r.Header.Set("Origin", "http://localhost:3000")
	r.Header.Set("Access-Control-Request-Method", "POST")
	r.Header.Set("Access-Control-Request-Headers", "Content-Type, Authorization")
	return r
}

func TestExplicitCustomizedAIErrorNeverFallsBackToDemo(t *testing.T) {
	local := &testGenerator{}
	ai := &testGenerator{fn: func(context.Context, int, []string) ([]generator.Activity, error) {
		return nil, errors.New("OpenAI quota is used up; check the account's billing")
	}}
	rr := post(t, NewHandler(Options{Local: local, AI: ai}), `{"start_time":"10:00","end_time":"11:00","mode":"ai","day_type":"active","preferences":{"energy":"low","budget":"free","place":"home","must_dos":[{"title":"Required","duration_minutes":15}]}}`)
	message := assertJSONError(t, rr, http.StatusBadGateway)
	if !strings.Contains(message, "quota is used up") || len(local.calls) != 0 || len(ai.calls) != 1 || ai.calls[0].minutes != 23 {
		t.Fatalf("unexpected provider behavior: %q local %+v AI %+v", message, local.calls, ai.calls)
	}
}

func TestMustDoSchedulingFillsEveryMinuteAcrossAllValidBlockLengths(t *testing.T) {
	for minutes := 30; minutes <= 480; minutes++ {
		start := 8 * 60
		input := generateRequest{StartTime: formatMinutes(start), EndTime: formatMinutes(start + minutes), Mode: "demo", DayType: "active",
			Preferences:      generator.Preferences{Energy: "low", Budget: "free", Place: "home", MustDos: []generator.MustDo{{Title: "Exact required title", DurationMinutes: 7}}},
			LockedActivities: []activity{{"Locked item", "Preserve this description", formatMinutes(start + 11), formatMinutes(start + 19)}},
		}
		raw, _ := json.Marshal(input)
		rr := post(t, NewHandler(Options{}), string(raw))
		if rr.Code != http.StatusOK {
			t.Fatalf("%d minutes: %d %s", minutes, rr.Code, rr.Body.String())
		}
		result := decodePlan(t, rr.Body.Bytes())
		assertCoverage(t, result.Activities, input.StartTime, input.EndTime)
		requiredCount, lockCount := 0, 0
		for _, item := range result.Activities {
			if item.Title == "Exact required title" {
				requiredCount++
				a, _ := parseMinutes(item.StartTime)
				b, _ := parseMinutes(item.EndTime)
				if b-a != 7 {
					t.Fatalf("required duration changed: %+v", item)
				}
			}
			if item.Title == "Locked item" {
				lockCount++
				if item != input.LockedActivities[0] {
					t.Fatalf("lock changed: %+v", item)
				}
			}
		}
		if requiredCount != 1 || lockCount != 1 {
			t.Fatalf("required/locked counts: %d/%d", requiredCount, lockCount)
		}
	}
}
