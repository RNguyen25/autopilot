package generator

import (
	"context"
	"errors"
	"math/rand"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Output bounds match saved-session activity limits so every generated plan
// item can be locked or persisted without truncation.
const (
	MaxTitleCharacters       = 120
	MaxDescriptionCharacters = 2000
)

// ErrNoActivities indicates that no catalog entries remain after exclusions.
var ErrNoActivities = errors.New("no activities remain after vetoes")

// Activity is one drafted plan item. The API turns durations into clock times.
type Activity struct {
	Title           string `json:"title"`
	Description     string `json:"description"`
	DurationMinutes int    `json:"duration_minutes"`
}

// Generator drafts a plan for a free block. Implementations return ordered
// activities whose positive durations sum exactly to minutes, skipping excluded
// titles.
type Generator interface {
	Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error)
}

// Local builds plans from the catalog without network access.
type Local struct{}

func (Local) Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error) {
	return generateLocal(ctx, minutes, excluded, func(pool []Activity) {
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	})
}

func generateLocal(ctx context.Context, minutes int, excluded []string, shuffle func([]Activity)) ([]Activity, error) {
	return generateFromPool(ctx, minutes, excluded, catalog, shuffle)
}

func generateFromPool(ctx context.Context, minutes int, excluded []string, catalog []Activity, shuffle func([]Activity)) ([]Activity, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if minutes < 1 {
		return nil, errors.New("the free block must be at least one minute")
	}
	blocked := titleSet(excluded)
	pool := make([]Activity, 0, len(catalog))
	for _, item := range catalog {
		if !blocked[titleKey(item.Title)] {
			pool = append(pool, item)
		}
	}
	if len(pool) == 0 {
		return nil, ErrNoActivities
	}
	count := max(3, (minutes+29)/30)
	if minutes < 15 {
		count = max(1, minutes/5)
	}
	if count > minutes {
		count = minutes
	}
	if count > len(pool) {
		count = len(pool)
	}
	count = min(count, maxActivities)
	if shuffle != nil {
		shuffle(pool)
	}
	chosen := append([]Activity(nil), pool[:count]...)
	weights := make([]int, len(chosen))
	for i, item := range chosen {
		weights[i] = item.DurationMinutes
	}
	for i, duration := range fitDurations(weights, minutes) {
		chosen[i].DurationMinutes = duration
	}
	return chosen, nil
}

// GenerateFresh asks for new titles by temporarily treating previous as
// exclusions. Local generation can reuse its pool after hard vetoes when
// history alone exhausts it; other generator errors are returned unchanged.
func GenerateFresh(ctx context.Context, g Generator, minutes int, excluded, previous []string) ([]Activity, error) {
	if len(previous) == 0 {
		return g.Generate(ctx, minutes, excluded)
	}
	avoid := make([]string, 0, len(excluded)+len(previous))
	avoid = append(avoid, excluded...)
	avoid = append(avoid, previous...)
	plan, err := g.Generate(ctx, minutes, avoid)
	if err == nil || !errors.Is(err, ErrNoActivities) || !isLocal(g) {
		return plan, err
	}

	plan, err = g.Generate(ctx, minutes, excluded)
	if err != nil {
		return nil, err
	}
	if sameTitles(plan, previous) {
		varyOrder(plan)
	}
	return plan, nil
}

func isLocal(g Generator) bool {
	if configured, ok := g.(configured); ok {
		return isLocal(configured.Generator)
	}
	switch g.(type) {
	case Local, *Local:
		return true
	default:
		return false
	}
}

func sameTitles(plan []Activity, titles []string) bool {
	if len(plan) != len(titles) {
		return false
	}
	for i, item := range plan {
		if titleKey(item.Title) != titleKey(titles[i]) {
			return false
		}
	}
	return true
}

func varyOrder(plan []Activity) {
	if len(plan) < 2 {
		return
	}
	first := titleKey(plan[0].Title)
	for i := 1; i < len(plan); i++ {
		if titleKey(plan[i].Title) != first {
			plan[0], plan[i] = plan[i], plan[0]
			return
		}
	}
}

func Validate(activities []Activity, minutes int) error {
	if len(activities) == 0 {
		return errors.New("generator returned an empty plan")
	}
	if len(activities) > maxActivities {
		return errors.New("generator returned too many activities")
	}
	total := 0
	for _, item := range activities {
		if strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Description) == "" || item.DurationMinutes <= 0 {
			return errors.New("generator returned an incomplete activity")
		}
		if utf8.RuneCountInString(item.Title) > MaxTitleCharacters {
			return errors.New("generator returned an activity title longer than 120 characters")
		}
		if utf8.RuneCountInString(item.Description) > MaxDescriptionCharacters {
			return errors.New("generator returned an activity description longer than 2000 characters")
		}
		if item.DurationMinutes > minutes-total {
			return errors.New("generator did not fill the time block exactly")
		}
		total += item.DurationMinutes
	}
	if total != minutes {
		return errors.New("generator did not fill the time block exactly")
	}
	return nil
}

// fitPlan cleans drafted activities, drops vetoed titles, and makes the
// durations fill minutes exactly while keeping their proportions.
func fitPlan(drafts []Activity, minutes int, excluded []string) ([]Activity, error) {
	// fitPlan removes exact vetoed titles after normalization; close variants are
	// best-effort via prompt instructions before this cleanup step.
	blocked := titleSet(excluded)
	plan := make([]Activity, 0, len(drafts))
	seen := make(map[string]bool, len(drafts))
	for _, item := range drafts {
		item.Title = strings.TrimSpace(item.Title)
		item.Description = strings.TrimSpace(item.Description)
		key := titleKey(item.Title)
		if item.Title != "" && item.Description != "" && !blocked[key] && !seen[key] {
			seen[key] = true
			plan = append(plan, item)
		}
	}
	if len(plan) == 0 {
		return nil, errors.New("AI returned no usable activities; try again")
	}
	if limit := min(minutes, maxActivities); len(plan) > limit {
		plan = plan[:limit]
	}
	total, positive := 0, true
	weights := make([]int, len(plan))
	for i, item := range plan {
		total += item.DurationMinutes
		positive = positive && item.DurationMinutes > 0
		weights[i] = item.DurationMinutes
	}
	if total != minutes || !positive {
		for i, duration := range fitDurations(weights, minutes) {
			plan[i].DurationMinutes = duration
		}
	}
	if err := Validate(plan, minutes); err != nil {
		return nil, err
	}
	return plan, nil
}

// fitDurations turns relative weights into positive whole-minute durations that
// sum exactly to total, keeping proportions as close as possible. Durations use
// 5-minute steps when total allows it so schedules read cleanly. It returns nil
// when there are no weights or more weights than minutes.
func fitDurations(weights []int, total int) []int {
	n := len(weights)
	if n == 0 || total < n {
		return nil
	}
	step := 1
	if total%5 == 0 && total/5 >= n {
		step = 5
	}
	units := total / step
	clamped := make([]int, n)
	sum := 0
	for i, weight := range weights {
		clamped[i] = min(max(weight, 1), 24*60)
		sum += clamped[i]
	}
	result := make([]int, n)
	assigned := 0
	for i, weight := range clamped {
		result[i] = max(weight*units/sum, 1)
		assigned += result[i]
	}
	// shortfall is how far an activity sits below its exact share, scaled by sum.
	shortfall := func(i int) int { return clamped[i]*units - result[i]*sum }
	for ; assigned < units; assigned++ {
		best := 0
		for i := range result {
			if shortfall(i) > shortfall(best) {
				best = i
			}
		}
		result[best]++
	}
	for ; assigned > units; assigned-- {
		best := -1
		for i := range result {
			if result[i] > 1 && (best < 0 || shortfall(i) < shortfall(best)) {
				best = i
			}
		}
		result[best]--
	}
	for i := range result {
		result[i] *= step
	}
	return result
}

func titleKey(title string) string {
	var b strings.Builder
	space := true
	for _, r := range title {
		switch {
		case unicode.IsLetter(r) || unicode.IsNumber(r):
			b.WriteRune(unicode.ToLower(r))
			space = false
		case unicode.IsSpace(r) || unicode.IsPunct(r) || unicode.IsSymbol(r):
			if !space {
				b.WriteByte(' ')
				space = true
			}
		}
	}
	return strings.TrimSpace(b.String())
}

func titleSet(titles []string) map[string]bool {
	set := make(map[string]bool, len(titles))
	for _, title := range titles {
		set[titleKey(title)] = true
	}
	return set
}
