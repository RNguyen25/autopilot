package generator

import (
	"fmt"
	"strconv"
	"strings"
)

// maxActivities caps how many activities the prompt asks for.
const maxActivities = 8

// instructions is the system prompt: what Lazy mode means, the rules a plan
// follows, and the catalog as examples.
var instructions = buildInstructions()

// planSchema is the strict JSON schema OpenAI's structured output must match.
var planSchema = map[string]any{
	"type":                 "object",
	"additionalProperties": false,
	"required":             []string{"activities"},
	"properties": map[string]any{
		"activities": map[string]any{
			"type":        "array",
			"description": "Activities in schedule order.",
			"items": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"required":             []string{"title", "description", "duration_minutes"},
				"properties": map[string]any{
					"title":            map[string]any{"type": "string", "description": "Short activity name, 2 to 6 words."},
				"description":      map[string]any{"type": "string", "description": "Concrete one-sentence description, at most 12 words."},
					"duration_minutes": map[string]any{"type": "integer", "description": "Whole minutes, at least 1."},
				},
			},
		},
	},
}

func buildInstructions() string {
	var b strings.Builder
	b.WriteString(`You plan free time in Autopilot's Lazy mode. Lazy means restful and low pressure: easy things a person can do at home or close by, with what they already have.

Rules:
- Return the activities in the order they should happen, as one continuous block.
- Give each activity a short title (2 to 6 words) and a concrete one-sentence description of at most 12 words. Avoid motivational filler.
- duration_minutes is a whole number. Keep each activity at least 5 minutes long when the block allows it.
- The duration_minutes values must add up to exactly the requested total. Add them up before answering.
- Vary the activity order; do not reserve a particular title for the beginning or end.
- Never suggest a vetoed activity or a close variant of one.
- No shopping, errands, workouts, social plans, travel, paid services, app or calendar setup, or anything that needs preparation.
- No emoji.

Example activities with typical lengths. Use them, adapt them, or offer similar ideas:
`)
	for _, item := range catalog {
		fmt.Fprintf(&b, "- %s (about %d min): %s\n", item.Title, item.DurationMinutes, item.Description)
	}
	return b.String()
}

// activityRange suggests how many activities suit a block: at least one per
// started hour and at most one per 25 minutes.
func activityRange(minutes int) (low, high int) {
	low = min(max((minutes+59)/60, 1), maxActivities)
	high = min(max(minutes/25, low), maxActivities)
	return low, high
}

// buildInput is the per-request prompt: block length, activity count, and vetoes.
func buildInput(minutes int, excluded []string) string {
	var b strings.Builder
	switch low, high := activityRange(minutes); {
	case high == 1:
		fmt.Fprintf(&b, "Plan exactly %d minutes as 1 activity.", minutes)
	case low == high:
		fmt.Fprintf(&b, "Plan exactly %d minutes as %d activities.", minutes, low)
	default:
		fmt.Fprintf(&b, "Plan exactly %d minutes with %d to %d activities.", minutes, low, high)
	}
	if vetoed := quotedTitles(excluded); vetoed != "" {
		fmt.Fprintf(&b, "\nVetoed activities (do not suggest these or close variants): %s.", vetoed)
	}
	fmt.Fprintf(&b, "\nThe duration_minutes values must add up to exactly %d.", minutes)
	return b.String()
}

// quotedTitles lists distinct, length-capped titles as quoted strings so user
// text stays clearly delimited inside the prompt.
func quotedTitles(titles []string) string {
	seen := make(map[string]bool, len(titles))
	quoted := make([]string, 0, len(titles))
	for _, title := range titles {
		title = strings.Join(strings.Fields(title), " ")
		if runes := []rune(title); len(runes) > 80 {
			title = string(runes[:80])
		}
		if key := titleKey(title); key != "" && !seen[key] {
			seen[key] = true
			quoted = append(quoted, strconv.Quote(title))
		}
	}
	return strings.Join(quoted, ", ")
}
