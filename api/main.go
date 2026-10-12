package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"autopilot/api/internal/generator"
)

type activity struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
}

type generateRequest struct {
	StartTime        string     `json:"start_time"`
	EndTime          string     `json:"end_time"`
	LockedActivities []activity `json:"locked_activities"`
	ExcludedTitles   []string   `json:"excluded_titles"`
}

type generateResponse struct {
	Activities []activity `json:"activities"`
	Source     string     `json:"source"`
}

type server struct {
	generator generator.Generator
	source    string
	origin    string
}

func main() {
	var g generator.Generator = generator.Local{}
	source := "demo"
	if key := os.Getenv("OPENAI_API_KEY"); key != "" {
		g = generator.OpenAI{APIKey: key, Model: os.Getenv("OPENAI_MODEL")}
		source = "ai"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	origin := os.Getenv("WEB_ORIGIN")
	if origin == "" {
		origin = "http://localhost:3000"
	}
	s := server{generator: g, source: source, origin: origin}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "source": source})
	})
	mux.HandleFunc("POST /plans/generate", s.generate)
	log.Printf("Autopilot API listening on :%s (%s generator)", port, source)
	log.Fatal(http.ListenAndServe(":"+port, s.cors(mux)))
}

func (s server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Origin") == s.origin {
			w.Header().Set("Access-Control-Allow-Origin", s.origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s server) generate(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	var input generateRequest
	if err := dec.Decode(&input); err != nil {
		writeError(w, http.StatusBadRequest, "Enter a valid time block.")
		return
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		writeError(w, http.StatusBadRequest, "Enter one time block at a time.")
		return
	}
	start, err := parseTime(input.StartTime)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Enter a valid start time.")
		return
	}
	end, err := parseTime(input.EndTime)
	if err != nil || end <= start {
		writeError(w, http.StatusBadRequest, "End time must be later than start time on the same day.")
		return
	}
	if end-start < 30 || end-start > 480 {
		writeError(w, http.StatusBadRequest, "Choose a block between 30 minutes and 8 hours.")
		return
	}
	if len(input.LockedActivities) > 20 || len(input.ExcludedTitles) > 50 {
		writeError(w, http.StatusBadRequest, "Too many activities were supplied.")
		return
	}
	locked := append([]activity(nil), input.LockedActivities...)
	sort.Slice(locked, func(i, j int) bool { return locked[i].StartTime < locked[j].StartTime })
	cursor := start
	for _, item := range locked {
		a, e1 := parseTime(item.StartTime)
		b, e2 := parseTime(item.EndTime)
		if e1 != nil || e2 != nil || a < cursor || b <= a || b > end || strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Description) == "" {
			writeError(w, http.StatusBadRequest, "Locked activities must fit inside the block without overlapping.")
			return
		}
		cursor = b
	}
	result, err := s.fill(r.Context(), start, end, locked, input.ExcludedTitles)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, generateResponse{Activities: result, Source: s.source})
}

func (s server) fill(ctx context.Context, start, end int, locked []activity, excluded []string) ([]activity, error) {
	result := make([]activity, 0, len(locked)+8)
	cursor := start
	for _, item := range append(locked, activity{StartTime: formatTime(end), EndTime: formatTime(end)}) {
		next, _ := parseTime(item.StartTime)
		if gap := next - cursor; gap > 0 {
			generated, err := s.generator.Generate(ctx, gap, excluded)
			if err != nil {
				return nil, err
			}
			if err := generator.Validate(generated, gap); err != nil {
				return nil, err
			}
			for _, draft := range generated {
				stop := cursor + draft.DurationMinutes
				result = append(result, activity{Title: draft.Title, Description: draft.Description, StartTime: formatTime(cursor), EndTime: formatTime(stop)})
				cursor = stop
			}
		}
		if next < end {
			result = append(result, item)
			cursor, _ = parseTime(item.EndTime)
		}
	}
	if cursor != end {
		return nil, errors.New("plan did not fill the requested block")
	}
	return result, nil
}

func parseTime(value string) (int, error) {
	if len(value) != 5 || value[2] != ':' {
		return 0, errors.New("invalid time")
	}
	hour, e1 := strconv.Atoi(value[:2])
	minute, e2 := strconv.Atoi(value[3:])
	if e1 != nil || e2 != nil || hour < 0 || hour > 23 || minute < 0 || minute > 59 {
		return 0, errors.New("invalid time")
	}
	return hour*60 + minute, nil
}

func formatTime(minutes int) string {
	return time.Date(2000, 1, 1, minutes/60, minutes%60, 0, 0, time.UTC).Format("15:04")
}
func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
