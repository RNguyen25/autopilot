package generator

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"
)

// Preferences are explicit choices for this plan. MustDos are scheduled by the
// API before generation so provider duration fitting can never shorten them.
type Preferences struct {
	Energy  string   `json:"energy,omitempty"`
	Budget  string   `json:"budget,omitempty"`
	Place   string   `json:"place,omitempty"`
	MustDos []MustDo `json:"must_dos,omitempty"`
}

type MustDo struct {
	Title           string `json:"title"`
	DurationMinutes int    `json:"duration_minutes"`
}

// Personalization contains bounded, advisory history supplied by the client.
// It never overrides explicit preferences, required activities or hard vetoes.
type Personalization struct {
	FavoriteTitles []string `json:"favorite_titles,omitempty"`
	AvoidedTitles  []string `json:"avoided_titles,omitempty"`
	Notes          []string `json:"notes,omitempty"`
}

type PlanOptions struct {
	DayType         string          `json:"day_type"`
	Preferences     Preferences     `json:"preferences"`
	Personalization Personalization `json:"personalization"`
}

// NormalizeOptions supplies documented defaults for omitted choices and
// rejects oversized data before it can be forwarded to a provider.
func NormalizeOptions(options PlanOptions) (PlanOptions, error) {
	if options.DayType == "" {
		options.DayType = "lazy"
	}
	if !oneOf(options.DayType, "lazy", "focus", "recovery", "social", "errands", "active") {
		return options, errors.New("day_type must be lazy, focus, recovery, social, errands, or active.")
	}
	p := options.Preferences
	if p.Energy == "" {
		p.Energy = "low"
	}
	if p.Budget == "" {
		p.Budget = "free"
	}
	if p.Place == "" {
		p.Place = "anywhere"
	}
	if !oneOf(p.Energy, "", "low", "medium", "high") || !oneOf(p.Budget, "", "free", "low", "flexible") || !oneOf(p.Place, "", "anywhere", "home", "outside") {
		return options, errors.New("preferences must use energy low/medium/high, budget free/low/flexible, and place anywhere/home/outside.")
	}
	options.Preferences = p
	if len(p.MustDos) > 4 {
		return options, errors.New("Supply at most four must-dos.")
	}
	seen := map[string]bool{}
	for _, item := range p.MustDos {
		key := titleKey(item.Title)
		if key == "" || !boundedText(item.Title, 120) || item.DurationMinutes < 1 || item.DurationMinutes > 480 {
			return options, errors.New("Must-dos need a title of at most 120 characters and duration_minutes between 1 and 480.")
		}
		if seen[key] {
			return options, errors.New("Must-do titles must be distinct.")
		}
		seen[key] = true
	}
	for _, titles := range [][]string{options.Personalization.FavoriteTitles, options.Personalization.AvoidedTitles} {
		if len(titles) > 20 {
			return options, errors.New("Personalization title lists may contain at most 20 titles.")
		}
		for _, title := range titles {
			if !boundedText(title, 120) {
				return options, errors.New("Personalization titles must contain 1 to 120 characters.")
			}
		}
	}
	if len(options.Personalization.Notes) > 6 {
		return options, errors.New("Personalization may contain at most six notes.")
	}
	for _, note := range options.Personalization.Notes {
		if !boundedText(note, 240) {
			return options, errors.New("Personalization notes must contain 1 to 240 characters.")
		}
	}
	return options, nil
}

func boundedText(value string, limit int) bool {
	return strings.TrimSpace(value) != "" && utf8.RuneCountInString(value) <= limit
}
func oneOf(value string, choices ...string) bool {
	for _, choice := range choices {
		if value == choice {
			return true
		}
	}
	return false
}

// SameTitle uses the same normalization as hard-veto enforcement.
func SameTitle(a, b string) bool { return titleKey(a) == titleKey(b) }

// NormalizeTitle returns the canonical form used when matching plan titles.
func NormalizeTitle(title string) string { return titleKey(title) }

type configured struct {
	Generator
	options PlanOptions
}

// Configure passes per-request choices to implementations that support them,
// while preserving compatibility with simple injected generators.
func Configure(g Generator, options PlanOptions) Generator { return configured{g, options} }
func (g configured) Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error) {
	if contextual, ok := g.Generator.(interface {
		GenerateWithOptions(context.Context, int, []string, PlanOptions) ([]Activity, error)
	}); ok {
		return contextual.GenerateWithOptions(ctx, minutes, excluded, g.options)
	}
	return g.Generator.Generate(ctx, minutes, excluded)
}
