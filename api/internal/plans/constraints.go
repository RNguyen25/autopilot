package plans

import (
	"errors"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"autopilot/api/internal/generator"
)

func validTitle(value string) bool {
	return strings.TrimSpace(value) != "" && utf8.RuneCountInString(value) <= 80 &&
		!strings.ContainsFunc(value, unicode.IsControl) && generator.NormalizeTitle(value) != ""
}

func validatePreferences(input *generateRequest) error {
	if input.DayType == "" {
		input.DayType = "lazy"
	}
	switch input.DayType {
	case "lazy", "focus", "recovery", "social", "errands", "active":
	default:
		return errors.New("Choose a valid day_type.")
	}
	p := &input.Preferences
	if p.Energy == "" {
		p.Energy = "low"
	}
	if p.Budget == "" {
		p.Budget = "free"
	}
	if p.Place == "" {
		p.Place = "anywhere"
	}
	if p.Energy != "low" && p.Energy != "medium" && p.Energy != "high" {
		return errors.New("energy must be low, medium, or high.")
	}
	if p.Budget != "free" && p.Budget != "low" && p.Budget != "flexible" {
		return errors.New("budget must be free, low, or flexible.")
	}
	if p.Place != "anywhere" && p.Place != "home" && p.Place != "outside" {
		return errors.New("place must be anywhere, home, or outside.")
	}
	if len(p.MustDos) > 4 {
		return errors.New("Include at most four must-dos.")
	}
	seen := map[string]bool{}
	for i := range p.MustDos {
		item := &p.MustDos[i]
		item.Title = strings.TrimSpace(item.Title)
		key := generator.NormalizeTitle(item.Title)
		if !validTitle(item.Title) || item.DurationMinutes < 1 || item.DurationMinutes > 480 || seen[key] {
			return errors.New("Must-dos need unique titles of 1–80 characters and durations of 1–480 minutes.")
		}
		seen[key] = true
	}
	for _, list := range [][]string{input.ExcludedTitles, input.PreviousTitles} {
		for _, title := range list {
			if !validTitle(title) {
				return errors.New("Activity titles must contain 1–80 characters.")
			}
		}
	}
	return nil
}

// reserveRequired packs at most four required items into the unlocked gaps.
// Backtracking avoids rejecting feasible blocks when greedy placement fails.
func reserveRequired(locked []activity, required []generator.RequiredActivity, excluded []string, start, end int) ([]activity, error) {
	type gap struct{ start, end int }
	gaps := []gap{}
	cursor := start
	fixed := map[string]bool{}
	for _, item := range locked {
		a, _ := parseMinutes(item.StartTime)
		b, _ := parseMinutes(item.EndTime)
		if a > cursor {
			gaps = append(gaps, gap{cursor, a})
		}
		cursor = b
		fixed[generator.NormalizeTitle(item.Title)] = true
	}
	if cursor < end {
		gaps = append(gaps, gap{cursor, end})
	}
	remaining := []generator.RequiredActivity{}
	for _, item := range required {
		key := generator.NormalizeTitle(item.Title)
		if fixed[key] {
			continue
		}
		for _, title := range excluded {
			if key == generator.NormalizeTitle(title) {
				return nil, errors.New("A must-do is also vetoed. Remove the veto or the must-do.")
			}
		}
		remaining = append(remaining, item)
	}
	placements := make([]activity, len(remaining))
	var place func(int) bool
	place = func(index int) bool {
		if index == len(remaining) {
			return true
		}
		item := remaining[index]
		tried := map[int]bool{}
		for i := range gaps {
			space := gaps[i].end - gaps[i].start
			if space < item.DurationMinutes || tried[space] {
				continue
			}
			tried[space] = true
			a := gaps[i].start
			gaps[i].start += item.DurationMinutes
			placements[index] = activity{Title: item.Title, Description: "Make time for this must-do.", StartTime: formatMinutes(a), EndTime: formatMinutes(gaps[i].start)}
			if place(index + 1) {
				return true
			}
			gaps[i].start = a
		}
		return false
	}
	if !place(0) {
		return nil, errors.New("Must-dos and locked activities cannot fit. Shorten a must-do or adjust the locks.")
	}
	result := append(append([]activity(nil), locked...), placements...)
	sort.SliceStable(result, func(i, j int) bool { return result[i].StartTime < result[j].StartTime })
	return result, nil
}
