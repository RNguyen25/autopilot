package plans

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/RNguyen25/autopilot/api/internal/generator"
)

const generationTimeout = 20 * time.Second

type request struct {
	StartTime string `json:"start_time"`
	EndTime   string `json:"end_time"`
}

type activity struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
}

type response struct {
	Activities []activity `json:"activities"`
}

func NewHandler(g generator.Generator, allowedOrigins []string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/plans/generate" {
			writeError(w, http.StatusNotFound, "Endpoint not found.")
			return
		}
		w.Header().Add("Vary", "Origin")
		if origin := r.Header.Get("Origin"); origin != "" {
			allowed := false
			for _, candidate := range allowedOrigins {
				if origin == candidate {
					allowed = true
					break
				}
			}
			if !allowed {
				writeError(w, http.StatusForbidden, "Origin not allowed.")
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
		}
		if r.Method == http.MethodOptions {
			if method := r.Header.Get("Access-Control-Request-Method"); method != "" && method != http.MethodPost {
				w.Header().Set("Allow", "POST, OPTIONS")
				writeError(w, http.StatusMethodNotAllowed, "Use POST to generate a plan.")
				return
			}
			w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", "POST, OPTIONS")
			writeError(w, http.StatusMethodNotAllowed, "Use POST to generate a plan.")
			return
		}
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			writeError(w, http.StatusUnsupportedMediaType, "Send an application/json request.")
			return
		}

		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		var input request
		if err := decoder.Decode(&input); err != nil {
			writeDecodeError(w, err)
			return
		}
		if err := decoder.Decode(new(any)); err != io.EOF {
			writeDecodeError(w, err)
			return
		}
		start, err := parseMinutes(input.StartTime)
		if err != nil {
			writeError(w, http.StatusBadRequest, "start_time must use 24-hour HH:MM format.")
			return
		}
		end, err := parseMinutes(input.EndTime)
		if err != nil {
			writeError(w, http.StatusBadRequest, "end_time must use 24-hour HH:MM format.")
			return
		}
		if end <= start {
			writeError(w, http.StatusBadRequest, "End time must be after start time on the same day.")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), generationTimeout)
		defer cancel()
		generated, err := g.Generate(ctx, end-start)
		if err != nil || ctx.Err() != nil {
			if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
				writeError(w, http.StatusGatewayTimeout, "Generation timed out. Try again.")
			} else {
				writeError(w, http.StatusBadGateway, "Could not generate a plan. Try again.")
			}
			return
		}

		output := response{Activities: make([]activity, 0, len(generated))}
		cursor := start
		for _, item := range generated {
			if strings.TrimSpace(item.Title) == "" || item.DurationMinutes <= 0 || item.DurationMinutes > end-cursor {
				writeError(w, http.StatusBadGateway, "Generated activities do not fit the time block. Try again.")
				return
			}
			next := cursor + item.DurationMinutes
			output.Activities = append(output.Activities, activity{
				Title:       strings.TrimSpace(item.Title),
				Description: item.Description,
				StartTime:   formatMinutes(cursor),
				EndTime:     formatMinutes(next),
			})
			cursor = next
		}
		if cursor != end {
			writeError(w, http.StatusBadGateway, "Generated activities do not fill the time block. Try again.")
			return
		}
		writeJSON(w, http.StatusOK, output)
	})
}

func parseMinutes(value string) (int, error) {
	parsed, err := time.Parse("15:04", value)
	if err != nil || parsed.Format("15:04") != value {
		return 0, errors.New("invalid time")
	}
	return parsed.Hour()*60 + parsed.Minute(), nil
}

func formatMinutes(minutes int) string {
	return time.Date(2000, time.January, 1, minutes/60, minutes%60, 0, 0, time.UTC).Format("15:04")
}

func writeDecodeError(w http.ResponseWriter, err error) {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "Request body is too large.")
		return
	}
	writeError(w, http.StatusBadRequest, "Send one JSON object with start_time and end_time.")
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
