package generator

import (
	"context"
	"errors"
	"math/rand"
	"strings"
)

type Activity struct {
	Title           string `json:"title"`
	Description     string `json:"description"`
	DurationMinutes int    `json:"duration_minutes"`
}

type Generator interface {
	Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error)
}

type Local struct{}

var catalog = []Activity{
	{"Ease into it", "Take a breath, get comfortable, and choose one small intention.", 0},
	{"Make a cozy drink", "A small pause can make the whole block feel different.", 0},
	{"Tidy one little corner", "Pick one surface. Stop when the time is up.", 0},
	{"Step outside", "Fresh air and a short walk, at your own pace.", 0},
	{"Read a few pages", "Enjoy something that has nothing to do with a deadline.", 0},
	{"Put on a playlist", "Let a favorite album set the pace for a while.", 0},
	{"Stretch and reset", "Move gently; there is nothing to accomplish here.", 0},
	{"Make a simple snack", "Something easy and satisfying, no big production.", 0},
	{"Write a quick note", "Get a thought out of your head and onto a page.", 0},
	{"Enjoy a screen break", "Put your phone aside and let your mind wander.", 0},
	{"Take care of one tiny task", "Choose something you can finish without a big setup.", 0},
	{"Wind down", "Leave a few calm minutes before the rest of your day.", 0},
}

func (Local) Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error) {
	if minutes < 1 {
		return nil, errors.New("the free block must be at least one minute")
	}
	blocked := make(map[string]bool, len(excluded))
	for _, title := range excluded {
		blocked[strings.ToLower(strings.TrimSpace(title))] = true
	}
	pool := make([]Activity, 0, len(catalog))
	for _, item := range catalog {
		if !blocked[strings.ToLower(item.Title)] {
			pool = append(pool, item)
		}
	}
	if len(pool) == 0 {
		return nil, errors.New("no activities remain after vetoes")
	}
	count := (minutes + 44) / 45
	if minutes >= 75 && count < 3 {
		count = 3
	}
	if count > minutes {
		count = minutes
	}
	if count > len(pool) {
		count = len(pool)
	}
	rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	chosen := make([]Activity, 0, count)
	take := func(title string) (Activity, bool) {
		for index, item := range pool {
			if item.Title == title {
				pool = append(pool[:index], pool[index+1:]...)
				return item, true
			}
		}
		return Activity{}, false
	}
	if count > 1 {
		if opener, ok := take("Ease into it"); ok {
			chosen = append(chosen, opener)
		}
	}
	closer, hasCloser := Activity{}, false
	if count >= 3 {
		closer, hasCloser = take("Wind down")
	}
	for len(chosen) < count {
		if hasCloser && len(chosen) == count-1 {
			chosen = append(chosen, closer)
			break
		}
		chosen = append(chosen, pool[0])
		pool = pool[1:]
	}
	result := make([]Activity, count)
	base, remainder := minutes/count, minutes%count
	for i := range result {
		result[i] = chosen[i]
		result[i].DurationMinutes = base
		if i < remainder {
			result[i].DurationMinutes++
		}
	}
	return result, nil
}

func Validate(activities []Activity, minutes int) error {
	if len(activities) == 0 {
		return errors.New("generator returned an empty plan")
	}
	total := 0
	for _, item := range activities {
		if strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Description) == "" || item.DurationMinutes <= 0 {
			return errors.New("generator returned an incomplete activity")
		}
		total += item.DurationMinutes
	}
	if total != minutes {
		return errors.New("generator did not fill the time block exactly")
	}
	return nil
}
