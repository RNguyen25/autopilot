package plans

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"autopilot/api/internal/generator"
)

func TestDayTypesAndPreferencesReachGenerator(t *testing.T) {
	tests := []struct {
		dayType string
		energy  string
		budget  string
		place   string
	}{
		{dayType: "lazy", energy: "low", budget: "free", place: "anywhere"},
		{dayType: "focus", energy: "medium", budget: "low", place: "home"},
		{dayType: "recovery", energy: "high", budget: "flexible", place: "outside"},
		{dayType: "social", energy: "low", budget: "flexible", place: "home"},
		{dayType: "errands", energy: "medium", budget: "free", place: "outside"},
		{dayType: "active", energy: "high", budget: "low", place: "anywhere"},
	}
	for _, tt := range tests {
		t.Run(tt.dayType, func(t *testing.T) {
			g := &testGenerator{}
			body := `{"start_time":"10:00","end_time":"10:30","day_type":"` + tt.dayType + `","preferences":{"energy":"` + tt.energy + `","budget":"` + tt.budget + `","place":"` + tt.place + `"}}`
			rr := post(t, NewHandler(Options{Local: g}), body)
			if rr.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
			}
			if len(g.inputs) != 1 {
				t.Fatalf("generator inputs = %#v, want one input", g.inputs)
			}
			got := g.inputs[0]
			if got.Minutes != 30 || got.DayType != tt.dayType || got.Preferences.Energy != tt.energy || got.Preferences.Budget != tt.budget || got.Preferences.Place != tt.place {
				t.Fatalf("generator input = %#v, want day type %q and preferences %q/%q/%q", got, tt.dayType, tt.energy, tt.budget, tt.place)
			}
		})
	}
}

func TestOmittedDayTypeAndPreferencesUseDefaults(t *testing.T) {
	g := &testGenerator{}
	rr := post(t, NewHandler(Options{Local: g}), `{"start_time":"10:00","end_time":"10:30"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	if len(g.inputs) != 1 {
		t.Fatalf("generator inputs = %#v, want one input", g.inputs)
	}
	want := generator.Input{
		Minutes:     30,
		DayType:     "lazy",
		Preferences: generator.Preferences{Energy: "low", Budget: "free", Place: "anywhere"},
	}
	if !reflect.DeepEqual(g.inputs[0], want) {
		t.Fatalf("generator input = %#v, want %#v", g.inputs[0], want)
	}
}

func TestMustDoDurationIsReservedAndExcludedFromGeneration(t *testing.T) {
	g := &testGenerator{}
	rr := post(t, NewHandler(Options{Local: g}), `{"start_time":"10:00","end_time":"11:00","preferences":{"must_dos":[{"title":"Submit report","duration_minutes":20}]}}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(got.Activities) != 2 || got.Activities[0].Title != "Submit report" || got.Activities[0].StartTime != "10:00" || got.Activities[0].EndTime != "10:20" {
		t.Fatalf("activities = %#v, want 20-minute required item at 10:00 followed by generated time", got.Activities)
	}
	if len(g.calls) != 1 || g.calls[0].minutes != 40 || !containsNormalized(g.calls[0].excluded, "Submit report") {
		t.Fatalf("generator calls = %#v, want one 40-minute call excluding the required title", g.calls)
	}
	if len(g.inputs) != 1 || len(g.inputs[0].Preferences.MustDos) != 1 || g.inputs[0].Preferences.MustDos[0] != (generator.RequiredActivity{Title: "Submit report", DurationMinutes: 20}) {
		t.Fatalf("required preference sent to generator = %#v, want original required title and duration", g.inputs)
	}
}

func TestNormalizedLockedTitleSatisfiesMatchingMustDoOnce(t *testing.T) {
	g := &testGenerator{}
	body := `{"start_time":"10:00","end_time":"10:30","locked_activities":[{"title":"Morning   Walk","description":"Keep the lock.","start_time":"10:00","end_time":"10:15"}],"preferences":{"must_dos":[{"title":"  morning walk  ","duration_minutes":20}]}}`
	rr := post(t, NewHandler(Options{Local: g}), body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(got.Activities) != 2 || got.Activities[0].Title != "Morning   Walk" || got.Activities[0].StartTime != "10:00" || got.Activities[0].EndTime != "10:15" {
		t.Fatalf("activities = %#v, want the existing 15-minute lock to satisfy the matching must-do", got.Activities)
	}
	if len(g.calls) != 1 || g.calls[0].minutes != 15 || len(g.inputs[0].Preferences.MustDos) != 1 {
		t.Fatalf("generator calls/inputs = %#v/%#v, want one 15-minute gap and retained request preference", g.calls, g.inputs)
	}
}

func TestMustDosBacktrackToFitAvailableGaps(t *testing.T) {
	g := &testGenerator{}
	body := `{"start_time":"10:00","end_time":"13:10","locked_activities":[{"title":"First break","description":"Fixed.","start_time":"10:50","end_time":"11:00"},{"title":"Second break","description":"Fixed.","start_time":"11:40","end_time":"12:30"},{"title":"Third break","description":"Fixed.","start_time":"12:50","end_time":"13:10"}],"preferences":{"must_dos":[{"title":"Short task","duration_minutes":40},{"title":"Long task","duration_minutes":50}]}}`
	rr := post(t, NewHandler(Options{Local: g}), body)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rr.Code, rr.Body.String())
	}
	var got generateResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	wantRequired := []activity{
		{Title: "Long task", Description: "Make time for this must-do.", StartTime: "10:00", EndTime: "10:50"},
		{Title: "Short task", Description: "Make time for this must-do.", StartTime: "11:00", EndTime: "11:40"},
	}
	var required []activity
	for _, item := range got.Activities {
		if item.Title == "Short task" || item.Title == "Long task" {
			required = append(required, item)
		}
	}
	if !reflect.DeepEqual(required, wantRequired) {
		t.Fatalf("required placements = %#v, want %#v", required, wantRequired)
	}
	if len(g.calls) != 1 || g.calls[0].minutes != 20 {
		t.Fatalf("generator calls = %#v, want only the remaining 20-minute gap", g.calls)
	}
}

func TestMustDoThatCannotFitContiguousUnlockedGapReturns422(t *testing.T) {
	g := &testGenerator{}
	body := `{"start_time":"10:00","end_time":"11:00","locked_activities":[{"title":"Break one","description":"Fixed.","start_time":"10:20","end_time":"10:30"},{"title":"Break two","description":"Fixed.","start_time":"10:50","end_time":"11:00"}],"preferences":{"must_dos":[{"title":"Long task","duration_minutes":30}]}}`
	assertJSONError(t, post(t, NewHandler(Options{Local: g}), body), http.StatusUnprocessableEntity)
	if len(g.calls) != 0 {
		t.Fatalf("generator calls = %#v, want none for a required item that cannot fit contiguously", g.calls)
	}
}

func TestVetoedMustDoReturns422BeforeGeneration(t *testing.T) {
	g := &testGenerator{}
	body := `{"start_time":"10:00","end_time":"10:30","excluded_titles":["  Submit Report  "],"preferences":{"must_dos":[{"title":"submit report","duration_minutes":10}]}}`
	assertJSONError(t, post(t, NewHandler(Options{Local: g}), body), http.StatusUnprocessableEntity)
	if len(g.calls) != 0 {
		t.Fatalf("generator calls = %#v, want none for a vetoed must-do", g.calls)
	}
}

func TestDefaultAIGenerationErrorDoesNotFallBackToLocal(t *testing.T) {
	local := &testGenerator{}
	ai := &testGenerator{fn: func(context.Context, int, []string) ([]generator.Activity, error) {
		return nil, errors.New("provider unavailable")
	}}
	message := assertJSONError(t, post(t, NewHandler(Options{Local: local, AI: ai}), `{"start_time":"10:00","end_time":"10:30"}`), http.StatusBadGateway)
	if !strings.Contains(message, "provider unavailable") {
		t.Fatalf("error = %q, want provider error", message)
	}
	if len(ai.calls) != 1 || len(local.calls) != 0 {
		t.Fatalf("AI/local calls = %d/%d, want one AI call and no local fallback", len(ai.calls), len(local.calls))
	}
}

func TestMalformedPreferenceFieldsAreRejectedBeforeGeneration(t *testing.T) {
	fiveMustDos := `{"title":"Task %d","duration_minutes":1}`
	var mustDos strings.Builder
	mustDos.WriteString(`{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[`)
	for i := 0; i < 5; i++ {
		if i > 0 {
			mustDos.WriteByte(',')
		}
		mustDos.WriteString(strings.ReplaceAll(fiveMustDos, "%d", string(rune('1'+i))))
	}
	mustDos.WriteString(`]}}`)
	tests := []struct {
		name string
		body string
	}{
		{name: "unknown day type", body: `{"start_time":"10:00","end_time":"10:30","day_type":"busy"}`},
		{name: "unknown energy", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"energy":"max"}}`},
		{name: "unknown budget", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"budget":"rich"}}`},
		{name: "unknown place", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"place":"office"}}`},
		{name: "too many must-dos", body: mustDos.String()},
		{name: "duplicate normalized must-do", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"Write report","duration_minutes":5},{"title":" write   REPORT ","duration_minutes":5}]}}`},
		{name: "blank must-do title", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"  ","duration_minutes":5}]}}`},
		{name: "overlong must-do title", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"` + strings.Repeat("x", 81) + `","duration_minutes":5}]}}`},
		{name: "must-do title control character", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"bad\u0000title","duration_minutes":5}]}}`},
		{name: "zero must-do duration", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"Task","duration_minutes":0}]}}`},
		{name: "overlong must-do duration", body: `{"start_time":"10:00","end_time":"10:30","preferences":{"must_dos":[{"title":"Task","duration_minutes":481}]}}`},
	}
	g := &testGenerator{}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assertJSONError(t, post(t, NewHandler(Options{Local: g}), tt.body), http.StatusBadRequest)
		})
	}
	if len(g.calls) != 0 {
		t.Fatalf("generator calls = %#v, want none for malformed preferences", g.calls)
	}
}

func containsNormalized(titles []string, want string) bool {
	for _, title := range titles {
		if generator.NormalizeTitle(title) == generator.NormalizeTitle(want) {
			return true
		}
	}
	return false
}
