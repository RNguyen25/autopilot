package generator

import (
	"context"
	"errors"
)

type Fake struct{}

func (Fake) Generate(ctx context.Context, durationMinutes int) ([]Activity, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if durationMinutes <= 0 {
		return nil, errors.New("duration must be positive")
	}

	choices := []Activity{
		{Title: "Read a book", Description: "Pick something relaxing.", DurationMinutes: 45},
		{Title: "Take a snack break", Description: "Have a snack and unwind.", DurationMinutes: 15},
		{Title: "Watch something relaxing", Description: "Choose a favorite show or film.", DurationMinutes: 45},
	}
	var activities []Activity
	for i, remaining := 0, durationMinutes; remaining > 0; i++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		activity := choices[i%len(choices)]
		activity.DurationMinutes = min(activity.DurationMinutes, remaining)
		activities = append(activities, activity)
		remaining -= activity.DurationMinutes
	}
	return activities, nil
}
