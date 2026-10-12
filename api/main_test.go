package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"autopilot/api/internal/generator"
)

func TestGenerateFillsBlockAndPreservesLockedItem(t *testing.T) {
	s := server{generator: generator.Local{}, source: "demo"}
	body := generateRequest{StartTime: "14:00", EndTime: "17:00", LockedActivities: []activity{{Title: "My walk", Description: "Go outside", StartTime: "15:00", EndTime: "15:30"}}}
	data, _ := json.Marshal(body)
	rec := httptest.NewRecorder()
	s.generate(rec, httptest.NewRequest(http.MethodPost, "/plans/generate", bytes.NewReader(data)))
	if rec.Code != http.StatusOK {
		t.Fatalf("unexpected status %d: %s", rec.Code, rec.Body.String())
	}
	var response generateResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if response.Activities[0].StartTime != "14:00" || response.Activities[len(response.Activities)-1].EndTime != "17:00" {
		t.Fatal("plan does not cover the block")
	}
	found := false
	for i, item := range response.Activities {
		if item.Title == "My walk" && item.StartTime == "15:00" && item.EndTime == "15:30" {
			found = true
		}
		if i > 0 && response.Activities[i-1].EndTime != item.StartTime {
			t.Fatal("gap or overlap in plan")
		}
	}
	if !found {
		t.Fatal("locked item was not preserved")
	}
}

func TestInvalidBlock(t *testing.T) {
	s := server{generator: generator.Local{}}
	for _, body := range []string{`{"start_time":"15:00","end_time":"14:00"}`, `{"start_time":"10:00","end_time":"10:20"}`, `{"start_time":"bad","end_time":"13:00"}`} {
		rec := httptest.NewRecorder()
		s.generate(rec, httptest.NewRequest(http.MethodPost, "/plans/generate", bytes.NewBufferString(body)))
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for %s, got %d", body, rec.Code)
		}
	}
}

func TestLocalGeneratorExactDuration(t *testing.T) {
	for _, minutes := range []int{1, 30, 90, 180, 480} {
		activities, err := (generator.Local{}).Generate(context.Background(), minutes, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := generator.Validate(activities, minutes); err != nil {
			t.Fatal(err)
		}
	}
}
