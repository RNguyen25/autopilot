package generator

import "context"

type Activity struct {
	Title           string `json:"title"`
	Description     string `json:"description"`
	DurationMinutes int    `json:"duration_minutes"`
}

// Generate must honor ctx and return positive durations totaling durationMinutes.
type Generator interface {
	Generate(ctx context.Context, durationMinutes int) ([]Activity, error)
}
